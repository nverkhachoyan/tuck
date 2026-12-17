import {
	DashPathEffect,
	Group,
	Paint,
	Path,
	rect,
	Skia,
	type SkPath,
} from "react-native-skia";
import { freeWhenCollected } from "../../render/skiaMemory";
import { buildPath } from "../../render/strokePaths";
import {
	roughClipMargin,
	roughShapeFillOps,
	roughShapeStrokeOps,
	roughStrokeWidth,
} from "./roughPath";
import {
	type BoxShapeKind,
	clampedCornerRadius,
	isLine,
	isLineShape,
	isPolygonShape,
	type ShapeFillMode,
	type ShapeKind,
	type ShapeLayer,
	type ShapeParams,
	type ShapeStrokeStyle,
	shapeFillColor,
	shapeFillMode,
	shapeRoughSeed,
	shapeStrokeStyle,
	supportsCornerRadius,
	TINT_FILL_OPACITY,
} from "./shape";
import {
	arrowHead,
	outlineThickness,
	type PathOp,
	roundedPolygonOps,
	shapeBox,
	shapeVertices,
	strokeDashIntervals,
} from "./shapeGeometry";

function opsToSkPath(ops: readonly PathOp[]): SkPath {
	"worklet";
	const builder = Skia.PathBuilder.Make();
	for (let i = 0; i < ops.length; i++) {
		const op = ops[i];
		if (op.op === "move") {
			builder.moveTo(op.x, op.y);
		} else if (op.op === "line") {
			builder.lineTo(op.x, op.y);
		} else if (op.op === "cubic") {
			builder.cubicTo(op.cp1x, op.cp1y, op.cp2x, op.cp2y, op.x, op.y);
		} else {
			builder.close();
		}
	}
	return buildPath(builder);
}

function shapePath(
	shape: ShapeKind,
	halfWidth: number,
	halfHeight: number,
	strokeWidth: number,
	cornerRadius = 0,
): SkPath {
	"worklet";
	const builder = Skia.PathBuilder.Make();
	if (isLineShape(shape)) {
		const reach = strokeWidth / 2;
		let end = halfWidth;
		if (shape === "arrow") {
			const head = arrowHead(strokeWidth, halfWidth * 2);
			const base = halfWidth - head.length;
			// Wound the same way as the line, so where they overlap stays filled.
			builder
				.moveTo(halfWidth, 0)
				.lineTo(base, head.halfWidth)
				.lineTo(base, -head.halfWidth)
				.close();
			// Into the head, so the line's round end doesn't show at its base.
			end = base + head.length / 2;
		}
		const length = Math.max(end + halfWidth, strokeWidth);
		builder.addRRect(
			Skia.RRectXY(
				Skia.XYWHRect(-halfWidth, -reach, length, reach * 2),
				reach,
				reach,
			),
		);
		return buildPath(builder);
	}
	const inset = Math.min(strokeWidth, halfWidth, halfHeight);
	const outer = Skia.XYWHRect(
		-halfWidth,
		-halfHeight,
		halfWidth * 2,
		halfHeight * 2,
	);
	const innerW = (halfWidth - inset) * 2;
	const innerH = (halfHeight - inset) * 2;
	const hasHole = innerW > 0 && innerH > 0;
	const inner = Skia.XYWHRect(
		-halfWidth + inset,
		-halfHeight + inset,
		innerW,
		innerH,
	);
	// The inner outline is wound the other way, which leaves the hole.
	if (shape === "rectangle") {
		const r = clampedCornerRadius(halfWidth, halfHeight, cornerRadius);
		if (r > 0) {
			builder.addRRect(Skia.RRectXY(outer, r, r));
			if (hasHole) {
				const innerR = Math.max(0, r - inset);
				if (innerR > 0)
					builder.addRRect(Skia.RRectXY(inner, innerR, innerR), true);
				else builder.addRect(inner, true);
			}
		} else {
			builder.addRect(outer);
			if (hasHole) builder.addRect(inner, true);
		}
	} else {
		builder.addOval(outer);
		if (hasHole) builder.addOval(inner, true);
	}
	return buildPath(builder);
}

// Stroked midline path used by `dashed`/`dotted` shapes and polygonal `solid`
// shapes so outer bounds align with `shapeBox` and sharp tips keep uniform stroke width.
function shapeMidlinePath(
	shape: ShapeKind,
	halfWidth: number,
	halfHeight: number,
	strokeWidth: number,
	cornerRadius = 0,
	params?: ShapeParams | null,
): SkPath {
	"worklet";
	if (isPolygonShape(shape)) {
		const thickness = Math.min(strokeWidth, halfWidth * 2, halfHeight * 2);
		const a = Math.max(0.25, halfWidth - thickness / 2);
		const b = Math.max(0.25, halfHeight - thickness / 2);
		const r = Math.max(
			0,
			clampedCornerRadius(halfWidth, halfHeight, cornerRadius) - thickness / 2,
		);
		return opsToSkPath(
			roundedPolygonOps(shapeVertices(shape, a, b, params), r),
		);
	}
	const builder = Skia.PathBuilder.Make();
	if (isLineShape(shape)) {
		const reach = strokeWidth / 2;
		if (shape === "arrow") {
			const head = arrowHead(strokeWidth, halfWidth * 2);
			const startX = -halfWidth + reach;
			const endX = halfWidth - head.length;
			if (endX > startX) {
				builder.moveTo(startX, 0).lineTo(endX, 0);
			}
			return buildPath(builder);
		}
		const startX = Math.min(0, -halfWidth + reach);
		const endX = Math.max(0, halfWidth - reach);
		builder.moveTo(startX, 0).lineTo(endX, 0);
		return buildPath(builder);
	}
	const thickness = Math.min(strokeWidth, halfWidth * 2, halfHeight * 2);
	const a = Math.max(0, halfWidth - thickness / 2);
	const b = Math.max(0, halfHeight - thickness / 2);
	if (a <= 0 || b <= 0) return buildPath(builder);
	const midBox = Skia.XYWHRect(-a, -b, a * 2, b * 2);
	if (shape === "rectangle") {
		const r = Math.max(
			0,
			clampedCornerRadius(halfWidth, halfHeight, cornerRadius) - thickness / 2,
		);
		if (r > 0) builder.addRRect(Skia.RRectXY(midBox, r, r));
		else builder.addRect(midBox);
	} else {
		builder.addOval(midBox);
	}
	return buildPath(builder);
}

// Whether `shapeStrokePath` produces a pre-filled outline ring/capsule rather
// than a midline stroke path (true for legacy solid rect/ellipse/line/arrow).
export function shapeStrokeIsFilled(
	shape: ShapeKind,
	strokeStyle: ShapeStrokeStyle,
): boolean {
	"worklet";
	return strokeStyle === "solid" && !isPolygonShape(shape);
}

// Crisp filled arrowhead drawn alongside a dashed or dotted arrow shaft.
export function shapeArrowHeadPath(
	halfWidth: number,
	strokeWidth: number,
): SkPath {
	"worklet";
	const builder = Skia.PathBuilder.Make();
	const head = arrowHead(strokeWidth, halfWidth * 2);
	const base = halfWidth - head.length;
	builder
		.moveTo(halfWidth, 0)
		.lineTo(base, head.halfWidth)
		.lineTo(base, -head.halfWidth)
		.close();
	return buildPath(builder);
}

export function shapeStrokePath(
	shape: ShapeKind,
	halfWidth: number,
	halfHeight: number,
	strokeWidth: number,
	cornerRadius: number,
	strokeStyle: ShapeStrokeStyle,
	roughSeed: number,
	params?: ShapeParams | null,
): SkPath {
	"worklet";
	if (shapeStrokeIsFilled(shape, strokeStyle)) {
		return shapePath(shape, halfWidth, halfHeight, strokeWidth, cornerRadius);
	}
	if (strokeStyle === "rough") {
		return opsToSkPath(
			roughShapeStrokeOps(
				shape,
				halfWidth,
				halfHeight,
				strokeWidth,
				cornerRadius,
				roughSeed,
				params,
			),
		);
	}
	return shapeMidlinePath(
		shape,
		halfWidth,
		halfHeight,
		strokeWidth,
		cornerRadius,
		params,
	);
}

// Solid interior silhouette for filled/tinted box shapes. When paired with a
// stroke ring, `inset` places the fill edge at the stroke midline (inset = stroke/2)
// so there is no anti-aliasing seam and no outer fringing.
function shapeFillPath(
	shape: BoxShapeKind,
	halfWidth: number,
	halfHeight: number,
	cornerRadius = 0,
	inset = 0,
	params?: ShapeParams | null,
): SkPath {
	"worklet";
	const hw = halfWidth - inset;
	const hh = halfHeight - inset;
	if (hw <= 0 || hh <= 0) {
		const empty = Skia.PathBuilder.Make();
		return buildPath(empty);
	}
	if (isPolygonShape(shape)) {
		const r = Math.max(
			0,
			clampedCornerRadius(halfWidth, halfHeight, cornerRadius) - inset,
		);
		return opsToSkPath(
			roundedPolygonOps(shapeVertices(shape, hw, hh, params), r),
		);
	}
	const builder = Skia.PathBuilder.Make();
	const box = Skia.XYWHRect(-hw, -hh, hw * 2, hh * 2);
	if (shape === "rectangle") {
		const r = Math.max(
			0,
			clampedCornerRadius(halfWidth, halfHeight, cornerRadius) - inset,
		);
		if (r > 0) builder.addRRect(Skia.RRectXY(box, r, r));
		else builder.addRect(box);
	} else {
		builder.addOval(box);
	}
	return buildPath(builder);
}

export function shapeStyledFillPath(
	shape: BoxShapeKind,
	halfWidth: number,
	halfHeight: number,
	cornerRadius: number,
	inset: number,
	strokeStyle: ShapeStrokeStyle,
	roughSeed: number,
	params?: ShapeParams | null,
): SkPath {
	"worklet";
	if (strokeStyle === "rough") {
		return opsToSkPath(
			roughShapeFillOps(
				shape,
				halfWidth,
				halfHeight,
				cornerRadius,
				inset,
				roughSeed,
				params,
			),
		);
	}
	return shapeFillPath(
		shape,
		halfWidth,
		halfHeight,
		cornerRadius,
		inset,
		params,
	);
}

export function shapeNeedsStroke(
	shape: ShapeKind,
	fillMode: ShapeFillMode,
	fillColor: string | null,
	color: string,
	strokeStyle: ShapeStrokeStyle,
): boolean {
	"worklet";
	return (
		isLineShape(shape) ||
		fillMode !== "filled" ||
		fillColor !== color ||
		strokeStyle === "rough"
	);
}

export function shapeNeedsArrowHead(
	shape: ShapeKind,
	strokeStyle: ShapeStrokeStyle,
): boolean {
	"worklet";
	return (
		shape === "arrow" && (strokeStyle === "dashed" || strokeStyle === "dotted")
	);
}

type ShapePaths = {
	fill: SkPath | null;
	stroke: SkPath | null;
	head: SkPath | null;
};

// A layer's paths never change in place, and the editor's crop preview and
// export draw the same layer objects.
const paths = new WeakMap<ShapeLayer, ShapePaths>();

export function ShapeLayerView({ layer }: { layer: ShapeLayer }) {
	const fillMode = shapeFillMode(layer);
	const fillColor = shapeFillColor(layer);
	const strokeStyle = shapeStrokeStyle(layer);
	const roughSeed = shapeRoughSeed(layer);
	const box = shapeBox(layer);
	const { halfWidth, halfHeight } = box;
	let built = paths.get(layer);
	if (!built) {
		const cornerRadius =
			!isLine(layer) && supportsCornerRadius(layer.shape)
				? (layer.cornerRadius ?? 0)
				: 0;
		const params = isLine(layer) ? null : layer;
		const needsFill = !isLine(layer) && fillColor !== null;
		const needsStroke = shapeNeedsStroke(
			layer.shape,
			fillMode,
			fillColor,
			layer.color,
			strokeStyle,
		);
		const needsHead = shapeNeedsArrowHead(layer.shape, strokeStyle);
		const inset = Math.min(layer.strokeWidth, halfWidth, halfHeight);
		const strokeCoversAll = halfWidth <= inset || halfHeight <= inset;
		built = {
			fill:
				needsFill && !(needsStroke && strokeCoversAll)
					? freeWhenCollected(
							shapeStyledFillPath(
								layer.shape,
								halfWidth,
								halfHeight,
								cornerRadius,
								needsStroke ? inset / 2 : 0,
								strokeStyle,
								roughSeed,
								params,
							),
						)
					: null,
			stroke: needsStroke
				? freeWhenCollected(
						shapeStrokePath(
							layer.shape,
							halfWidth,
							halfHeight,
							layer.strokeWidth,
							cornerRadius,
							strokeStyle,
							roughSeed,
							params,
						),
					)
				: null,
			head: needsHead
				? freeWhenCollected(shapeArrowHeadPath(halfWidth, layer.strokeWidth))
				: null,
		};
		paths.set(layer, built);
	}

	const opacity = layer.opacity ?? 1;
	const fillOpacity = fillMode === "tinted" ? TINT_FILL_OPACITY : 1;
	const thickness = isLine(layer)
		? layer.strokeWidth
		: outlineThickness(box, layer.strokeWidth);
	const dashIntervals = strokeDashIntervals(strokeStyle, thickness);
	const paintedStrokeWidth =
		strokeStyle === "rough" ? roughStrokeWidth(thickness) : thickness;
	const clipPad =
		strokeStyle === "rough" ? roughClipMargin(layer.strokeWidth) : 1;
	const filledStroke = shapeStrokeIsFilled(layer.shape, strokeStyle);

	const renderStroke = (strokeOpacity?: number) => {
		if (!built.stroke) return null;
		if (filledStroke) {
			return (
				<Path path={built.stroke} color={layer.color} opacity={strokeOpacity} />
			);
		}
		return (
			<Path
				path={built.stroke}
				color={layer.color}
				opacity={strokeOpacity}
				style="stroke"
				strokeWidth={paintedStrokeWidth}
				strokeCap="round"
				strokeJoin="round"
			>
				{dashIntervals && (
					<DashPathEffect intervals={dashIntervals} phase={0} />
				)}
			</Path>
		);
	};

	const hasPair =
		(built.fill !== null && built.stroke !== null && fillColor !== null) ||
		(built.stroke !== null && built.head !== null);

	if (hasPair) {
		const content = (
			<>
				{built.fill && fillColor && (
					<Path path={built.fill} color={fillColor} opacity={fillOpacity} />
				)}
				{renderStroke()}
				{built.head && <Path path={built.head} color={layer.color} />}
			</>
		);
		if (opacity === 1) return content;
		// Isolate multi-path shapes before applying layer opacity so stroke/head
		// occlude cleanly without double-darkening overlap.
		return (
			<Group
				clip={rect(
					-halfWidth - clipPad,
					-halfHeight - clipPad,
					halfWidth * 2 + clipPad * 2,
					halfHeight * 2 + clipPad * 2,
				)}
			>
				<Group layer={<Paint opacity={opacity} />}>{content}</Group>
			</Group>
		);
	}

	if (built.fill && fillColor) {
		return (
			<Path
				path={built.fill}
				color={fillColor}
				opacity={opacity * fillOpacity}
			/>
		);
	}
	if (built.stroke) {
		return renderStroke(opacity);
	}
	if (built.head) {
		return <Path path={built.head} color={layer.color} opacity={opacity} />;
	}
	return null;
}
