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
	type SkParagraph,
	type SkPicture,
	TextAlign as SkTextAlign,
	type SkTypeface,
} from "react-native-skia";
import type { Point, Rect } from "../document/geometry";
import type { LineFrame } from "../layers/shape/elbowRoute";
import {
	isLine,
	isLineShape,
	type ShapeKind,
	type ShapeLayer,
	type ShapeParams,
	shapeHasLabel,
	shapeLabelAlign,
	shapeLabelColor,
	shapeLabelFont,
	shapeLabelFontSize,
} from "../layers/shape/shape";
import {
	lineLabelPillPadding,
	shapeLabelBox,
	shapeLabelBoxFor,
} from "../layers/shape/shapeGeometry";
import {
	type TextAlign,
	type TextFont,
	textFontFamily,
} from "../layers/text/text";
import { splitEmojiRuns } from "./emojiRuns";
import { fallbackFonts, fallbackFontsVersion } from "./fallbackFonts";
import { getFontProvider } from "./fonts";
import { wrapWorkletLines } from "./liveText";
import { freeWhenCollected } from "./skiaMemory";

type ShapeLabelBounds = {
	minX: number;
	minY: number;
	maxX: number;
	maxY: number;
};

export type ShapeLabelLayout = {
	picture: SkPicture;
	// Top-left of the laid-out paragraph in layer-local coordinates.
	originX: number;
	originY: number;
	width: number;
	height: number;
	// Visual bounds covering text (and backdrop pill on lines/arrows).
	bounds: ShapeLabelBounds;
};

const skTextAlign: Record<TextAlign, SkTextAlign> = {
	left: SkTextAlign.Left,
	center: SkTextAlign.Center,
	right: SkTextAlign.Right,
};

function oncePerShape<T>(layOut: (layer: ShapeLayer) => T) {
	const cache = new WeakMap<
		ShapeLayer,
		{ layout: T; complete: boolean; version: number }
	>();
	return (layer: ShapeLayer): T => {
		const version = fallbackFontsVersion();
		const cached = cache.get(layer);
		if (cached && (cached.complete || cached.version === version)) {
			return cached.layout;
		}
		const layout = layOut(layer);
		const text = layer.label ?? "";
		const complete =
			text.length === 0 ||
			fallbackFonts({ text, font: shapeLabelFont(layer) }).loading === null;
		cache.set(layer, { layout, complete, version });
		return layout;
	};
}

function buildLabelParagraph(
	text: string,
	font: TextFont,
	fontSize: number,
	color: string,
	align: TextAlign,
): SkParagraph {
	const builder = Skia.ParagraphBuilder.Make(
		{ textAlign: skTextAlign[align] },
		getFontProvider(),
	);
	const { families, emojiFamily } = fallbackFonts({ text, font });
	const baseFamily = textFontFamily(font);
	const baseStyle = {
		color: Skia.Color(color),
		fontFamilies: [baseFamily, ...families],
		fontSize,
	};
	const content = text || " ";
	if (emojiFamily) {
		const emojiStyle = {
			...baseStyle,
			fontFamilies: [emojiFamily, baseFamily, ...families],
		};
		for (const run of splitEmojiRuns(content)) {
			builder.pushStyle(run.emoji ? emojiStyle : baseStyle);
			builder.addText(run.text);
			builder.pop();
		}
	} else {
		builder.pushStyle(baseStyle);
		builder.addText(content);
	}
	const paragraph = builder.build();
	builder.dispose?.();
	return freeWhenCollected(paragraph);
}

function layoutShapeLabelFor(
	layer: ShapeLayer,
	text: string,
): ShapeLabelLayout {
	const box = shapeLabelBox(layer);
	const font = shapeLabelFont(layer);
	const fontSize = shapeLabelFontSize(layer);
	const color = shapeLabelColor(layer);
	const align = shapeLabelAlign(layer);
	const line = isLine(layer);

	const paragraph = buildLabelParagraph(text, font, fontSize, color, align);
	const maxW = Math.max(1, box.width);
	paragraph.layout(maxW);

	let width = maxW;
	if (line) {
		width = Math.min(Math.max(1, Math.ceil(paragraph.getLongestLine())), maxW);
		paragraph.layout(width);
	}
	const height = Math.max(fontSize, paragraph.getHeight());
	const cx = box.x + box.width / 2;
	const cy = box.y + box.height / 2;
	const originX = line ? cx - width / 2 : box.x;
	const originY = cy - height / 2;

	let bounds: ShapeLabelBounds;
	const recorder = Skia.PictureRecorder();
	if (line) {
		const pad = lineLabelPillPadding(fontSize);
		const pillX = originX - pad.x;
		const pillY = originY - pad.y;
		const pillW = width + pad.x * 2;
		const pillH = height + pad.y * 2;
		const radius = Math.min(pillH / 2, pad.radius);
		const reach = Math.max(fontSize, 8);
		bounds = {
			minX: pillX,
			minY: pillY,
			maxX: pillX + pillW,
			maxY: pillY + pillH,
		};
		const canvas = recorder.beginRecording(
			Skia.XYWHRect(
				pillX - reach,
				pillY - reach,
				pillW + reach * 2,
				pillH + reach * 2,
			),
		);
		const pillPaint = Skia.Paint();
		pillPaint.setAntiAlias(true);
		pillPaint.setStyle(PaintStyle.Fill);
		pillPaint.setColor(Skia.Color(layer.color));
		canvas.drawRRect(
			Skia.RRectXY(Skia.XYWHRect(pillX, pillY, pillW, pillH), radius, radius),
			pillPaint,
		);
		paragraph.paint(canvas, originX, originY);
		pillPaint.dispose();
	} else {
		const reach = fontSize * 1.5;
		bounds = {
			minX: originX - 2,
			minY: originY - 2,
			maxX: originX + width + 2,
			maxY: originY + height + 2,
		};
		const canvas = recorder.beginRecording(
			Skia.XYWHRect(
				originX - reach,
				originY - reach,
				width + reach * 2,
				height + reach * 2,
			),
		);
		paragraph.paint(canvas, originX, originY);
	}
	const picture = freeWhenCollected(recorder.finishRecordingAsPicture());
	recorder.dispose();
	paragraph.dispose();
	return { picture, originX, originY, width, height, bounds };
}

/**
 * Cached Skia label layout for a committed shape layer. Returns `null` with
 * zero Skia allocation when the shape has no label.
 */
export const layoutShapeLabel = oncePerShape(
	(layer): ShapeLabelLayout | null => {
		if (!shapeHasLabel(layer)) return null;
		return layoutShapeLabelFor(layer, layer.label ?? "");
	},
);

const cachedCaretLayout = oncePerShape((layer): CaretLayout => {
	const text = layer.label ?? "";
	const layout = layoutShapeLabelFor(layer, text);
	const font = shapeLabelFont(layer);
	const fontSize = shapeLabelFontSize(layer);
	const color = shapeLabelColor(layer);
	const align = shapeLabelAlign(layer);
	return createCaretLayout(text, layout.width, (measured) =>
		buildLabelParagraph(measured, font, fontSize, color, align),
	);
});

const cachedDraftLayout = oncePerShape((layer): ShapeLabelLayout => {
	return layoutShapeLabelFor(layer, layer.label ?? "");
});

/** CaretLayout for a shape draft (keyed by immutable draft `ShapeLayer`). */
export function shapeLabelCaretLayout(layer: ShapeLayer): CaretLayout {
	return cachedCaretLayout(layer);
}

/** Draft layout (even when `layer.label` is empty, for caret/placeholder). */
export function shapeDraftLabelLayout(layer: ShapeLayer): ShapeLabelLayout {
	return cachedDraftLayout(layer);
}

function toLayerRect(layer: ShapeLayer, rect: Rect): Rect {
	const { originX, originY } = cachedDraftLayout(layer);
	return {
		x: rect.x + originX,
		y: rect.y + originY,
		width: rect.width,
		height: rect.height,
	};
}

export function shapeLabelCaretRect(
	layer: ShapeLayer,
	index: number,
	affinity?: CaretAffinity,
): Rect {
	return toLayerRect(
		layer,
		cachedCaretLayout(layer).caretRect(index, affinity),
	);
}

export function shapeLabelSelectionRects(
	layer: ShapeLayer,
	selection: TextSelection,
): Rect[] {
	return cachedCaretLayout(layer)
		.selectionRects(selection)
		.map((rect) => toLayerRect(layer, rect));
}

export function shapeLabelHitTest(
	layer: ShapeLayer,
	point: Point,
): HitTestResult {
	const { originX, originY } = cachedDraftLayout(layer);
	return cachedCaretLayout(layer).hitTest({
		x: point.x - originX,
		y: point.y - originY,
	});
}

export function shapeLabelIndexAt(layer: ShapeLayer, point: Point): number {
	return shapeLabelHitTest(layer, point).index;
}

export function shapeLabelVisualLineRange(
	layer: ShapeLayer,
	index: number,
	affinity?: CaretAffinity,
): TextSelection {
	return cachedCaretLayout(layer).visualLineRange(index, affinity);
}

/**
 * Worklet-safe, Paragraph-free `SkPicture` renderer for live 60fps shape
 * resizing and arrow bending inside `LiveShape`. Immediately disposes
 * transient `SkFont`, `SkPaint`, and `SkPictureRecorder` handles.
 */
export function shapeLabelLivePicture(
	label: string,
	shape: ShapeKind,
	halfWidth: number,
	halfHeight: number,
	strokeWidth: number,
	params: ShapeParams | null,
	frame: LineFrame,
	fontSize: number,
	color: string,
	align: TextAlign,
	pillColor: string,
	typeface: SkTypeface | null,
): SkPicture | null {
	"worklet";
	if (!label || !typeface) return null;
	const line = isLineShape(shape);
	const box = shapeLabelBoxFor(
		shape,
		halfWidth,
		halfHeight,
		strokeWidth,
		params,
		frame,
	);
	const maxW = Math.max(16, box.width);
	const font = Skia.Font(typeface, fontSize);
	const metrics = font.getMetrics();
	const ascent = Math.abs(metrics.ascent);
	const descent = Math.abs(metrics.descent);
	const lineHeight = Math.max(fontSize * 1.18, ascent + descent);
	const wrapped = wrapWorkletLines(font, label, maxW);

	let longestW = 0;
	for (let i = 0; i < wrapped.length; i++) {
		if (wrapped[i].width > longestW) longestW = wrapped[i].width;
	}
	const blockW = line ? Math.max(1, Math.min(longestW, maxW)) : maxW;
	const blockH = Math.max(lineHeight, wrapped.length * lineHeight);
	const cx = box.x + box.width / 2;
	const cy = box.y + box.height / 2;
	const originX = line ? cx - blockW / 2 : box.x;
	const originY = cy - blockH / 2;

	const paint = Skia.Paint();
	paint.setAntiAlias(true);
	paint.setStyle(PaintStyle.Fill);
	paint.setColor(Skia.Color(color));

	const recorder = Skia.PictureRecorder();
	let pillPaint: ReturnType<typeof Skia.Paint> | null = null;
	if (line) {
		const pad = lineLabelPillPadding(fontSize);
		const pillX = originX - pad.x;
		const pillY = originY - pad.y;
		const pillW = blockW + pad.x * 2;
		const pillH = blockH + pad.y * 2;
		const radius = Math.min(pillH / 2, pad.radius);
		const reach = Math.max(fontSize, 8);
		const canvas = recorder.beginRecording(
			Skia.XYWHRect(
				pillX - reach,
				pillY - reach,
				pillW + reach * 2,
				pillH + reach * 2,
			),
		);
		pillPaint = Skia.Paint();
		pillPaint.setAntiAlias(true);
		pillPaint.setStyle(PaintStyle.Fill);
		pillPaint.setColor(Skia.Color(pillColor));
		canvas.drawRRect(
			Skia.RRectXY(Skia.XYWHRect(pillX, pillY, pillW, pillH), radius, radius),
			pillPaint,
		);
		const firstBaseline =
			originY + (lineHeight - (ascent + descent)) / 2 + ascent;
		for (let i = 0; i < wrapped.length; i++) {
			const item = wrapped[i];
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
				firstBaseline + i * lineHeight,
				paint,
				font,
			);
		}
	} else {
		const reach = fontSize * 1.5;
		const canvas = recorder.beginRecording(
			Skia.XYWHRect(
				originX - reach,
				originY - reach,
				blockW + reach * 2,
				blockH + reach * 2,
			),
		);
		const firstBaseline =
			originY + (lineHeight - (ascent + descent)) / 2 + ascent;
		for (let i = 0; i < wrapped.length; i++) {
			const item = wrapped[i];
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
				firstBaseline + i * lineHeight,
				paint,
				font,
			);
		}
	}

	const picture = recorder.finishRecordingAsPicture();
	font.dispose();
	paint.dispose();
	pillPaint?.dispose();
	recorder.dispose();
	return picture;
}
