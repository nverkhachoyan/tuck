import { useEffect } from "react";
import { PixelRatio } from "react-native";
import { type DerivedValue, useDerivedValue } from "react-native-reanimated";
import {
	ClipOp,
	PaintStyle,
	Picture,
	type SkCanvas,
	type SkFont,
	Skia,
	type SkPaint,
	type SkPicture,
	useFont,
} from "react-native-skia";
import { colors } from "@/ui/theme";
import { groupBounds, type Size } from "../../document/geometry";
import { holdUntilDrawn } from "../../render/skiaMemory";
import { type LiveTransform, liveFrame } from "../selection/liveTransform";
import { noted, useBuilt, useFreeReplaced } from "../useFreeReplaced";
import { RULER_DEPTH, rulerSpacing, stepsBetween } from "./rulerTicks";
import { readShownViewport, type ShownViewport } from "./shownViewport";
import { type DocumentViewport, zoomPercentForScale } from "./viewport";

const LABEL_SIZE = 10;
const LABEL_BASELINE = 10;
const LABEL_INSET = 3;
const CORNER_SCALE = 0.9;
const TICK_LENGTH = { label: 10, half: 6, tick: 3 };
// Labels past the document's edges.
const OUTSIDE_ALPHA = 0.55;

type Span = { from: number; to: number };

export type RulerReading = {
	viewport: DocumentViewport;
	documentSize: Size;
	selection: { x: Span; y: Span } | null;
};

// One ruler, drawn along local x with its depth along local y: the left one
// is the top one turned a quarter counterclockwise, so `flip` negates
// positions to run its numbers up the screen.
type Axis = {
	length: number;
	offset: number;
	scale: number;
	documentLength: number;
	selection: Span | null;
	flip: boolean;
};

function drawAxis(
	canvas: SkCanvas,
	paint: SkPaint,
	font: SkFont | null,
	axis: Axis,
	pixel: number,
) {
	"worklet";
	const { length, offset, scale, documentLength, selection, flip } = axis;
	const toLocal = (at: number) => (flip ? -at : at);
	const screen = (position: number) => offset + position * scale;
	const band = (from: number, to: number) => {
		const a = toLocal(screen(from));
		const b = toLocal(screen(to));
		return Skia.XYWHRect(Math.min(a, b), 0, Math.abs(b - a), RULER_DEPTH);
	};
	canvas.save();
	const strip = band((RULER_DEPTH - offset) / scale, (length - offset) / scale);
	canvas.clipRect(strip, ClipOp.Intersect, false);
	paint.setColor(Skia.Color(colors.hoverOverlay));
	canvas.drawRect(band(0, documentLength), paint);
	if (selection) {
		paint.setColor(Skia.Color(colors.highlight));
		canvas.drawRect(band(selection.from, selection.to), paint);
	}
	const from = (RULER_DEPTH - offset) / scale;
	const to = (length - offset) / scale;
	const spacing = rulerSpacing(scale, from, to);
	const builder = Skia.PathBuilder.Make();
	for (const position of stepsBetween(from, to, spacing.tick)) {
		const reach =
			position % spacing.label === 0
				? TICK_LENGTH.label
				: spacing.half > 0 && position % spacing.half === 0
					? TICK_LENGTH.half
					: TICK_LENGTH.tick;
		const at = toLocal(
			(Math.round(screen(position) / pixel - 0.5) + 0.5) * pixel,
		);
		builder.moveTo(at, RULER_DEPTH - reach);
		builder.lineTo(at, RULER_DEPTH);
	}
	const ticks = builder.build();
	builder.dispose();
	const labels = font ? stepsBetween(from, to, spacing.label) : [];
	const ink = (color: string) => {
		paint.setStyle(PaintStyle.Stroke);
		paint.setStrokeWidth(0);
		paint.setColor(Skia.Color(color));
		canvas.drawPath(ticks, paint);
		paint.setStyle(PaintStyle.Fill);
		if (!font) return;
		for (const position of labels) {
			const outside = position < 0 || position > documentLength;
			paint.setAlphaf(outside ? OUTSIDE_ALPHA : 1);
			canvas.drawText(
				String(position),
				toLocal(screen(position)) + LABEL_INSET,
				LABEL_BASELINE,
				paint,
				font,
			);
		}
		paint.setAlphaf(1);
	};
	ink(colors.rulerInk);
	if (selection) {
		canvas.clipRect(
			band(selection.from, selection.to),
			ClipOp.Intersect,
			false,
		);
		ink(colors.onHighlight);
	}
	ticks.dispose();
	canvas.restore();
}

function drawRulers(
	view: Size,
	{ viewport, documentSize, selection }: RulerReading,
	zoomed: boolean,
	font: SkFont | null,
	pixel: number,
): SkPicture {
	"worklet";
	const recorder = Skia.PictureRecorder();
	const canvas = recorder.beginRecording(
		Skia.XYWHRect(0, 0, view.width, view.height),
	);
	const paint = Skia.Paint();
	paint.setAntiAlias(true);
	paint.setColor(Skia.Color(colors.ruler));
	canvas.drawRect(Skia.XYWHRect(0, 0, view.width, RULER_DEPTH), paint);
	canvas.drawRect(
		Skia.XYWHRect(0, RULER_DEPTH, RULER_DEPTH, view.height - RULER_DEPTH),
		paint,
	);
	const { scale } = viewport;
	if (scale > 0) {
		drawAxis(
			canvas,
			paint,
			font,
			{
				length: view.width,
				offset: viewport.offsetX,
				scale,
				documentLength: documentSize.width,
				selection: selection?.x ?? null,
				flip: false,
			},
			pixel,
		);
		canvas.save();
		canvas.rotate(-90, 0, 0);
		drawAxis(
			canvas,
			paint,
			font,
			{
				length: view.height,
				offset: viewport.offsetY,
				scale,
				documentLength: documentSize.height,
				selection: selection?.y ?? null,
				flip: true,
			},
			pixel,
		);
		canvas.restore();
	}
	paint.setColor(Skia.Color(colors.grid));
	paint.setStyle(PaintStyle.Stroke);
	paint.setStrokeWidth(0);
	const edge = RULER_DEPTH - pixel / 2;
	canvas.drawLine(RULER_DEPTH, edge, view.width, edge, paint);
	canvas.drawLine(edge, RULER_DEPTH, edge, view.height, paint);
	paint.setStyle(PaintStyle.Fill);
	if (font && scale > 0) {
		paint.setColor(Skia.Color(colors.rulerInk));
		const zoom = `${zoomPercentForScale(scale)}%`;
		const width = font.measureText(zoom).width * CORNER_SCALE;
		canvas.save();
		canvas.translate((RULER_DEPTH - width) / 2, 14);
		canvas.scale(CORNER_SCALE, CORNER_SCALE);
		canvas.drawText(zoom, 0, 0, paint, font);
		canvas.restore();
		if (zoomed) {
			const left = Math.max(0, (RULER_DEPTH - viewport.offsetX) / scale);
			const right = Math.min(
				documentSize.width,
				(view.width - viewport.offsetX) / scale,
			);
			const top = Math.max(0, (RULER_DEPTH - viewport.offsetY) / scale);
			const bottom = Math.min(
				documentSize.height,
				(view.height - viewport.offsetY) / scale,
			);
			const span = `${Math.max(0, Math.round(right - left))} × ${Math.max(0, Math.round(bottom - top))}`;
			const spanWidth = font.measureText(span).width;
			const x = view.width - spanWidth - LABEL_INSET * 2;
			paint.setColor(Skia.Color(colors.ruler));
			canvas.drawRect(
				Skia.XYWHRect(
					x - LABEL_INSET * 2,
					0,
					view.width - x + LABEL_INSET * 2,
					RULER_DEPTH - 1,
				),
				paint,
			);
			paint.setColor(Skia.Color(colors.rulerInk));
			canvas.drawText(span, x, 15, paint, font);
		}
	}
	paint.dispose();
	const picture = recorder.finishRecordingAsPicture();
	recorder.dispose();
	return picture;
}

/**
 * Rulers along the canvas's top and left in document pixels, with the zoom
 * in their corner, the span in view while zoomed in, and the selection's
 * extent in yellow. Drawn each frame from the shown viewport, so they keep
 * up with a pinch or pan before it settles.
 */
export function Rulers({
	shown,
	view,
	documentSize,
	live,
	selected,
	zoomed,
}: {
	shown: ShownViewport;
	view: Size;
	documentSize: Size;
	live: LiveTransform;
	selected: boolean;
	zoomed: boolean;
}) {
	const reading = useDerivedValue<RulerReading>(() => {
		const frame = selected ? groupBounds([liveFrame(live)]) : null;
		const selection = frame && {
			x: {
				from: frame.transform.x - frame.box.halfWidth,
				to: frame.transform.x + frame.box.halfWidth,
			},
			y: {
				from: frame.transform.y - frame.box.halfHeight,
				to: frame.transform.y + frame.box.halfHeight,
			},
		};
		return { viewport: readShownViewport(shown), documentSize, selection };
	});
	return <RulerStrips reading={reading} view={view} zoomed={zoomed} />;
}

export function RulerStrips({
	reading,
	view,
	zoomed = false,
}: {
	reading: DerivedValue<RulerReading>;
	view: Size;
	zoomed?: boolean;
}) {
	const font = useFont(
		require("../../../../assets/fonts/ArchivoNarrow-SemiBold.ttf"),
		LABEL_SIZE,
	);
	useEffect(() => (font ? holdUntilDrawn(font) : undefined), [font]);
	const pixel = 1 / PixelRatio.get();
	const built = useBuilt();
	const picture = useDerivedValue(() =>
		noted(built, drawRulers(view, reading.value, zoomed, font, pixel)),
	);
	useFreeReplaced(built, picture);
	return <Picture picture={picture} />;
}
