import {
	type CaretAffinity,
	type CaretLayout,
	createCaretLayout,
	type HitTestResult,
	type TextSelection,
} from "@tuck/skia-text-input/core";
import {
	PaintStyle,
	Skia,
	type SkPaint,
	type SkParagraph,
	type SkPath,
	type SkPicture,
	TextAlign as SkTextAlign,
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
import {
	TEXT_BOX_PADDING,
	TEXT_BOX_RADIUS,
	TEXT_OUTLINE_WIDTH,
	type TextAlign,
	type TextLayer,
	textFontFamily,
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
		const complete = fallbackFonts(layer).loading === null;
		cache.set(layer, { layout, complete, version });
		return layout;
	};
}

export const layoutTextLayer = oncePerLayer((layer): TextLayerLayout => {
	const fill = buildParagraph(layer);
	const outline =
		layer.outlineColor === null
			? null
			: buildParagraph(layer, layer.text, layer.outlineColor);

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
			: lineBoxes(layer, lineMetrics, width, height);

	const text = recordText(outline ? [outline, fill] : [fill], layer, {
		width,
		height,
	});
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
): SkPicture {
	const recorder = Skia.PictureRecorder();
	// Glyphs and their outline can reach past the lines' box.
	const reach = layer.fontSize * 2;
	const canvas = recorder.beginRecording(
		Skia.XYWHRect(
			-width / 2 - reach,
			-height / 2 - reach,
			width + reach * 2,
			height + reach * 2,
		),
	);
	for (const paragraph of paragraphs) {
		paragraph.paint(canvas, -width / 2, -height / 2);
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
	const radius = TEXT_BOX_RADIUS * layer.fontSize;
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

// For the layer being edited, at the width its own text took, so its lines fall
// where the drawn text's do.
export const textCaretLayout = oncePerLayer(
	(layer): CaretLayout =>
		createCaretLayout(layer.text, layoutTextLayer(layer).width, (text) =>
			buildParagraph(layer, text),
		),
);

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
	stroke.setStrokeWidth(layer.fontSize * TEXT_OUTLINE_WIDTH[layer.font]);
	stroke.setStrokeJoin(StrokeJoin.Round);
	stroke.setColor(Skia.Color(color));
	// Without one, `pushStyle` makes its own on web and never frees it.
	const background = Skia.Paint();
	background.setColor(Skia.Color("transparent"));
	return [stroke, background];
}

function buildParagraph(
	layer: TextLayer,
	text = layer.text,
	outlineColor: string | null = null,
): SkParagraph {
	const paints =
		outlineColor === null ? [] : outlinePaints(layer, outlineColor);
	const builder = Skia.ParagraphBuilder.Make(
		{ textAlign: skTextAlign[layer.align] },
		getFontProvider(),
	);
	const { families, emojiFamily } = fallbackFonts(layer);
	const baseFamily = textFontFamily(layer.font, layer.fontWeight);
	const baseStyle = {
		color: Skia.Color(layer.color),
		// Each static face is registered under its own family name;
		// asking Skia for bold would only get a synthesized, smeared copy.
		fontFamilies: [baseFamily, ...families],
		fontSize: layer.fontSize,
	};
	// An empty layer still needs a line's height to stay selectable.
	const content = text || " ";
	if (emojiFamily) {
		const emojiStyle = {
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
