import {
	BlendMode,
	BlurStyle,
	PaintStyle,
	type SkCanvas,
	Skia,
	type SkPath,
	type SkPicture,
	StrokeCap,
	StrokeJoin,
} from "react-native-skia";
import { mixColors } from "@/ui/color/color";
import {
	type DrawingLayer,
	inkOpacity,
	inkRect,
	NEON_CORE,
	NEON_CORE_WHITE,
	NEON_GLOW,
	NEON_GLOW_BLUR,
	NEON_TUBE,
	ROUNDED_END,
	type Stroke,
	strokeEnds,
	strokeOpacity,
	visibleReach,
} from "../layers/drawing/drawing";
import { createPictureCache } from "../layers/drawing/drawingPictures";
import { inkBounds, pathFor, roundedEndsOutline } from "./strokePaths";

function drawStroke(canvas: SkCanvas, stroke: Stroke, full: boolean) {
	const path = pathFor(stroke);
	if (stroke.type === "pen" && stroke.tip === "neon") {
		const { color, width } = stroke;
		const opacity = strokeOpacity(stroke);
		const fade = opacity < 1 ? Skia.Paint() : null;
		const glowPaint = Skia.Paint();
		const tubePaint = Skia.Paint();
		const corePaint = Skia.Paint();
		// CanvasKit has no finalizer, so whatever isn't disposed here stays in the
		// web heap for every stroke drawn.
		const glow = Skia.MaskFilter.MakeBlur(
			BlurStyle.Normal,
			width * NEON_GLOW_BLUR,
			true,
		);
		try {
			// Faded as a whole so the glow doesn't show through the tube.
			if (fade) {
				fade.setAlphaf(opacity);
				canvas.saveLayer(fade, inkBounds(path, visibleReach(stroke)));
			}
			glowPaint.setAntiAlias(true);
			glowPaint.setStyle(PaintStyle.Stroke);
			glowPaint.setStrokeCap(StrokeCap.Round);
			glowPaint.setStrokeJoin(StrokeJoin.Round);
			glowPaint.setStrokeWidth(width * NEON_GLOW);
			glowPaint.setColor(Skia.Color(color));
			glowPaint.setMaskFilter(glow);
			canvas.drawPath(path, glowPaint);

			tubePaint.setAntiAlias(true);
			tubePaint.setStyle(PaintStyle.Stroke);
			tubePaint.setStrokeCap(StrokeCap.Round);
			tubePaint.setStrokeJoin(StrokeJoin.Round);
			tubePaint.setStrokeWidth(width * NEON_TUBE);
			tubePaint.setColor(Skia.Color(color));
			canvas.drawPath(path, tubePaint);

			corePaint.setAntiAlias(true);
			corePaint.setStyle(PaintStyle.Stroke);
			corePaint.setStrokeCap(StrokeCap.Round);
			corePaint.setStrokeJoin(StrokeJoin.Round);
			corePaint.setStrokeWidth(width * NEON_CORE);
			corePaint.setColor(
				Skia.Color(mixColors(color, "#FFFFFF", NEON_CORE_WHITE)),
			);
			canvas.drawPath(path, corePaint);
			if (fade) canvas.restore();
		} finally {
			fade?.dispose();
			glowPaint.dispose();
			tubePaint.dispose();
			corePaint.dispose();
			glow.dispose();
		}
		return;
	}

	const paint = Skia.Paint();
	const ends = stroke.type === "pen" ? strokeEnds(stroke) : "round";
	// The picture copies the outline as it records, so dispose it right after.
	const outline =
		ends === "rounded" ? roundedEndsOutline(path, stroke.width) : null;
	const corner = outline
		? Skia.PathEffect.MakeCorner(stroke.width * ROUNDED_END)
		: null;
	try {
		paint.setAntiAlias(true);
		paint.setStyle(PaintStyle.Stroke);
		paint.setStrokeJoin(StrokeJoin.Round);
		if (stroke.type === "eraser") {
			paint.setStrokeCap(StrokeCap.Round);
			paint.setStrokeWidth(stroke.width);
			paint.setColor(Skia.Color("black"));
			paint.setBlendMode(BlendMode.Clear);
		} else {
			paint.setStrokeCap(ends === "round" ? StrokeCap.Round : StrokeCap.Square);
			paint.setStrokeWidth(stroke.width);
			paint.setColor(Skia.Color(stroke.color));
			paint.setAlphaf(inkOpacity(stroke, full));
		}
		if (outline && corner) {
			paint.setStyle(PaintStyle.Fill);
			paint.setPathEffect(corner);
			canvas.drawPath(outline, paint);
		} else {
			canvas.drawPath(path, paint);
		}
	} finally {
		paint.dispose();
		corner?.dispose();
		outline?.dispose();
	}
}

// Two frames: after an update, the canvas replays its last recording for one.
function afterSkiaDraws(free: () => void) {
	requestAnimationFrame(() => requestAnimationFrame(free));
}

// Only the latest release may free an outline, and only if nothing holds it by
// then (docs/GOTCHAS.md, "A delayed free can belong to an earlier release").
const heldOutlines = new Map<SkPath, { holders: number; release: number }>();
let releases = 0;

export function holdOutline(outline: SkPath): () => void {
	const entry = heldOutlines.get(outline) ?? { holders: 0, release: 0 };
	entry.holders += 1;
	heldOutlines.set(outline, entry);
	return () => {
		entry.holders -= 1;
		const mine = ++releases;
		entry.release = mine;
		afterSkiaDraws(() => {
			if (entry.holders > 0 || entry.release !== mine) return;
			heldOutlines.delete(outline);
			outline.dispose();
		});
	};
}

const drawingPictures = createPictureCache<SkPicture>(afterSkiaDraws);

export function holdDrawingPicture(picture: SkPicture): () => void {
	return drawingPictures.hold(picture);
}

// Pictures an offscreen draw recorded stay alive until the returned function runs,
// even if a newer recording of the same layer replaces them.
export function retainDrawingPictures(): () => void {
	return drawingPictures.beginDraw();
}

// Erasers clear inside a layer the picture saves itself: Skia drops a paintless
// layer around a single draw, and they'd clear what's under the drawing.
export function drawingPicture(
	layer: DrawingLayer,
	multiply: boolean,
): SkPicture {
	return drawingPictures.pictureFor(
		layer.id,
		{ strokes: layer.strokes, multiply },
		() => {
			const bounds = inkRect(layer);
			const rect = Skia.XYWHRect(
				bounds.x,
				bounds.y,
				bounds.width,
				bounds.height,
			);
			const recorder = Skia.PictureRecorder();
			try {
				const canvas = recorder.beginRecording(rect);
				const erases = layer.strokes.some((stroke) => stroke.type === "eraser");
				if (erases) canvas.saveLayer(undefined, rect);
				for (const stroke of layer.strokes) {
					drawStroke(canvas, stroke, multiply);
				}
				if (erases) canvas.restore();
				return recorder.finishRecordingAsPicture();
			} finally {
				// Finishing copies the commands out but doesn't delete the recorder.
				recorder.dispose();
			}
		},
	);
}
