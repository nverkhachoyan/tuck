import {
	type CaretAffinity,
	type CaretLayout,
	createCaretLayout,
	type HitTestResult,
	type TextLine,
	type TextSelection,
} from "@tuck/skia-text-input/core";
import {
	PaintStyle,
	type SkColor,
	Skia,
	type SkPaint,
	type SkParagraph,
	type SkPath,
	type SkPicture,
	TextAlign as SkTextAlign,
	type SkTextStyle,
	StrokeJoin,
} from "react-native-skia";
import type { Box, Point, Rect, Size } from "../../document/geometry";
import { splitEmojiRuns } from "../../render/emojiRuns";
import {
	fallbackFonts,
	fallbackFontsVersion,
} from "../../render/fallbackFonts";
import { getFontProvider } from "../../render/fonts";
import { freeWhenCollected } from "../../render/skiaMemory";
import { buildPath } from "../../render/strokePaths";
import { type LayerShadow, shadowOpacity, shadowReach } from "../shadow";
import {
	type DisplayTextMap,
	displayToSourceIndex,
	formatDisplayText,
	mapDisplayText,
	sourceToDisplayIndex,
	TEXT_BOX_PADDING,
	type TextAlign,
	type TextLayer,
	textBackgroundOpacity,
	textBackgroundRadius,
	textBackgroundStyle,
	textCaseOf,
	textFontFamily,
	textLetterSpacing,
	textLineHeight,
	textOutlineWidth,
	textSelectionPadding,
	textWidthMode,
} from "./text";

export type TextLayerLayout = {
	// Drawn first, behind the text: a box around each line; null when disabled.
	background: SkPath | null;
	// The outline, if any, behind the fill. Never the paragraphs themselves: Skia's
	// `Paragraph` lays one out again as it draws, and render threads share it.
	text: SkPicture;
	// The laid-out text block in the layer's local space, centered on the origin.
	width: number;
	height: number;
	// Calibrated line metrics from SkParagraph so live UI-thread reflow matches
	// committed vertical rhythm without running Paragraph on the UI thread.
	lineHeight: number;
	lineCount: number;
	ascent: number;
	descent: number;
	firstBaseline: number;
};

const skTextAlign: Record<TextAlign, SkTextAlign> = {
	left: SkTextAlign.Left,
	center: SkTextAlign.Center,
	right: SkTextAlign.Right,
};

export function hasLayerShadow(
	shadow: LayerShadow | null | undefined,
): shadow is LayerShadow {
	"worklet";
	return shadow != null && shadowOpacity(shadow) > 0;
}

function colorWithOpacity(color: string, opacity: number): SkColor {
	const rgba = Skia.Color(color);
	if (opacity >= 1) return rgba;
	const out = new Float32Array(4);
	out[0] = rgba[0];
	out[1] = rgba[1];
	out[2] = rgba[2];
	out[3] = rgba[3] * opacity;
	return out;
}

function displayFontText(layer: TextLayer) {
	const textCase = textCaseOf(layer);
	if (textCase === "none") return layer;
	return {
		text: formatDisplayText(layer.text, textCase),
		font: layer.font,
		fontWeight: layer.fontWeight,
	};
}

// Layers are immutable, so a layer object lays out the same way, until fonts it
// was missing load. The renderer and hit-testing ask for the same layer's
// layout on every frame and tap; the WeakMap lets replaced layers (and their
// paragraphs) be collected.
function oncePerLayer<T>(layOut: (layer: TextLayer) => T) {
	const cache = new WeakMap<
		TextLayer,
		{ layout: T; complete: boolean; version: number }
	>();
	return (layer: TextLayer): T => {
		const version = fallbackFontsVersion();
		const cached = cache.get(layer);
		if (cached && (cached.complete || cached.version === version)) {
			return cached.layout;
		}
		const layout = layOut(layer);
		const complete = fallbackFonts(displayFontText(layer)).loading === null;
		cache.set(layer, { layout, complete, version });
		return layout;
	};
}

export const layoutTextLayer = oncePerLayer((layer): TextLayerLayout => {
	const displayText = formatDisplayText(layer.text, textCaseOf(layer));
	const fill = buildParagraph(layer, displayText);
	const outline =
		layer.outlineColor === null
			? null
			: buildParagraph(layer, displayText, layer.outlineColor);

	// In `"auto"` mode, wrap at maxWidth then shrink the box to the longest line
	// so the block's center is the text's center (`ceil` keeps the re-layout from
	// wrapping a line that exactly fit). In `"fixed"` mode, keep the full column
	// width so left/center/right align against the fixed edges.
	let width = layer.maxWidth;
	fill.layout(width);
	if (textWidthMode(layer) === "auto") {
		width = Math.min(Math.ceil(fill.getLongestLine()), layer.maxWidth);
		fill.layout(width);
	}
	outline?.layout(width);
	const height = fill.getHeight();
	const lineMetrics = fill.getLineMetrics();
	const lineCount = Math.max(1, lineMetrics.length);
	const firstLine = lineMetrics[0];
	const lineHeight =
		height > 0
			? height / lineCount
			: (firstLine?.height ?? layer.fontSize * 1.18);
	const ascent = firstLine?.ascent ?? layer.fontSize * 0.8;
	const descent = firstLine?.descent ?? layer.fontSize * 0.2;
	const firstBaseline = firstLine?.baseline ?? ascent;
	const background =
		layer.backgroundColor === null
			? null
			: textBackgroundStyle(layer) === "block"
				? blockBox(layer, width, height)
				: lineBoxes(layer, lineMetrics, width, height);

	const text = recordText(
		outline ? [outline, fill] : [fill],
		layer,
		{ width, height },
		background,
	);
	outline?.dispose();
	fill.dispose();
	return {
		background,
		text,
		width,
		height,
		lineHeight,
		lineCount,
		ascent,
		descent,
		firstBaseline,
	};
});

function recordText(
	paragraphs: SkParagraph[],
	layer: TextLayer,
	{ width, height }: Size,
	background: SkPath | null,
): SkPicture {
	const recorder = Skia.PictureRecorder();
	// Glyphs and their outline can reach past the lines' box.
	const margin = layer.fontSize * 2;
	const shadow = hasLayerShadow(layer.shadow) ? layer.shadow : null;
	const reach = shadowReach(shadow, layer.fontSize);
	const canvas = recorder.beginRecording(
		Skia.XYWHRect(
			-width / 2 - margin - reach.left,
			-height / 2 - margin - reach.top,
			width + margin * 2 + reach.left + reach.right,
			height + margin * 2 + reach.top + reach.bottom,
		),
	);
	if (shadow) {
		const blur = Math.max(0, shadow.blur) * layer.fontSize;
		const filter = Skia.ImageFilter.MakeDropShadow(
			shadow.offsetX * layer.fontSize,
			shadow.offsetY * layer.fontSize,
			blur,
			blur,
			colorWithOpacity(shadow.color, shadowOpacity(shadow)),
			null,
		);
		const shadowPaint = Skia.Paint();
		shadowPaint.setImageFilter(filter);
		// Draw background + outline + fill inside one drop-shadow layer so the
		// whole text layer casts a single unified shadow without double-darkening.
		canvas.saveLayer(shadowPaint);
		if (background && layer.backgroundColor !== null) {
			const bgPaint = Skia.Paint();
			bgPaint.setAntiAlias(true);
			bgPaint.setStyle(PaintStyle.Fill);
			bgPaint.setColor(
				colorWithOpacity(layer.backgroundColor, textBackgroundOpacity(layer)),
			);
			canvas.drawPath(background, bgPaint);
			bgPaint.dispose();
		}
		for (const paragraph of paragraphs) {
			paragraph.paint(canvas, -width / 2, -height / 2);
		}
		canvas.restore();
		shadowPaint.dispose();
		filter.dispose();
	} else {
		for (const paragraph of paragraphs) {
			paragraph.paint(canvas, -width / 2, -height / 2);
		}
	}
	const picture = freeWhenCollected(recorder.finishRecordingAsPicture());
	recorder.dispose();
	return picture;
}

/** A text layer's laid-out text, and box if any, plus padding; see `layerBounds`. */
export function textLayerBounds(layer: TextLayer, minPadding = 0): Box {
	const { width, height } = layoutTextLayer(layer);
	const pad = textSelectionPadding(
		layer.fontSize,
		layer.backgroundColor !== null,
	);
	const padX = Math.max(pad.x, minPadding);
	const padY = Math.max(pad.y, minPadding);
	return { halfWidth: width / 2 + padX, halfHeight: height / 2 + padY };
}

// One path, so neighboring lines' boxes fill once where they overlap.
function lineBoxes(
	layer: TextLayer,
	lines: ReturnType<SkParagraph["getLineMetrics"]>,
	width: number,
	height: number,
): SkPath {
	const padX = TEXT_BOX_PADDING.x * layer.fontSize;
	const padY = TEXT_BOX_PADDING.y * layer.fontSize;
	const radius = textBackgroundRadius(layer) * layer.fontSize;
	const builder = Skia.PathBuilder.Make();
	for (const line of lines) {
		if (line.width < 1) continue;
		const rect = Skia.XYWHRect(
			line.left - padX - width / 2,
			line.baseline - line.ascent - padY - height / 2,
			line.width + padX * 2,
			line.ascent + line.descent + padY * 2,
		);
		builder.addRRect(Skia.RRectXY(rect, radius, radius));
	}
	return freeWhenCollected(buildPath(builder));
}

function blockBox(layer: TextLayer, width: number, height: number): SkPath {
	const builder = Skia.PathBuilder.Make();
	if (width >= 1 && height >= 1) {
		const padX = TEXT_BOX_PADDING.x * layer.fontSize;
		const padY = TEXT_BOX_PADDING.y * layer.fontSize;
		const radius = textBackgroundRadius(layer) * layer.fontSize;
		const rect = Skia.XYWHRect(
			-width / 2 - padX,
			-height / 2 - padY,
			width + padX * 2,
			height + padY * 2,
		);
		builder.addRRect(Skia.RRectXY(rect, radius, radius));
	}
	return freeWhenCollected(buildPath(builder));
}

function wrapMappedCaretLayout(
	raw: CaretLayout,
	displayMap: DisplayTextMap,
): CaretLayout {
	let mappedLinesCache: TextLine[] | null = null;
	const mapLine = (line: TextLine): TextLine => ({
		...line,
		start: displayToSourceIndex(displayMap, line.start),
		end: displayToSourceIndex(displayMap, line.end),
		endTrimmed: displayToSourceIndex(displayMap, line.endTrimmed),
	});
	const lines = (): readonly TextLine[] => {
		if (!mappedLinesCache) {
			mappedLinesCache = raw.lines().map(mapLine);
		}
		return mappedLinesCache;
	};
	const hitTest = (point: Point): HitTestResult => {
		const hit = raw.hitTest(point);
		return {
			index: displayToSourceIndex(displayMap, hit.index),
			affinity: hit.affinity,
		};
	};
	return {
		width: raw.width,
		height: raw.height,
		caretRect: (index, affinity) =>
			raw.caretRect(sourceToDisplayIndex(displayMap, index), affinity),
		selectionRects: (selection) => {
			const start = Math.min(selection.start, selection.end);
			const end = Math.max(selection.start, selection.end);
			return raw.selectionRects({
				start: sourceToDisplayIndex(displayMap, start),
				end: sourceToDisplayIndex(displayMap, end),
			});
		},
		indexAt: (point) => hitTest(point).index,
		hitTest,
		lines,
		lineAt: (index, affinity) => {
			const line = raw.lineAt(
				sourceToDisplayIndex(displayMap, index),
				affinity,
			);
			return line ? mapLine(line) : null;
		},
		visualLineRange: (index, affinity) => {
			const range = raw.visualLineRange(
				sourceToDisplayIndex(displayMap, index),
				affinity,
			);
			return {
				start: displayToSourceIndex(displayMap, range.start),
				end: displayToSourceIndex(displayMap, range.end),
			};
		},
		paragraphLineRange: (index) => {
			const range = raw.paragraphLineRange(
				sourceToDisplayIndex(displayMap, index),
			);
			return {
				start: displayToSourceIndex(displayMap, range.start),
				end: displayToSourceIndex(displayMap, range.end),
			};
		},
		moveVertical: (index, delta, preferredX, affinity) => {
			const moved = raw.moveVertical(
				sourceToDisplayIndex(displayMap, index),
				delta,
				preferredX,
				affinity,
			);
			return {
				index: displayToSourceIndex(displayMap, moved.index),
				affinity: moved.affinity,
				x: moved.x,
			};
		},
		paint: (canvas, x, y) => raw.paint(canvas, x, y),
		dispose: () => raw.dispose(),
	};
}

// For the layer being edited, at the width its own text took, so its lines fall
// where the drawn text's do.
export const textCaretLayout = oncePerLayer((layer): CaretLayout => {
	const width = layoutTextLayer(layer).width;
	const textCase = textCaseOf(layer);
	if (textCase === "none") {
		return createCaretLayout(layer.text, width, (text) =>
			buildParagraph(layer, text),
		);
	}
	const displayMap = mapDisplayText(layer.text, textCase);
	const raw = createCaretLayout(displayMap.text, width, (text) =>
		buildParagraph(layer, text),
	);
	return wrapMappedCaretLayout(raw, displayMap);
});

// From the paragraph's top left, where Skia measures, to the layer's space.
function toLayerRect(layer: TextLayer, rect: Rect): Rect {
	const { width, height } = layoutTextLayer(layer);
	return {
		x: rect.x - width / 2,
		y: rect.y - height / 2,
		width: rect.width,
		height: rect.height,
	};
}

/**
 * Where a caret before index `index` of the layer's text stands, in the
 * layer's space: a zero-width rect as tall as the line's text.
 */
export function textCaretRect(
	layer: TextLayer,
	index: number,
	affinity?: CaretAffinity,
): Rect {
	return toLayerRect(layer, textCaretLayout(layer).caretRect(index, affinity));
}

/** The boxes a selection of the layer's text covers, in the layer's space. */
export function textSelectionRects(
	layer: TextLayer,
	selection: TextSelection,
): Rect[] {
	return textCaretLayout(layer)
		.selectionRects(selection)
		.map((rect) => toLayerRect(layer, rect));
}

/** The index and soft-wrap affinity nearest a point in the layer's space. */
export function textHitTest(layer: TextLayer, point: Point): HitTestResult {
	const { width, height } = layoutTextLayer(layer);
	return textCaretLayout(layer).hitTest({
		x: point.x + width / 2,
		y: point.y + height / 2,
	});
}

/** The index of the layer's text nearest a point in the layer's space. */
export function textIndexAt(layer: TextLayer, point: Point): number {
	return textHitTest(layer, point).index;
}

/** The visual line range containing `index` in the layer's wrapped text. */
export function textVisualLineRange(
	layer: TextLayer,
	index: number,
	affinity?: CaretAffinity,
): TextSelection {
	return textCaretLayout(layer).visualLineRange(index, affinity);
}

function outlinePaints(layer: TextLayer, color: string): [SkPaint, SkPaint] {
	const stroke = Skia.Paint();
	stroke.setAntiAlias(true);
	stroke.setStyle(PaintStyle.Stroke);
	stroke.setStrokeWidth(layer.fontSize * textOutlineWidth(layer));
	stroke.setStrokeJoin(StrokeJoin.Round);
	stroke.setColor(Skia.Color(color));
	// Without one, `pushStyle` makes its own on web and never frees it.
	const background = Skia.Paint();
	background.setColor(Skia.Color("transparent"));
	return [stroke, background];
}

function buildParagraph(
	layer: TextLayer,
	displayText = formatDisplayText(layer.text, textCaseOf(layer)),
	outlineColor: string | null = null,
): SkParagraph {
	const paints =
		outlineColor === null ? [] : outlinePaints(layer, outlineColor);
	const builder = Skia.ParagraphBuilder.Make(
		{ textAlign: skTextAlign[layer.align] },
		getFontProvider(),
	);
	const { families, emojiFamily } = fallbackFonts(displayFontText(layer));
	const baseFamily = textFontFamily(layer.font, layer.fontWeight);
	const lineHeight = textLineHeight(layer);
	const letterSpacing = textLetterSpacing(layer);
	const baseStyle: SkTextStyle = {
		color: Skia.Color(layer.color),
		// Each static face is registered under its own family name;
		// asking Skia for bold would only get a synthesized, smeared copy.
		fontFamilies: [baseFamily, ...families],
		fontSize: layer.fontSize,
		...(lineHeight !== undefined ? { heightMultiplier: lineHeight } : {}),
		...(letterSpacing !== 0
			? { letterSpacing: letterSpacing * layer.fontSize }
			: {}),
	};
	// An empty layer still needs a line's height to stay selectable.
	const content = displayText || " ";
	if (emojiFamily) {
		const emojiStyle: SkTextStyle = {
			...baseStyle,
			fontFamilies: [emojiFamily, baseFamily, ...families],
		};
		for (const run of splitEmojiRuns(content)) {
			builder.pushStyle(run.emoji ? emojiStyle : baseStyle, ...paints);
			builder.addText(run.text);
			builder.pop();
		}
	} else {
		builder.pushStyle(baseStyle, ...paints);
		builder.addText(content);
	}
	const paragraph = builder.build();
	// Skia 3.9's native ParagraphBuilder has no `dispose`; only web's does.
	builder.dispose?.();
	for (const paint of paints) paint.dispose();
	return freeWhenCollected(paragraph);
}
