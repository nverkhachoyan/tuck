import {
	PaintStyle,
	type SkFont,
	Skia,
	type SkPicture,
	type SkTypeface,
	StrokeJoin,
} from "react-native-skia";
import {
	TEXT_BOX_PADDING,
	TEXT_BOX_RADIUS,
	TEXT_OUTLINE_WIDTH,
	type TextAlign,
	type TextFont,
} from "../layers/text/text";
import { buildPath } from "./strokePaths";

export type WrappedWorkletLine = {
	text: string;
	width: number;
};

/**
 * Calibrated text metrics carried into the UI thread for 60fps width-handle
 * reflow without running `SkParagraph` on the UI thread.
 */
export type LiveTextMetrics = {
	text: string;
	fontSize: number;
	padX: number;
	padY: number;
	lineHeight: number;
	lineCount: number;
	restingHeight: number;
	typeface: SkTypeface | null;
};

export type LiveTextPictureSpec = {
	text: string;
	font: TextFont;
	fontSize: number;
	maxWidth: number;
	color: string;
	outlineColor: string | null;
	backgroundColor: string | null;
	align: TextAlign;
	lineHeight: number;
	lineCount: number;
	restingHeight: number;
	ascent: number;
	descent: number;
	firstBaseline: number;
	typeface: SkTypeface | null;
};

function measureWorkletTextWidth(font: SkFont, text: string): number {
	"worklet";
	if (text.length === 0) return 0;
	const widths = font.getGlyphWidths(font.getGlyphIDs(text));
	let sum = 0;
	for (let i = 0; i < widths.length; i++) sum += widths[i];
	return sum > 0 ? sum : font.measureText(text).width;
}

function splitLongWord(
	font: SkFont,
	word: string,
	maxWidth: number,
	out: WrappedWorkletLine[],
): WrappedWorkletLine {
	"worklet";
	const chars = Array.from(word);
	let chunk = "";
	let chunkW = 0;
	for (let c = 0; c < chars.length; c++) {
		const next = chunk + chars[c];
		const nextW = measureWorkletTextWidth(font, next);
		if (nextW > maxWidth && chunk.length > 0) {
			out.push({ text: chunk, width: chunkW });
			chunk = chars[c];
			chunkW = measureWorkletTextWidth(font, chunk);
		} else {
			chunk = next;
			chunkW = nextW;
		}
	}
	return { text: chunk, width: chunkW };
}

/**
 * Worklet-safe, Paragraph-free word wrapper shared by live shape labels and
 * live text-width dragging. Preserves explicit newlines and breaks single
 * words wider than `maxWidth` by Unicode codepoint.
 */
export function wrapWorkletLines(
	font: SkFont,
	text: string,
	maxWidth: number,
): WrappedWorkletLine[] {
	"worklet";
	const out: WrappedWorkletLine[] = [];
	const paragraphs = text.split("\n");
	for (let p = 0; p < paragraphs.length; p++) {
		const para = paragraphs[p];
		if (para.length === 0) {
			out.push({ text: "", width: 0 });
			continue;
		}
		const words = para.split(" ");
		let current = "";
		let currentW = 0;
		for (let w = 0; w < words.length; w++) {
			const word = words[w];
			const candidate = current.length === 0 ? word : `${current} ${word}`;
			const candW = measureWorkletTextWidth(font, candidate);
			if (candW <= maxWidth) {
				current = candidate;
				currentW = candW;
			} else if (current.length === 0) {
				const tail = splitLongWord(font, word, maxWidth, out);
				current = tail.text;
				currentW = tail.width;
			} else {
				out.push({ text: current, width: currentW });
				const wordW = measureWorkletTextWidth(font, word);
				if (wordW <= maxWidth) {
					current = word;
					currentW = wordW;
				} else {
					const tail = splitLongWord(font, word, maxWidth, out);
					current = tail.text;
					currentW = tail.width;
				}
			}
		}
		out.push({ text: current, width: currentW });
	}
	return out;
}

function blockHeightForLines(
	wrappedCount: number,
	lineCount: number,
	lineHeight: number,
	restingHeight: number,
): number {
	"worklet";
	if (wrappedCount === lineCount && restingHeight > 0) return restingHeight;
	return Math.max(lineHeight, wrappedCount * lineHeight);
}

/**
 * Computes the live selection box `halfHeight` (in layer-local units) for a
 * text layer reflowed to `maxWidth` on the UI thread. Immediately disposes the
 * transient `SkFont`.
 */
export function measureLiveTextHalfHeight(
	metrics: LiveTextMetrics,
	maxWidth: number,
): number {
	"worklet";
	if (!metrics.typeface) {
		return metrics.restingHeight / 2 + metrics.padY;
	}
	const font = Skia.Font(metrics.typeface, metrics.fontSize);
	const lines = wrapWorkletLines(font, metrics.text || " ", maxWidth);
	font.dispose();
	const height = blockHeightForLines(
		lines.length,
		metrics.lineCount,
		metrics.lineHeight,
		metrics.restingHeight,
	);
	return height / 2 + metrics.padY;
}

/**
 * Worklet-safe, Paragraph-free `SkPicture` renderer for live 60fps text-width
 * dragging inside `LiveText`. Immediately disposes every transient Skia handle
 * (`SkFont`, `SkPaint`, `SkPath`, `SkPictureRecorder`); caller owns the
 * returned `SkPicture` (`noted` + `useFreeReplaced`).
 */
export function liveTextPicture(spec: LiveTextPictureSpec): SkPicture | null {
	"worklet";
	if (!spec.typeface) return null;
	const {
		text,
		font: fontName,
		fontSize,
		maxWidth,
		color,
		outlineColor,
		backgroundColor,
		align,
		lineHeight,
		lineCount,
		restingHeight,
		ascent,
		descent,
		firstBaseline,
		typeface,
	} = spec;

	const font = Skia.Font(typeface, fontSize);
	const lines = wrapWorkletLines(font, text || " ", maxWidth);
	const blockW = maxWidth;
	const blockH = blockHeightForLines(
		lines.length,
		lineCount,
		lineHeight,
		restingHeight,
	);
	const originX = -blockW / 2;
	const originY = -blockH / 2;
	const reach = fontSize * 2;

	const recorder = Skia.PictureRecorder();
	const canvas = recorder.beginRecording(
		Skia.XYWHRect(
			originX - reach,
			originY - reach,
			blockW + reach * 2,
			blockH + reach * 2,
		),
	);

	if (backgroundColor !== null) {
		const boxPadX = TEXT_BOX_PADDING.x * fontSize;
		const boxPadY = TEXT_BOX_PADDING.y * fontSize;
		const radius = TEXT_BOX_RADIUS * fontSize;
		const builder = Skia.PathBuilder.Make();
		for (let i = 0; i < lines.length; i++) {
			const item = lines[i];
			if (item.width < 1) continue;
			const drawX =
				align === "left"
					? originX
					: align === "right"
						? originX + blockW - item.width
						: originX + (blockW - item.width) / 2;
			const baseline = originY + firstBaseline + i * lineHeight;
			builder.addRRect(
				Skia.RRectXY(
					Skia.XYWHRect(
						drawX - boxPadX,
						baseline - ascent - boxPadY,
						item.width + boxPadX * 2,
						ascent + descent + boxPadY * 2,
					),
					radius,
					radius,
				),
			);
		}
		const bgPath = buildPath(builder);
		const bgPaint = Skia.Paint();
		bgPaint.setAntiAlias(true);
		bgPaint.setStyle(PaintStyle.Fill);
		bgPaint.setColor(Skia.Color(backgroundColor));
		canvas.drawPath(bgPath, bgPaint);
		bgPath.dispose();
		bgPaint.dispose();
	}

	if (outlineColor !== null) {
		const outlinePaint = Skia.Paint();
		outlinePaint.setAntiAlias(true);
		outlinePaint.setStyle(PaintStyle.Stroke);
		outlinePaint.setStrokeWidth(fontSize * TEXT_OUTLINE_WIDTH[fontName]);
		outlinePaint.setStrokeJoin(StrokeJoin.Round);
		outlinePaint.setColor(Skia.Color(outlineColor));
		for (let i = 0; i < lines.length; i++) {
			const item = lines[i];
			if (item.text.length === 0) continue;
			const drawX =
				align === "left"
					? originX
					: align === "right"
						? originX + blockW - item.width
						: originX + (blockW - item.width) / 2;
			canvas.drawText(
				item.text,
				drawX,
				originY + firstBaseline + i * lineHeight,
				outlinePaint,
				font,
			);
		}
		outlinePaint.dispose();
	}

	const fillPaint = Skia.Paint();
	fillPaint.setAntiAlias(true);
	fillPaint.setStyle(PaintStyle.Fill);
	fillPaint.setColor(Skia.Color(color));
	for (let i = 0; i < lines.length; i++) {
		const item = lines[i];
		if (item.text.length === 0) continue;
		const drawX =
			align === "left"
				? originX
				: align === "right"
					? originX + blockW - item.width
					: originX + (blockW - item.width) / 2;
		canvas.drawText(
			item.text,
			drawX,
			originY + firstBaseline + i * lineHeight,
			fillPaint,
			font,
		);
	}
	fillPaint.dispose();

	const picture = recorder.finishRecordingAsPicture();
	font.dispose();
	recorder.dispose();
	return picture;
}
