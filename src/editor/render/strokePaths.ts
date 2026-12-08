import {
	Skia,
	type SkPath,
	type SkPathBuilder,
	type SkRect,
	StrokeCap,
	StrokeJoin,
} from "react-native-skia";
import type { MaskStroke } from "../layers/strokes";

// PathBuilder.build() copies; on web nothing but dispose() frees the builder.
function built(builder: SkPathBuilder): SkPath {
	"worklet";
	const path = builder.build();
	builder.dispose();
	return path;
}

export function strokePath(points: number[]): SkPath {
	"worklet";
	const builder = Skia.PathBuilder.Make();
	const count = points.length / 2;
	if (count === 0) return built(builder);
	builder.moveTo(points[0], points[1]);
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
	return built(builder);
}

// Strokes never change in place, so each stroke's path is built once.
const paths = new WeakMap<MaskStroke, SkPath>();

export function pathFor(stroke: MaskStroke): SkPath {
	let path = paths.get(stroke);
	if (!path) {
		path = strokePath(stroke.points);
		paths.set(stroke, path);
	}
	return path;
}

// Square-ended outline filled with a corner effect to round ends (Skia caps lack rounded-square).
export function roundedEndsOutline(path: SkPath, width: number): SkPath | null {
	"worklet";
	return Skia.Path.Stroke(path, {
		width,
		cap: StrokeCap.Square,
		join: StrokeJoin.Round,
	});
}

// Bounds a saved layer around one stroke; unbounded, it allocates the whole canvas every frame.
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
