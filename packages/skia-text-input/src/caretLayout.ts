import type { LineMetrics, SkCanvas, SkParagraph } from "react-native-skia";
import {
	registerCanvasKitFallback,
	unregisterCanvasKitFallback,
} from "./canvasKitFinalizer.ts";
import { caretText, EMPTY_LINE_FILLER } from "./caretText.ts";
import {
	graphemeAt,
	graphemeBoundaries,
	isSimpleGraphemes,
	prevGrapheme,
	snapToGrapheme,
	strongDirection,
} from "./grapheme.ts";
import {
	type CaretAffinity,
	clampSelection,
	type TextSelection,
	paragraphLineRange as textParagraphLineRange,
} from "./selection.ts";

export type TextPoint = { x: number; y: number };
export type TextRect = { x: number; y: number; width: number; height: number };
export type TextDirection = "ltr" | "rtl";

export type CaretLayoutOptions = {
	textDirection?: TextDirection;
};

export type TextLine = {
	lineNumber: number;
	start: number;
	end: number;
	endTrimmed: number;
	isHardBreak: boolean;
	left: number;
	width: number;
	top: number;
	height: number;
	baseline: number;
};

export type HitTestResult = {
	index: number;
	affinity: CaretAffinity;
};

export type VerticalMoveResult = {
	index: number;
	affinity: CaretAffinity;
	x: number;
};

// Coordinates are in the paragraph's space, from its top left.
export type CaretLayout = {
	readonly width: number;
	readonly height: number;
	caretRect: (index: number, affinity?: CaretAffinity) => TextRect;
	selectionRects: (selection: TextSelection) => TextRect[];
	indexAt: (point: TextPoint) => number;
	hitTest: (point: TextPoint) => HitTestResult;
	lines: () => readonly TextLine[];
	lineAt: (index: number, affinity?: CaretAffinity) => TextLine | null;
	visualLineRange: (index: number, affinity?: CaretAffinity) => TextSelection;
	paragraphLineRange: (index: number) => TextSelection;
	moveVertical: (
		index: number,
		delta: -1 | 1,
		preferredX?: number,
		affinity?: CaretAffinity,
	) => VerticalMoveResult;
	paint: (canvas: SkCanvas, x?: number, y?: number) => void;
	dispose: () => void;
};

// Native SkParagraph::getLineMetrics returns UTF-8 byte offsets while CanvasKit
// returns UTF-16 code units; non-ASCII code points always have utf8Bytes > utf16Units.
function utf8ByteLength(str: string): number {
	let bytes = 0;
	for (let i = 0; i < str.length; i++) {
		const code = str.charCodeAt(i);
		if (code <= 0x7f) {
			bytes += 1;
		} else if (code <= 0x7ff) {
			bytes += 2;
		} else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
			const next = str.charCodeAt(i + 1);
			if (next >= 0xdc00 && next <= 0xdfff) {
				bytes += 4;
				i++;
			} else {
				bytes += 3;
			}
		} else {
			bytes += 3;
		}
	}
	return bytes;
}

function buildUtf8ToUtf16(str: string, byteLen: number): number[] {
	const table = new Array<number>(byteLen + 1);
	let byteOffset = 0;
	for (let i = 0; i < str.length; i++) {
		const code = str.charCodeAt(i);
		let bytes: number;
		let units = 1;
		if (code <= 0x7f) {
			bytes = 1;
		} else if (code <= 0x7ff) {
			bytes = 2;
		} else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
			const next = str.charCodeAt(i + 1);
			if (next >= 0xdc00 && next <= 0xdfff) {
				bytes = 4;
				units = 2;
			} else {
				bytes = 3;
			}
		} else {
			bytes = 3;
		}
		for (let b = 0; b < bytes; b++) {
			table[byteOffset + b] = i;
		}
		byteOffset += bytes;
		if (units === 2) i++;
	}
	table[byteOffset] = str.length;
	return table;
}

// Minimum visible width for a highlighted empty line, proportional to line height.
const EMPTY_LINE_SELECTION_FACTOR = 0.25;
const MIN_EMPTY_LINE_SELECTION_WIDTH = 4;
// Upper bound when widening a range whose cluster boundary disagrees with Skia.
const MAX_CLUSTER_WIDEN = 32;

/**
 * Lays out `text` at `width` using a paragraph from `buildParagraph` (called
 * with a zero-width-space filler copy of `text` so empty lines stay measurable),
 * exposing caret geometry, selection rects, hit-testing with soft-wrap affinity,
 * visual line metrics, vertical navigation, and deterministic disposal.
 */
export function createCaretLayout(
	text: string,
	width: number,
	buildParagraph: (text: string) => SkParagraph,
	options: CaretLayoutOptions = {},
): CaretLayout {
	const baseDirection: TextDirection = options.textDirection ?? "ltr";
	const { caretText: measured, toCaret, fromCaret } = caretText(text);
	const simpleText = isSimpleGraphemes(text);
	const simpleMeasured = isSimpleGraphemes(measured);
	let textBoundsCache: number[] | null = null;
	let measuredBoundsCache: number[] | null = null;
	const getTextBounds = () => {
		if (simpleText) return undefined;
		if (!textBoundsCache) textBoundsCache = graphemeBoundaries(text);
		return textBoundsCache;
	};
	const getMeasuredBounds = () => {
		if (simpleMeasured) return undefined;
		if (!measuredBoundsCache) {
			measuredBoundsCache = graphemeBoundaries(measured);
		}
		return measuredBoundsCache;
	};

	const paragraph = buildParagraph(measured);
	paragraph.layout(width);

	const finalizerToken = {};
	const registeredFinalizer = registerCanvasKitFallback(
		paragraph,
		finalizerToken,
	);
	let disposed = false;

	const paragraphHeight = paragraph.getHeight();
	const mapFromMeasured = (j: number) =>
		fromCaret[Math.max(0, Math.min(j, measured.length))];

	let visualLinesCache: TextLine[] | null = null;
	const getVisualLines = (): TextLine[] => {
		if (visualLinesCache) return visualLinesCache;
		const rawMetrics: readonly LineMetrics[] =
			typeof paragraph.getLineMetrics === "function"
				? paragraph.getLineMetrics()
				: [];
		let mapMetricIndex = mapFromMeasured;
		if (rawMetrics.length > 0) {
			const utf8Len = utf8ByteLength(measured);
			const last = rawMetrics[rawMetrics.length - 1];
			if (
				utf8Len > measured.length &&
				(last.endIncludingNewline === utf8Len ||
					last.endIndex === utf8Len ||
					last.endIncludingNewline > measured.length ||
					last.endIndex > measured.length)
			) {
				const utf8ToUtf16 = buildUtf8ToUtf16(measured, utf8Len);
				mapMetricIndex = (byteIndex: number) =>
					mapFromMeasured(
						utf8ToUtf16[Math.max(0, Math.min(byteIndex, utf8Len))],
					);
			}
		}
		visualLinesCache = rawMetrics.map((metric, idx) => {
			const start = mapMetricIndex(metric.startIndex);
			const end = mapMetricIndex(metric.endIndex);
			const endTrimmed = mapMetricIndex(metric.endExcludingWhitespaces);
			const top = metric.baseline - metric.ascent;
			return {
				lineNumber: idx,
				start,
				end,
				endTrimmed,
				isHardBreak: metric.isHardBreak,
				left: metric.left,
				width: metric.width,
				top,
				height: metric.height,
				baseline: metric.baseline,
			};
		});
		return visualLinesCache;
	};

	const toMeasured = (index: number) => {
		const snapped = snapToGrapheme(text, index, "nearest", getTextBounds());
		return toCaret[Math.max(0, Math.min(snapped, text.length))];
	};

	const isFillerAt = (j: number) =>
		j < measured.length &&
		measured[j] === EMPTY_LINE_FILLER &&
		fromCaret[j] === fromCaret[j + 1];

	const lineAt = (
		index: number,
		affinity: CaretAffinity = "downstream",
	): TextLine | null => {
		const visualLines = getVisualLines();
		if (visualLines.length === 0) return null;
		const snapped = snapToGrapheme(text, index, "nearest", getTextBounds());
		for (let i = 0; i < visualLines.length; i++) {
			const line = visualLines[i];
			const next = visualLines[i + 1];
			if (snapped < line.start) return line;
			if (snapped < line.end) return line;
			if (snapped === line.end) {
				// Soft-wrap boundary shared with the start of the next line.
				if (!line.isHardBreak && next && next.start === snapped) {
					return affinity === "upstream" ? line : next;
				}
				return line;
			}
		}
		return visualLines[visualLines.length - 1];
	};

	const lineAtY = (y: number): TextLine | null => {
		const visualLines = getVisualLines();
		if (visualLines.length === 0) return null;
		if (y <= visualLines[0].top + visualLines[0].height) return visualLines[0];
		for (let i = 0; i < visualLines.length; i++) {
			const line = visualLines[i];
			const next = visualLines[i + 1];
			const bottom = next ? (line.top + line.height + next.top) / 2 : Infinity;
			if (y < bottom) return line;
		}
		return visualLines[visualLines.length - 1];
	};

	const clusterDirection = (start: number, end: number): TextDirection =>
		strongDirection(measured.slice(start, end)) ?? baseDirection;

	const isLineBreakAt = (pos: number) =>
		measured[pos] === "\n" || measured[pos] === "\r";

	// Widens `[start, end)` within the line when Skia's grapheme clustering
	// disagrees with the JS segmenter and returns no rects for the initial range.
	const rectAtClusterStart = (j: number): TextRect | null => {
		const cluster = graphemeAt(measured, j, getMeasuredBounds());
		const initial = paragraph.getRectsForRange(cluster.start, cluster.end);
		if (initial[0]) {
			const rect = initial[0];
			const dir = clusterDirection(cluster.start, cluster.end);
			return {
				x: dir === "rtl" ? rect.x + rect.width : rect.x,
				y: rect.y,
				width: 0,
				height: rect.height,
			};
		}

		const maxEnd = Math.min(measured.length, cluster.start + MAX_CLUSTER_WIDEN);
		let end = cluster.end;
		while (end < maxEnd && !isLineBreakAt(end)) {
			end++;
			const rects = paragraph.getRectsForRange(cluster.start, end);
			if (rects[0]) {
				const rect = rects[0];
				const dir = clusterDirection(cluster.start, end);
				return {
					x: dir === "rtl" ? rect.x + rect.width : rect.x,
					y: rect.y,
					width: 0,
					height: rect.height,
				};
			}
		}

		const minStart = Math.max(0, cluster.start - MAX_CLUSTER_WIDEN);
		for (let start = cluster.start - 1; start >= minStart; start--) {
			if (isLineBreakAt(start)) break;
			for (let e = cluster.end; e <= maxEnd; e++) {
				if (e > cluster.end && isLineBreakAt(e - 1)) break;
				const rects = paragraph.getRectsForRange(start, e);
				if (rects[0]) {
					const rect = rects[0];
					const dir = clusterDirection(start, e);
					const atEnd = j - start > e - j;
					const leadingX = dir === "rtl" ? rect.x + rect.width : rect.x;
					const trailingX = dir === "rtl" ? rect.x : rect.x + rect.width;
					return {
						x: atEnd ? trailingX : leadingX,
						y: rect.y,
						width: 0,
						height: rect.height,
					};
				}
			}
		}
		return null;
	};

	const rectAtClusterEnd = (j: number): TextRect | null => {
		const prevStart = prevGrapheme(measured, j, getMeasuredBounds());
		const initial = paragraph.getRectsForRange(prevStart, j);
		if (initial.length > 0) {
			const rect = initial[initial.length - 1];
			const dir = clusterDirection(prevStart, j);
			return {
				x: dir === "rtl" ? rect.x : rect.x + rect.width,
				y: rect.y,
				width: 0,
				height: rect.height,
			};
		}

		const minStart = Math.max(0, j - MAX_CLUSTER_WIDEN);
		let start = prevStart;
		while (start > minStart && !isLineBreakAt(start - 1)) {
			start--;
			const rects = paragraph.getRectsForRange(start, j);
			if (rects.length > 0) {
				const rect = rects[rects.length - 1];
				const dir = clusterDirection(start, j);
				return {
					x: dir === "rtl" ? rect.x : rect.x + rect.width,
					y: rect.y,
					width: 0,
					height: rect.height,
				};
			}
		}
		return null;
	};

	const caretRect = (
		index: number,
		affinity: CaretAffinity = "downstream",
	): TextRect => {
		const snapped = snapToGrapheme(text, index, "nearest", getTextBounds());
		const j = toCaret[Math.max(0, Math.min(snapped, text.length))];

		// Empty text or an empty line: filler sits at the exact alignment anchor.
		if (isFillerAt(j)) {
			const rects = paragraph.getRectsForRange(j, j + 1);
			const rect = rects[0];
			if (rect) {
				return { x: rect.x, y: rect.y, width: 0, height: rect.height };
			}
			const line = lineAt(snapped, affinity);
			if (line) {
				return {
					x: baseDirection === "rtl" ? line.left + line.width : line.left,
					y: line.top,
					width: 0,
					height: line.height,
				};
			}
			return { x: 0, y: 0, width: 0, height: paragraphHeight };
		}

		// Soft-wrap boundary with upstream affinity: stand at the end of the previous visual line.
		if (affinity === "upstream") {
			const visualLines = getVisualLines();
			if (visualLines.length > 1) {
				const line = lineAt(snapped, "upstream");
				const next = line ? visualLines[line.lineNumber + 1] : undefined;
				if (
					line &&
					!line.isHardBreak &&
					next &&
					next.start === snapped &&
					line.end === snapped &&
					j > 0
				) {
					const widened = rectAtClusterEnd(j);
					if (widened) return widened;
					return {
						x: baseDirection === "rtl" ? line.left : line.left + line.width,
						y: line.top,
						width: 0,
						height: line.height,
					};
				}
			}
		}

		// Before the grapheme cluster at `j`, or at a line's end after the cluster before `j`.
		const before =
			j < measured.length && measured[j] !== "\n" && measured[j] !== "\r";
		if (before) {
			const found = rectAtClusterStart(j);
			if (found) return found;
		} else if (j > 0) {
			const found = rectAtClusterEnd(j);
			if (found) return found;
		}

		const fallbackLine = lineAt(snapped, affinity);
		if (fallbackLine) {
			return {
				x:
					baseDirection === "rtl"
						? fallbackLine.left + fallbackLine.width
						: fallbackLine.left,
				y: fallbackLine.top,
				width: 0,
				height: fallbackLine.height,
			};
		}
		return { x: 0, y: 0, width: 0, height: paragraphHeight };
	};

	const emptyLineSelectionRect = (
		x: number,
		y: number,
		h: number,
	): TextRect => {
		const emptyW = Math.max(
			MIN_EMPTY_LINE_SELECTION_WIDTH,
			Math.round(h * EMPTY_LINE_SELECTION_FACTOR),
		);
		let rectX = x;
		if (width <= emptyW) {
			rectX = 0;
		} else if (x >= width - 1) {
			rectX = width - emptyW;
		} else if (x > 1) {
			rectX = Math.max(0, Math.min(width - emptyW, x - emptyW / 2));
		}
		return { x: rectX, y, width: emptyW, height: h };
	};

	const selectionRects = (selection: TextSelection): TextRect[] => {
		const { start, end } = clampSelection(selection, text);
		if (start === end) return [];
		const from = toMeasured(start);
		const to = toMeasured(end);
		const rawRects = paragraph.getRectsForRange(from, to);
		const result: TextRect[] = rawRects.map(({ x, y, width: w, height: h }) => {
			if (w > 0) return { x, y, width: w, height: h };
			return emptyLineSelectionRect(x, y, h);
		});

		// Ensure selected empty lines remain visible even if a backend skips zero-width rects.
		const visualLines = getVisualLines();
		if (visualLines.length > 0) {
			for (const line of visualLines) {
				if (
					line.start === line.end &&
					line.start >= start &&
					line.start < end
				) {
					const hasLine = result.some(
						(r) => Math.abs(r.y - line.top) < Math.max(2, line.height * 0.4),
					);
					if (!hasLine) {
						result.push(
							emptyLineSelectionRect(line.left, line.top, line.height),
						);
					}
				}
			}
			result.sort((a, b) => a.y - b.y || a.x - b.x);
		}
		return result;
	};

	const hitTest = ({ x, y }: TextPoint): HitTestResult => {
		const visualLines = getVisualLines();
		const j = paragraph.getGlyphPositionAtCoordinate(x, y);
		const rawIndex = mapFromMeasured(j);
		const index = snapToGrapheme(text, rawIndex, "nearest", getTextBounds());
		const hitLine = lineAtY(y);
		if (hitLine && !hitLine.isHardBreak && index === hitLine.end) {
			const next = visualLines[hitLine.lineNumber + 1];
			if (next && next.start === index) {
				return { index, affinity: "upstream" };
			}
		}
		return { index, affinity: "downstream" };
	};

	const visualLineRange = (
		index: number,
		affinity: CaretAffinity = "downstream",
	): TextSelection => {
		const line = lineAt(index, affinity);
		if (!line) return textParagraphLineRange(text, index);
		return { start: line.start, end: line.end };
	};

	const moveVertical = (
		index: number,
		delta: -1 | 1,
		preferredX?: number,
		affinity: CaretAffinity = "downstream",
	): VerticalMoveResult => {
		const visualLines = getVisualLines();
		const snapped = snapToGrapheme(text, index, "nearest", getTextBounds());
		const currentX = preferredX ?? caretRect(snapped, affinity).x;
		if (visualLines.length === 0) {
			return {
				index: delta < 0 ? 0 : text.length,
				affinity: "downstream",
				x: currentX,
			};
		}
		const currentLine = lineAt(snapped, affinity);
		const currentRow = currentLine?.lineNumber ?? 0;
		const targetRow = currentRow + delta;
		if (targetRow < 0) {
			return { index: 0, affinity: "downstream", x: currentX };
		}
		if (targetRow >= visualLines.length) {
			return { index: text.length, affinity: "downstream", x: currentX };
		}
		const targetLine = visualLines[targetRow];
		const targetY = targetLine.top + targetLine.height / 2;
		const hit = hitTest({ x: currentX, y: targetY });
		// Clamp the hit to `targetLine` so extreme X coordinates never drift onto an adjacent line.
		if (hit.index < targetLine.start) {
			return { index: targetLine.start, affinity: "downstream", x: currentX };
		}
		if (hit.index > targetLine.end) {
			const next = visualLines[targetRow + 1];
			const atSoftBreak =
				!targetLine.isHardBreak && next && next.start === targetLine.end;
			return {
				index: targetLine.end,
				affinity: atSoftBreak ? "upstream" : "downstream",
				x: currentX,
			};
		}
		return { index: hit.index, affinity: hit.affinity, x: currentX };
	};

	return {
		width,
		height: paragraphHeight,
		caretRect,
		selectionRects,
		indexAt: (point) => hitTest(point).index,
		hitTest,
		lines: () => getVisualLines(),
		lineAt,
		visualLineRange,
		paragraphLineRange: (index) => textParagraphLineRange(text, index),
		moveVertical,
		paint: (canvas, x = 0, y = 0) => {
			if (!disposed) paragraph.paint(canvas, x, y);
		},
		dispose: () => {
			if (disposed) return;
			disposed = true;
			if (registeredFinalizer) {
				unregisterCanvasKitFallback(finalizerToken);
			}
			paragraph.dispose?.();
		},
	};
}
