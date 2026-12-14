import {
	Skia,
	type SkPath,
	type SkPathBuilder,
	type SkRect,
	StrokeCap,
	StrokeJoin,
} from "react-native-skia";
import { createStrokeCaches } from "../layers/strokes";
import { freeWhenCollected } from "./freeWhenCollected";

// `build` copies the path, and on web nothing but `dispose` frees the builder.
export function buildPath(builder: SkPathBuilder): SkPath {
	"worklet";
	const path = builder.build();
	builder.dispose();
	return path;
}

// Curves through the points' midpoints, so a finger's jitter doesn't show as
// corners.
export function strokePath(points: number[]): SkPath {
	"worklet";
	const builder = Skia.PathBuilder.Make();
	const count = points.length / 2;
	if (count === 0) return buildPath(builder);
	builder.moveTo(points[0], points[1]);
	// Both ends are straight: `CornerPathEffect` rounds only corners between
	// lines, so a curve here leaves one of `roundedEndsOutline`'s four sharp.
	if (count > 2) {
		builder.lineTo((points[0] + points[2]) / 2, (points[1] + points[3]) / 2);
	}
	for (let i = 1; i < count - 1; i++) {
		const x = points[i * 2];
		const y = points[i * 2 + 1];
		builder.quadTo(
			x,
			y,
			(x + points[i * 2 + 2]) / 2,
			(y + points[i * 2 + 3]) / 2,
		);
	}
	builder.lineTo(points[count * 2 - 2], points[count * 2 - 1]);
	return buildPath(builder);
}

// Cached paths and outlines are shared across undo snapshots and render threads,
// so shifts copy via a builder rather than mutating in place.
function offsetCachedPath(path: SkPath, dx: number, dy: number): SkPath {
	return freeWhenCollected(
		buildPath(Skia.PathBuilder.MakeFromPath(path).offset(dx, dy)),
	);
}

export const { pathFor, outlineFor } = createStrokeCaches<SkPath, SkPath>(
	(points) => freeWhenCollected(strokePath(points)),
	offsetCachedPath,
	(path, width) => {
		const outline = roundedEndsOutline(path, width);
		return outline ? freeWhenCollected(outline) : null;
	},
	offsetCachedPath,
);

// Filled with a corner effect (`ROUNDED_END`) to round a line's corners, since
// Skia's strokes end only butt, round, or square.
export function roundedEndsOutline(path: SkPath, width: number): SkPath | null {
	"worklet";
	return Skia.Path.Stroke(path, {
		width,
		cap: StrokeCap.Square,
		join: StrokeJoin.Round,
	});
}

// Bounds a layer saved around one stroke: unbounded, it costs the whole canvas
// every frame.
export function inkBounds(path: SkPath, reach: number): SkRect {
	"worklet";
	const box = path.computeTightBounds();
	return Skia.XYWHRect(
		box.x - reach,
		box.y - reach,
		box.width + reach * 2,
		box.height + reach * 2,
	);
}
