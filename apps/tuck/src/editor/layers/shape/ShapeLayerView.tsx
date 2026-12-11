import { Path, Skia, type SkPath } from "react-native-skia";
import { freeWhenCollected } from "../../render/freeWhenCollected";
import { buildPath } from "../../render/strokePaths";
import { isLineShape, type ShapeKind, type ShapeLayer } from "./shape";
import { arrowHead, shapeBox } from "./shapeGeometry";

export function shapePath(
	shape: ShapeKind,
	halfWidth: number,
	halfHeight: number,
	strokeWidth: number,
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
	const inner = Skia.XYWHRect(
		-halfWidth + inset,
		-halfHeight + inset,
		(halfWidth - inset) * 2,
		(halfHeight - inset) * 2,
	);
	// The inner outline is wound the other way, which leaves the hole.
	if (shape === "rectangle") builder.addRect(outer).addRect(inner, true);
	else builder.addOval(outer).addOval(inner, true);
	return buildPath(builder);
}

// A layer's path never changes in place, and the editor's crop preview and
// export draw the same layer objects.
const paths = new WeakMap<ShapeLayer, SkPath>();

export function ShapeLayerView({ layer }: { layer: ShapeLayer }) {
	let path = paths.get(layer);
	if (!path) {
		const { halfWidth, halfHeight } = shapeBox(layer);
		path = freeWhenCollected(
			shapePath(layer.shape, halfWidth, halfHeight, layer.strokeWidth),
		);
		paths.set(layer, path);
	}
	return <Path path={path} color={layer.color} opacity={layer.opacity} />;
}
