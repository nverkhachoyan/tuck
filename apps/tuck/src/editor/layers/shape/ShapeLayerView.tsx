import {
	DashPathEffect,
	Group,
	Paint,
	PaintStyle,
	Path,
	Picture,
	rect,
	Skia,
	type SkPath,
	type SkPicture,
	type SkTypeface,
	StrokeCap,
	StrokeJoin,
} from "react-native-skia";
import { getBadgeFallbackTypeface, getBadgeTypeface } from "../../render/fonts";
import {
	colorWithOpacity,
	makeDropShadowFilter,
} from "../../render/shadowFilter";
import {
	layoutShapeLabel,
	type ShapeLabelLayout,
} from "../../render/shapeLabel";
import { freeWhenCollected } from "../../render/skiaMemory";
import { buildPath } from "../../render/strokePaths";
import { hasLayerShadow, type LayerShadow, shadowReach } from "../shadow";
import {
	roughClipMargin,
	roughShapeFillOps,
	roughShapeStrokeOps,
	roughStrokeWidth,
} from "./roughPath";
import {
	type BoxShapeKind,
	badgeTextColor,
	calloutTail,
	clampedCornerRadius,
	isLegacyStraightLine,
	isLine,
	isLineShape,
	isPolygonShape,
	type LineParams,
	type LineShapeKind,
	lineEndTip,
	lineStartTip,
	type ShapeFillMode,
	type ShapeKind,
	type ShapeLayer,
	type ShapeParams,
	type ShapeStrokeStyle,
	shapeBadgeText,
	shapeFillColor,
	shapeFillMode,
	shapeHasLabel,
	shapeRoughSeed,
	shapeShadowScale,
	shapeStrokeStyle,
	supportsCornerRadius,
	TINT_FILL_OPACITY,
} from "./shape";
import {
	arrowHead,
	calloutPathOps,
	calloutVisualBounds,
	lineShaftOps,
	lineTipPaths,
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
	if (shape === "rectangle" || shape === "badge") {
		const r =
			shape === "badge"
				? Math.min(halfWidth, halfHeight)
				: clampedCornerRadius(halfWidth, halfHeight, cornerRadius);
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

// Stroked midline path used by `dashed`/`dotted` shapes, polygonal `solid`
// shapes, and curved/elbow/custom-tip lines so outer bounds align with `shapeBox`
// and sharp tips keep uniform stroke width.
export function shapeMidlinePath(
	shape: ShapeKind,
	halfWidth: number,
	halfHeight: number,
	strokeWidth: number,
	cornerRadius = 0,
	strokeStyle: ShapeStrokeStyle = "solid",
	params?: ShapeParams | null,
): SkPath {
	"worklet";
	if (shape === "callout") {
		const thickness = Math.min(strokeWidth, halfWidth * 2, halfHeight * 2);
		const a = Math.max(0.25, halfWidth - thickness / 2);
		const b = Math.max(0.25, halfHeight - thickness / 2);
		const r = Math.max(
			0,
			clampedCornerRadius(halfWidth, halfHeight, cornerRadius) - thickness / 2,
		);
		return opsToSkPath(
			calloutPathOps(a, b, r, calloutTail(halfWidth, halfHeight, params)),
		);
	}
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
	if (isLineShape(shape)) {
		return opsToSkPath(
			lineShaftOps(shape, halfWidth, strokeWidth, strokeStyle, params),
		);
	}
	const builder = Skia.PathBuilder.Make();
	const thickness = Math.min(strokeWidth, halfWidth * 2, halfHeight * 2);
	const a = Math.max(0, halfWidth - thickness / 2);
	const b = Math.max(0, halfHeight - thickness / 2);
	if (a <= 0 || b <= 0) return buildPath(builder);
	const midBox = Skia.XYWHRect(-a, -b, a * 2, b * 2);
	if (shape === "rectangle" || shape === "badge") {
		const r =
			shape === "badge"
				? Math.min(a, b)
				: Math.max(
						0,
						clampedCornerRadius(halfWidth, halfHeight, cornerRadius) -
							thickness / 2,
					);
		if (r > 0) builder.addRRect(Skia.RRectXY(midBox, r, r));
		else builder.addRect(midBox);
	} else {
		builder.addOval(midBox);
	}
	return buildPath(builder);
}

// Whether `shapeStrokePath` produces a pre-filled outline ring/capsule rather
// than a midline stroke path (true for legacy solid rect/ellipse/badge/straight line/arrow).
export function shapeStrokeIsFilled(
	shape: ShapeKind,
	strokeStyle: ShapeStrokeStyle,
	params?: ShapeParams | null,
): boolean {
	"worklet";
	return (
		strokeStyle === "solid" &&
		shape !== "callout" &&
		!isPolygonShape(shape) &&
		(!isLineShape(shape) || isLegacyStraightLine(shape, params))
	);
}

// Crisp filled line tips (`arrow` triangles and `dot` circles) drawn alongside
// a stroked shaft so dashes never break up arrowheads or dots.
export function shapeFilledTipsPath(
	shape: LineShapeKind,
	halfLength: number,
	strokeWidth: number,
	params?: LineParams | null,
): SkPath {
	"worklet";
	return opsToSkPath(
		lineTipPaths(shape, halfLength, strokeWidth, params).filled,
	);
}

// Crisp solid-stroked line tips (`chevron` wings and `bar` ticks) drawn without
// shaft dash intervals so tips stay solid on dashed/dotted lines.
export function shapeStrokedTipsPath(
	shape: LineShapeKind,
	halfLength: number,
	strokeWidth: number,
	params?: LineParams | null,
): SkPath {
	"worklet";
	return opsToSkPath(
		lineTipPaths(shape, halfLength, strokeWidth, params).stroked,
	);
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
	if (shapeStrokeIsFilled(shape, strokeStyle, params)) {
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
		strokeStyle,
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
	if (shape === "callout") {
		const r = Math.max(
			0,
			clampedCornerRadius(halfWidth, halfHeight, cornerRadius) - inset,
		);
		return opsToSkPath(
			calloutPathOps(hw, hh, r, calloutTail(halfWidth, halfHeight, params)),
		);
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
	if (shape === "rectangle" || shape === "badge") {
		const r =
			shape === "badge"
				? Math.min(hw, hh)
				: Math.max(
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

export function shapeNeedsFilledTips(
	shape: ShapeKind,
	strokeStyle: ShapeStrokeStyle,
	params?: LineParams | null,
	allowFilledLegacy = true,
): boolean {
	"worklet";
	if (!isLineShape(shape) || strokeStyle === "rough") return false;
	if (allowFilledLegacy && shapeStrokeIsFilled(shape, strokeStyle, params)) {
		return false;
	}
	const start = lineStartTip(params);
	const end = lineEndTip(shape, params);
	return (
		start === "arrow" || start === "dot" || end === "arrow" || end === "dot"
	);
}

export function shapeNeedsStrokedTips(
	shape: ShapeKind,
	strokeStyle: ShapeStrokeStyle,
	params?: LineParams | null,
): boolean {
	"worklet";
	if (!isLineShape(shape) || strokeStyle === "rough") return false;
	const start = lineStartTip(params);
	const end = lineEndTip(shape, params);
	return (
		start === "chevron" || start === "bar" || end === "chevron" || end === "bar"
	);
}

/**
 * Records a Paragraph-free SkPicture centering a step badge's numeral/letter
 * inside its inner pill bounds using `SkFont` + `canvas.drawText`. Immediately
 * disposes transient `SkFont`, `SkPaint`, and `SkPictureRecorder` handles.
 */
export function badgeLabelPicture(
	label: string,
	halfWidth: number,
	halfHeight: number,
	strokeWidth: number,
	fillMode: ShapeFillMode,
	color: string,
	fillColor: string | null,
	typeface: SkTypeface | null,
	fallbackTypeface: SkTypeface | null = null,
): SkPicture | null {
	"worklet";
	if (!label || halfWidth <= 0 || halfHeight <= 0) return null;
	const primary = typeface ?? fallbackTypeface;
	if (!primary) return null;

	const solidSingleColor =
		fillMode === "filled" && (fillColor === null || fillColor === color);
	const strokeInset = solidSingleColor
		? 0
		: Math.min(strokeWidth, halfWidth, halfHeight);
	const innerW = Math.max(2, (halfWidth - strokeInset) * 2);
	const innerH = Math.max(2, (halfHeight - strokeInset) * 2);
	const maxW = innerW * 0.74;
	const maxH = innerH * 0.64;
	const initialSize = Math.max(6, innerH * 0.62);

	let font = Skia.Font(primary, initialSize);
	if (fallbackTypeface && fallbackTypeface !== primary) {
		const glyphs = font.getGlyphIDs(label);
		for (let i = 0; i < glyphs.length; i++) {
			if (glyphs[i] === 0) {
				font.dispose();
				font = Skia.Font(fallbackTypeface, initialSize);
				break;
			}
		}
	}

	let bounds = font.measureText(label);
	if (bounds.width > maxW || bounds.height > maxH) {
		const fit = Math.min(
			bounds.width > 0 ? maxW / bounds.width : 1,
			bounds.height > 0 ? maxH / bounds.height : 1,
			1,
		);
		font.setSize(Math.max(4, initialSize * fit));
		bounds = font.measureText(label);
	}

	const paint = Skia.Paint();
	paint.setAntiAlias(true);
	paint.setStyle(PaintStyle.Fill);
	paint.setColor(Skia.Color(badgeTextColor(fillMode, color, fillColor)));

	const recorder = Skia.PictureRecorder();
	const canvas = recorder.beginRecording(
		Skia.XYWHRect(-halfWidth, -halfHeight, halfWidth * 2, halfHeight * 2),
	);
	const drawX = -(bounds.x + bounds.width / 2);
	const drawY = -(bounds.y + bounds.height / 2);
	canvas.drawText(label, drawX, drawY, paint, font);
	const picture = recorder.finishRecordingAsPicture();
	font.dispose();
	paint.dispose();
	recorder.dispose();
	return picture;
}

type ShapePaths = {
	fill: SkPath | null;
	stroke: SkPath | null;
	filledTips: SkPath | null;
	strokedTips: SkPath | null;
	badgeLabel: SkPicture | null;
	shadowPicture: {
		picture: SkPicture;
		labelPicture: SkPicture | null;
	} | null;
};

type ClipBounds = {
	minX: number;
	minY: number;
	maxX: number;
	maxY: number;
};

function recordShadowedShape(
	built: ShapePaths,
	layer: ShapeLayer,
	shadow: LayerShadow,
	scale: number,
	fillColor: string | null,
	fillOpacity: number,
	filledStroke: boolean,
	paintedStrokeWidth: number,
	thickness: number,
	dashIntervals: [number, number] | null,
	clipBox: ClipBounds,
	clipPad: number,
	textLabel: ShapeLabelLayout | null,
	opacity: number,
): SkPicture {
	const reach = shadowReach(shadow, scale);
	const recX = clipBox.minX - clipPad - reach.left;
	const recY = clipBox.minY - clipPad - reach.top;
	const recW =
		clipBox.maxX - clipBox.minX + clipPad * 2 + reach.left + reach.right;
	const recH =
		clipBox.maxY - clipBox.minY + clipPad * 2 + reach.top + reach.bottom;

	const recorder = Skia.PictureRecorder();
	const canvas = recorder.beginRecording(Skia.XYWHRect(recX, recY, recW, recH));
	const filter = makeDropShadowFilter(shadow, scale);
	const shadowPaint = Skia.Paint();
	shadowPaint.setImageFilter(filter);
	if (opacity < 1) {
		shadowPaint.setAlphaf(opacity);
	}
	// Draw fill, stroke, tips, and embedded label/badge inside one drop-shadow
	// saved layer so the whole shape casts a single unified shadow without
	// double-darkening where stroke meets fill or label (or at opacity < 1).
	canvas.saveLayer(shadowPaint);
	if (built.fill && fillColor) {
		const fillPaint = Skia.Paint();
		fillPaint.setAntiAlias(true);
		fillPaint.setStyle(PaintStyle.Fill);
		fillPaint.setColor(colorWithOpacity(fillColor, fillOpacity));
		canvas.drawPath(built.fill, fillPaint);
		fillPaint.dispose();
	}
	if (built.stroke) {
		const strokePaint = Skia.Paint();
		strokePaint.setAntiAlias(true);
		strokePaint.setColor(Skia.Color(layer.color));
		let dashEffect: ReturnType<typeof Skia.PathEffect.MakeDash> | null = null;
		if (filledStroke) {
			strokePaint.setStyle(PaintStyle.Fill);
		} else {
			strokePaint.setStyle(PaintStyle.Stroke);
			strokePaint.setStrokeWidth(paintedStrokeWidth);
			strokePaint.setStrokeCap(StrokeCap.Round);
			strokePaint.setStrokeJoin(StrokeJoin.Round);
			if (dashIntervals) {
				dashEffect = Skia.PathEffect.MakeDash(dashIntervals, 0);
				strokePaint.setPathEffect(dashEffect);
			}
		}
		canvas.drawPath(built.stroke, strokePaint);
		dashEffect?.dispose();
		strokePaint.dispose();
	}
	if (built.filledTips) {
		const tipPaint = Skia.Paint();
		tipPaint.setAntiAlias(true);
		tipPaint.setStyle(PaintStyle.Fill);
		tipPaint.setColor(Skia.Color(layer.color));
		canvas.drawPath(built.filledTips, tipPaint);
		tipPaint.dispose();
	}
	if (built.strokedTips) {
		const tipPaint = Skia.Paint();
		tipPaint.setAntiAlias(true);
		tipPaint.setStyle(PaintStyle.Stroke);
		tipPaint.setStrokeWidth(thickness);
		tipPaint.setStrokeCap(StrokeCap.Round);
		tipPaint.setStrokeJoin(StrokeJoin.Round);
		tipPaint.setColor(Skia.Color(layer.color));
		canvas.drawPath(built.strokedTips, tipPaint);
		tipPaint.dispose();
	}
	if (built.badgeLabel) {
		canvas.drawPicture(built.badgeLabel);
	}
	if (textLabel) {
		canvas.drawPicture(textLabel.picture);
	}
	canvas.restore();
	shadowPaint.dispose();
	filter.dispose();
	const picture = freeWhenCollected(recorder.finishRecordingAsPicture());
	recorder.dispose();
	return picture;
}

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
	const line = isLine(layer);
	const halfLen = line ? layer.length / 2 : halfWidth;
	let built = paths.get(layer);
	if (!built) {
		const cornerRadius =
			!line && supportsCornerRadius(layer.shape)
				? (layer.cornerRadius ?? 0)
				: 0;
		const needsFill = !line && fillColor !== null;
		const needsStroke = shapeNeedsStroke(
			layer.shape,
			fillMode,
			fillColor,
			layer.color,
			strokeStyle,
		);
		const needsFilledTips = shapeNeedsFilledTips(
			layer.shape,
			strokeStyle,
			line ? layer : null,
		);
		const needsStrokedTips = shapeNeedsStrokedTips(
			layer.shape,
			strokeStyle,
			line ? layer : null,
		);
		const inset = Math.min(layer.strokeWidth, halfWidth, halfHeight);
		const strokeCoversAll = halfWidth <= inset || halfHeight <= inset;
		const badgePic =
			!line && layer.shape === "badge"
				? badgeLabelPicture(
						shapeBadgeText(layer),
						halfWidth,
						halfHeight,
						layer.strokeWidth,
						fillMode,
						layer.color,
						fillColor,
						getBadgeTypeface(),
						getBadgeFallbackTypeface(),
					)
				: null;
		built = {
			fill:
				!line && needsFill && !(needsStroke && strokeCoversAll)
					? freeWhenCollected(
							shapeStyledFillPath(
								layer.shape,
								halfWidth,
								halfHeight,
								cornerRadius,
								needsStroke ? inset / 2 : 0,
								strokeStyle,
								roughSeed,
								layer,
							),
						)
					: null,
			stroke: needsStroke
				? freeWhenCollected(
						shapeStrokePath(
							layer.shape,
							halfLen,
							halfHeight,
							layer.strokeWidth,
							cornerRadius,
							strokeStyle,
							roughSeed,
							layer,
						),
					)
				: null,
			filledTips:
				line && needsFilledTips
					? freeWhenCollected(
							shapeFilledTipsPath(
								layer.shape,
								halfLen,
								layer.strokeWidth,
								layer,
							),
						)
					: null,
			strokedTips:
				line && needsStrokedTips
					? freeWhenCollected(
							shapeStrokedTipsPath(
								layer.shape,
								halfLen,
								layer.strokeWidth,
								layer,
							),
						)
					: null,
			badgeLabel: badgePic ? freeWhenCollected(badgePic) : null,
			shadowPicture: null,
		};
		paths.set(layer, built);
	}

	const opacity = layer.opacity ?? 1;
	const fillOpacity = fillMode === "tinted" ? TINT_FILL_OPACITY : 1;
	const thickness = line
		? layer.strokeWidth
		: outlineThickness(box, layer.strokeWidth);
	const dashIntervals = strokeDashIntervals(strokeStyle, thickness);
	const paintedStrokeWidth =
		strokeStyle === "rough" ? roughStrokeWidth(thickness) : thickness;
	const clipPad =
		strokeStyle === "rough" ? roughClipMargin(layer.strokeWidth) : 1;
	const filledStroke = shapeStrokeIsFilled(
		layer.shape,
		strokeStyle,
		line ? layer : null,
	);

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

	const renderStrokedTips = (tipOpacity?: number) =>
		built.strokedTips && (
			<Path
				path={built.strokedTips}
				color={layer.color}
				opacity={tipOpacity}
				style="stroke"
				strokeWidth={thickness}
				strokeCap="round"
				strokeJoin="round"
			/>
		);

	const textLabel = shapeHasLabel(layer) ? layoutShapeLabel(layer) : null;
	const shadow = hasLayerShadow(layer.shadow) ? layer.shadow : null;

	const resolveClipBox = (): ClipBounds => {
		const baseClip =
			!line && layer.shape === "callout"
				? calloutVisualBounds(
						halfWidth,
						halfHeight,
						layer.strokeWidth,
						calloutTail(halfWidth, halfHeight, layer),
					)
				: {
						minX: -halfWidth,
						minY: -halfHeight,
						maxX: halfWidth,
						maxY: halfHeight,
					};
		return textLabel
			? {
					minX: Math.min(baseClip.minX, textLabel.bounds.minX),
					minY: Math.min(baseClip.minY, textLabel.bounds.minY),
					maxX: Math.max(baseClip.maxX, textLabel.bounds.maxX),
					maxY: Math.max(baseClip.maxY, textLabel.bounds.maxY),
				}
			: baseClip;
	};

	if (shadow) {
		if (opacity <= 0) return null;
		const labelPic = textLabel?.picture ?? null;
		if (!built.shadowPicture || built.shadowPicture.labelPicture !== labelPic) {
			built.shadowPicture = {
				picture: recordShadowedShape(
					built,
					layer,
					shadow,
					shapeShadowScale(layer),
					fillColor,
					fillOpacity,
					filledStroke,
					paintedStrokeWidth,
					thickness,
					dashIntervals,
					resolveClipBox(),
					clipPad,
					textLabel,
					opacity,
				),
				labelPicture: labelPic,
			};
		}
		return <Picture picture={built.shadowPicture.picture} />;
	}

	const partCount =
		(built.fill !== null && fillColor !== null ? 1 : 0) +
		(built.stroke !== null ? 1 : 0) +
		(built.filledTips !== null ? 1 : 0) +
		(built.strokedTips !== null ? 1 : 0) +
		(built.badgeLabel !== null ? 1 : 0) +
		(textLabel !== null ? 1 : 0);

	if (partCount > 1) {
		const content = (
			<>
				{built.fill && fillColor && (
					<Path path={built.fill} color={fillColor} opacity={fillOpacity} />
				)}
				{renderStroke()}
				{built.filledTips && (
					<Path path={built.filledTips} color={layer.color} />
				)}
				{renderStrokedTips()}
				{built.badgeLabel && <Picture picture={built.badgeLabel} />}
				{textLabel && <Picture picture={textLabel.picture} />}
			</>
		);
		if (opacity === 1) return content;
		// Isolate multi-path shapes before applying layer opacity so stroke/tips/
		// badge numerals/embedded labels occlude cleanly without double-darkening.
		const clipBox = resolveClipBox();
		return (
			<Group
				clip={rect(
					clipBox.minX - clipPad,
					clipBox.minY - clipPad,
					clipBox.maxX - clipBox.minX + clipPad * 2,
					clipBox.maxY - clipBox.minY + clipPad * 2,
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
	if (built.filledTips) {
		return (
			<Path path={built.filledTips} color={layer.color} opacity={opacity} />
		);
	}
	if (built.strokedTips) {
		return renderStrokedTips(opacity);
	}
	return null;
}
