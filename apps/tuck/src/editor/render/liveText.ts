import {
	PaintStyle,
	type SkCanvas,
	type SkColor,
	type SkFont,
	type SkImageFilter,
	Skia,
	type SkPaint,
	type SkPicture,
	type SkTypeface,
	StrokeJoin,
} from "react-native-skia";
import { type LayerShadow, shadowOpacity, shadowReach } from "../layers/shadow";
import {
	formatDisplayText,
	TEXT_BOX_PADDING,
	type TextAlign,
	type TextBackgroundStyle,
	type TextCase,
	type TextFont,
	textBackgroundOpacity,
	textBackgroundRadius,
	textBackgroundStyle,
	textOutlineWidth,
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
	letterSpacing?: number;
	textCase?: TextCase;
	typeface: SkTypeface | null;
};

export type LiveTextPictureSpec = {
	text: string;
	font: TextFont;
	fontSize: number;
	maxWidth: number;
	color: string;
	outlineColor: string | null;
	outlineWidth?: number;
	backgroundColor: string | null;
	backgroundStyle?: TextBackgroundStyle;
	backgroundRadius?: number;
	backgroundOpacity?: number;
	shadow?: LayerShadow | null;
	align: TextAlign;
	lineHeight: number;
	lineCount: number;
	restingHeight: number;
	ascent: number;
	descent: number;
	firstBaseline: number;
	letterSpacing?: number;
	textCase?: TextCase;
	typeface: SkTypeface | null;
};

function colorWithOpacity(color: string, opacity: number): SkColor {
	"worklet";
	const rgba = Skia.Color(color);
	if (opacity >= 1) return rgba;
	const out = new Float32Array(4);
	out[0] = rgba[0];
	out[1] = rgba[1];
	out[2] = rgba[2];
	out[3] = rgba[3] * opacity;
	return out;
}

function measureWorkletTextWidth(
	font: SkFont,
	text: string,
	trackingPx = 0,
): number {
	"worklet";
	if (text.length === 0) return 0;
	const glyphs = font.getGlyphIDs(text);
	const widths = font.getGlyphWidths(glyphs);
	let sum = 0;
	for (let i = 0; i < widths.length; i++) sum += widths[i];
	const base = sum > 0 ? sum : font.measureText(text).width;
	if (trackingPx === 0 || glyphs.length === 0) return base;
	// SkParagraph adds letterSpacing to each glyph's advance (including the last).
	return Math.max(0, base + trackingPx * glyphs.length);
}

function drawWorkletLine(
	canvas: SkCanvas,
	font: SkFont,
	text: string,
	x: number,
	y: number,
	paint: SkPaint,
	trackingPx: number,
): void {
	"worklet";
	if (text.length === 0) return;
	if (trackingPx === 0) {
		canvas.drawText(text, x, y, paint, font);
		return;
	}
	const glyphs = font.getGlyphIDs(text);
	if (glyphs.length === 0) return;
	const widths = font.getGlyphWidths(glyphs);
	const positions: { x: number; y: number }[] = new Array(glyphs.length);
	let cursorX = 0;
	for (let i = 0; i < glyphs.length; i++) {
		positions[i] = { x: cursorX, y: 0 };
		cursorX += (widths[i] ?? 0) + trackingPx;
	}
	canvas.drawGlyphs(glyphs, positions, x, y, font, paint);
}

function splitLongWord(
	font: SkFont,
	word: string,
	maxWidth: number,
	out: WrappedWorkletLine[],
	trackingPx = 0,
): WrappedWorkletLine {
	"worklet";
	const chars = Array.from(word);
	let chunk = "";
	let chunkW = 0;
	for (let c = 0; c < chars.length; c++) {
		const next = chunk + chars[c];
		const nextW = measureWorkletTextWidth(font, next, trackingPx);
		if (nextW > maxWidth && chunk.length > 0) {
			out.push({ text: chunk, width: chunkW });
			chunk = chars[c];
			chunkW = measureWorkletTextWidth(font, chunk, trackingPx);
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
	trackingPx = 0,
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
			const candW = measureWorkletTextWidth(font, candidate, trackingPx);
			if (candW <= maxWidth) {
				current = candidate;
				currentW = candW;
			} else if (current.length === 0) {
				const tail = splitLongWord(font, word, maxWidth, out, trackingPx);
				current = tail.text;
				currentW = tail.width;
			} else {
				out.push({ text: current, width: currentW });
				const wordW = measureWorkletTextWidth(font, word, trackingPx);
				if (wordW <= maxWidth) {
					current = word;
					currentW = wordW;
				} else {
					const tail = splitLongWord(font, word, maxWidth, out, trackingPx);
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
	const displayText = formatDisplayText(
		metrics.text,
		metrics.textCase ?? "none",
	);
	const trackingPx = (metrics.letterSpacing ?? 0) * metrics.fontSize;
	const lines = wrapWorkletLines(
		font,
		displayText || " ",
		maxWidth,
		trackingPx,
	);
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
 * (`SkFont`, `SkPaint`, `SkImageFilter`, `SkPath`, `SkPictureRecorder`); caller
 * owns the returned `SkPicture` (`noted` + `useFreeReplaced`).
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
		outlineWidth,
		backgroundColor,
		backgroundStyle,
		backgroundRadius,
		backgroundOpacity,
		shadow,
		align,
		lineHeight,
		lineCount,
		restingHeight,
		ascent,
		descent,
		firstBaseline,
		letterSpacing,
		textCase,
		typeface,
	} = spec;

	const font = Skia.Font(typeface, fontSize);
	const displayText = formatDisplayText(text, textCase ?? "none");
	const trackingPx = (letterSpacing ?? 0) * fontSize;
	const lines = wrapWorkletLines(
		font,
		displayText || " ",
		maxWidth,
		trackingPx,
	);
	const blockW = maxWidth;
	const blockH = blockHeightForLines(
		lines.length,
		lineCount,
		lineHeight,
		restingHeight,
	);
	const originX = -blockW / 2;
	const originY = -blockH / 2;
	const margin = fontSize * 2;
	const activeShadow =
		shadow != null && shadowOpacity(shadow) > 0 ? shadow : null;
	const reach = shadowReach(activeShadow, fontSize);

	const recorder = Skia.PictureRecorder();
	const canvas = recorder.beginRecording(
		Skia.XYWHRect(
			originX - margin - reach.left,
			originY - margin - reach.top,
			blockW + margin * 2 + reach.left + reach.right,
			blockH + margin * 2 + reach.top + reach.bottom,
		),
	);

	let shadowFilter: SkImageFilter | null = null;
	let shadowPaint: SkPaint | null = null;
	if (activeShadow) {
		const blur = Math.max(0, activeShadow.blur) * fontSize;
		shadowFilter = Skia.ImageFilter.MakeDropShadow(
			activeShadow.offsetX * fontSize,
			activeShadow.offsetY * fontSize,
			blur,
			blur,
			colorWithOpacity(activeShadow.color, shadowOpacity(activeShadow)),
			null,
		);
		shadowPaint = Skia.Paint();
		shadowPaint.setImageFilter(shadowFilter);
		canvas.saveLayer(shadowPaint);
	}

	if (backgroundColor !== null) {
		const boxPadX = TEXT_BOX_PADDING.x * fontSize;
		const boxPadY = TEXT_BOX_PADDING.y * fontSize;
		const radius = textBackgroundRadius({ backgroundRadius }) * fontSize;
		const builder = Skia.PathBuilder.Make();
		if (textBackgroundStyle({ backgroundStyle }) === "block") {
			if (blockW >= 1 && blockH >= 1) {
				builder.addRRect(
					Skia.RRectXY(
						Skia.XYWHRect(
							originX - boxPadX,
							originY - boxPadY,
							blockW + boxPadX * 2,
							blockH + boxPadY * 2,
						),
						radius,
						radius,
					),
				);
			}
		} else {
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
		}
		const bgPath = buildPath(builder);
		const bgPaint = Skia.Paint();
		bgPaint.setAntiAlias(true);
		bgPaint.setStyle(PaintStyle.Fill);
		bgPaint.setColor(
			colorWithOpacity(
				backgroundColor,
				textBackgroundOpacity({ backgroundOpacity }),
			),
		);
		canvas.drawPath(bgPath, bgPaint);
		bgPath.dispose();
		bgPaint.dispose();
	}

	if (outlineColor !== null) {
		const outlinePaint = Skia.Paint();
		outlinePaint.setAntiAlias(true);
		outlinePaint.setStyle(PaintStyle.Stroke);
		outlinePaint.setStrokeWidth(
			fontSize * textOutlineWidth({ font: fontName, outlineWidth }),
		);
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
			drawWorkletLine(
				canvas,
				font,
				item.text,
				drawX,
				originY + firstBaseline + i * lineHeight,
				outlinePaint,
				trackingPx,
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
		drawWorkletLine(
			canvas,
			font,
			item.text,
			drawX,
			originY + firstBaseline + i * lineHeight,
			fillPaint,
			trackingPx,
		);
	}
	fillPaint.dispose();

	if (shadowPaint && shadowFilter) {
		canvas.restore();
		shadowPaint.dispose();
		shadowFilter.dispose();
	}

	const picture = recorder.finishRecordingAsPicture();
	font.dispose();
	recorder.dispose();
	return picture;
}
