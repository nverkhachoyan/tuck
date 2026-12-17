import { Group, Paint, Path, rect, Skia, type SkPath } from "react-native-skia";
import { freeWhenCollected } from "../../render/skiaMemory";
import { buildPath } from "../../render/strokePaths";
import {
	type BoxShapeKind,
	clampedCornerRadius,
	isLine,
	isLineShape,
	type ShapeKind,
	type ShapeLayer,
	shapeFillColor,
	shapeFillMode,
	TINT_FILL_OPACITY,
} from "./shape";
import { arrowHead, shapeBox } from "./shapeGeometry";

export function shapePath(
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

// Solid interior silhouette for filled/tinted box shapes. When paired with a
// stroke ring, `inset` places the fill edge at the stroke midline (inset = stroke/2)
// so there is no anti-aliasing seam and no outer fringing.
export function shapeFillPath(
	shape: BoxShapeKind,
	halfWidth: number,
	halfHeight: number,
	cornerRadius = 0,
	inset = 0,
): SkPath {
	"worklet";
	const builder = Skia.PathBuilder.Make();
	const hw = halfWidth - inset;
	const hh = halfHeight - inset;
	if (hw <= 0 || hh <= 0) return buildPath(builder);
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

type ShapePaths = {
	fill: SkPath | null;
	stroke: SkPath | null;
};

// A layer's paths never change in place, and the editor's crop preview and
// export draw the same layer objects.
const paths = new WeakMap<ShapeLayer, ShapePaths>();

export function ShapeLayerView({ layer }: { layer: ShapeLayer }) {
	const fillMode = shapeFillMode(layer);
	const fillColor = shapeFillColor(layer);
	const { halfWidth, halfHeight } = shapeBox(layer);
	let built = paths.get(layer);
	if (!built) {
		const cornerRadius =
			!isLine(layer) && layer.shape === "rectangle"
				? (layer.cornerRadius ?? 0)
				: 0;
		const needsFill = !isLine(layer) && fillColor !== null;
		const needsStroke =
			isLine(layer) || fillMode !== "filled" || fillColor !== layer.color;
		const inset = Math.min(layer.strokeWidth, halfWidth, halfHeight);
		const strokeCoversAll = halfWidth <= inset || halfHeight <= inset;
		built = {
			fill:
				needsFill && !(needsStroke && strokeCoversAll)
					? freeWhenCollected(
							shapeFillPath(
								layer.shape,
								halfWidth,
								halfHeight,
								cornerRadius,
								needsStroke ? inset / 2 : 0,
							),
						)
					: null,
			stroke: needsStroke
				? freeWhenCollected(
						shapePath(
							layer.shape,
							halfWidth,
							halfHeight,
							layer.strokeWidth,
							cornerRadius,
						),
					)
				: null,
		};
		paths.set(layer, built);
	}

	const opacity = layer.opacity ?? 1;
	const fillOpacity = fillMode === "tinted" ? TINT_FILL_OPACITY : 1;

	if (built.fill && built.stroke && fillColor) {
		const content = (
			<>
				<Path path={built.fill} color={fillColor} opacity={fillOpacity} />
				<Path path={built.stroke} color={layer.color} />
			</>
		);
		if (opacity === 1) return content;
		// Isolate fill + stroke before applying layer opacity so the stroke
		// occludes the fill cleanly without double-darkening overlap.
		return (
			<Group
				clip={rect(
					-halfWidth - 1,
					-halfHeight - 1,
					halfWidth * 2 + 2,
					halfHeight * 2 + 2,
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
		return <Path path={built.stroke} color={layer.color} opacity={opacity} />;
	}
	return null;
}
