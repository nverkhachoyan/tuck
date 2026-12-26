import {
	BlendMode,
	FilterMode,
	MipmapMode,
	PaintStyle,
	rect,
	type SkCanvas,
	type SkImage,
	Skia,
	type SkPath,
	type SkPicture,
	type SkRect,
	StrokeCap,
	StrokeJoin,
} from "react-native-skia";
import type { Box, Transform } from "../document/geometry";
import type {
	RedactionEffect,
	RedactionMask,
	RedactionStrokes,
} from "../layers/redaction/redaction";
import { drawingBox, type MaskStroke } from "../layers/strokes";
import { filterReach, redactionFilter } from "./redactionFilters";
import { freeWhenCollected } from "./skiaMemory";
import { pathFor } from "./strokePaths";

// Past anything a canvas shows, for a recording sized by its clip.
const UNBOUNDED = 1_000_000;

type MaskMark = { path: SkPath; width: number; eraser: boolean };

function withReach(box: SkRect, reach: number): SkRect {
	"worklet";
	return rect(
		box.x - reach,
		box.y - reach,
		box.width + reach * 2,
		box.height + reach * 2,
	);
}

// The effect fills a layer, and `drawShape` masks it: what it draws keeps the
// effect. Skia's declarative API can't draw into a backdrop layer.
function recordRedaction(
	effect: RedactionEffect,
	transform: Transform,
	bounds: SkRect | null,
	drawShape: (canvas: SkCanvas) => void,
): SkPicture {
	"worklet";
	const recorder = Skia.PictureRecorder();
	const canvas = recorder.beginRecording(
		bounds ??
			Skia.XYWHRect(-UNBOUNDED, -UNBOUNDED, UNBOUNDED * 2, UNBOUNDED * 2),
	);
	if (effect.type === "solid") {
		canvas.saveLayer(undefined, bounds);
		canvas.drawColor(Skia.Color(effect.color));
	} else {
		const filter = redactionFilter(effect, transform);
		canvas.saveLayer(undefined, bounds, filter);
		filter.dispose();
	}
	const mask = Skia.Paint();
	mask.setBlendMode(BlendMode.DstIn);
	canvas.saveLayer(mask, bounds);
	drawShape(canvas);
	canvas.restore();
	canvas.restore();
	const picture = recorder.finishRecordingAsPicture();
	recorder.dispose();
	mask.dispose();
	return picture;
}

export function recordRedactionStrokes(
	effect: RedactionEffect,
	transform: Transform,
	strokeMarks: MaskMark[],
	live: { marks: MaskMark[]; layerTransform: Transform | null } | null,
	bounds: SkRect | null,
): SkPicture {
	"worklet";
	return recordRedaction(effect, transform, bounds, (canvas) => {
		const pen = Skia.Paint();
		pen.setAntiAlias(true);
		pen.setStyle(PaintStyle.Stroke);
		pen.setStrokeCap(StrokeCap.Round);
		pen.setStrokeJoin(StrokeJoin.Round);
		const eraser = pen.copy();
		eraser.setBlendMode(BlendMode.Clear);
		const draw = (mark: MaskMark) => {
			const paint = mark.eraser ? eraser : pen;
			paint.setStrokeWidth(mark.width);
			canvas.drawPath(mark.path, paint);
		};
		for (const mark of strokeMarks) draw(mark);
		if (live) {
			const t = live.layerTransform;
			canvas.save();
			// The live strokes are in document space: `toInverseTransformList`, in the
			// canvas's own calls.
			if (t) {
				canvas.scale(1 / t.scaleX, 1 / t.scaleY);
				canvas.rotate((-t.rotation * 180) / Math.PI, 0, 0);
				canvas.translate(-t.x, -t.y);
			}
			for (const mark of live.marks) draw(mark);
			canvas.restore();
		}
		pen.dispose();
		eraser.dispose();
	});
}

// A mask is as soft as the cut it came from, which would let the photo through
// a redaction. Past a fifth covered is hidden whole, with a smooth edge below it.
const HARDEN_ALPHA = [
	1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 6, -0.2,
];

type MaskShape = Pick<
	RedactionMask,
	"width" | "height" | "flipped" | "flippedY"
>;

export function recordMaskedRedaction(
	effect: RedactionEffect,
	mask: SkImage,
	{ width, height, flipped, flippedY }: MaskShape,
	transform: Transform,
): SkPicture {
	"worklet";
	const box = rect(-width / 2, -height / 2, width, height);
	return recordRedaction(
		effect,
		transform,
		withReach(box, filterReach(effect, transform)),
		(canvas) => {
			if (flipped || flippedY) {
				canvas.scale(flipped ? -1 : 1, flippedY ? -1 : 1);
			}
			const paint = Skia.Paint();
			const harden = Skia.ColorFilter.MakeMatrix(HARDEN_ALPHA);
			paint.setColorFilter(harden);
			canvas.drawImageRectOptions(
				mask,
				rect(0, 0, mask.width(), mask.height()),
				box,
				FilterMode.Linear,
				MipmapMode.None,
				paint,
			);
			harden.dispose();
			paint.dispose();
		},
	);
}

export function recordLayerStrokes(
	effect: RedactionEffect,
	strokeMarks: MaskMark[],
	box: Box,
	transform: Transform,
): SkPicture {
	"worklet";
	// A filter reads past the strokes, so tighter bounds would filter their edges
	// differently than painting does, when nothing bounds it.
	const { halfWidth, halfHeight } = box;
	return recordRedactionStrokes(
		effect,
		transform,
		strokeMarks,
		null,
		withReach(
			rect(-halfWidth, -halfHeight, halfWidth * 2, halfHeight * 2),
			filterReach(effect, transform),
		),
	);
}

const marks = new WeakMap<MaskStroke[], MaskMark[]>();

export function maskMarks(strokes: MaskStroke[]): MaskMark[] {
	let result = marks.get(strokes);
	if (!result) {
		result = strokes.map((stroke) => ({
			path: pathFor(stroke),
			width: stroke.width,
			eraser: stroke.type === "eraser",
		}));
		marks.set(strokes, result);
	}
	return result;
}

// Layers never change in place, so each version is recorded once.
const pictures = new WeakMap<RedactionStrokes, SkPicture>();

export function strokesPicture(layer: RedactionStrokes): SkPicture {
	let picture = pictures.get(layer);
	if (!picture) {
		picture = freeWhenCollected(
			recordLayerStrokes(
				layer.effect,
				maskMarks(layer.strokes),
				drawingBox(layer),
				layer.transform,
			),
		);
		pictures.set(layer, picture);
	}
	return picture;
}

// By decoded mask first: a picture keeps its mask's pixels alive, so it goes with
// the mask instead of staying with layers in the undo history.
const maskPictures = new WeakMap<SkImage, WeakMap<RedactionMask, SkPicture>>();

export function maskedRedactionPicture(
	layer: RedactionMask,
	mask: SkImage,
): SkPicture {
	let byLayer = maskPictures.get(mask);
	if (!byLayer) {
		byLayer = new WeakMap();
		maskPictures.set(mask, byLayer);
	}
	let picture = byLayer.get(layer);
	if (!picture) {
		picture = freeWhenCollected(
			recordMaskedRedaction(layer.effect, mask, layer, layer.transform),
		);
		byLayer.set(layer, picture);
	}
	return picture;
}
