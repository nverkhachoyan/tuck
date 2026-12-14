/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { LineMetrics, SkParagraph } from "react-native-skia";
import { createCaretLayout } from "../caretLayout.ts";
import { EMPTY_LINE_FILLER } from "../caretText.ts";
import { graphemeBoundaries } from "../grapheme.ts";

const CHAR = 10;
const LINE = 20;

type FakeLine = {
	start: number;
	end: number;
	endTrimmed: number;
	endIncludingNewline: number;
	isHardBreak: boolean;
	clusters: { start: number; end: number; x: number; width: number }[];
	left: number;
	width: number;
};

/**
 * Monospaced SkParagraph test double supporting:
 * - soft wrapping at `maxChars` columns (word or character break),
 * - grapheme clusters (returns `[]` if `getRectsForRange` splits a cluster, matching real Skia),
 * - zero-width `\u200B` filler with Left/Center/Right alignment,
 * - `getLineMetrics()` and `dispose()` call counting.
 */
function makeFakeParagraph(
	text: string,
	options: {
		align?: "left" | "center" | "right";
		rtl?: boolean;
		utf8LineMetrics?: boolean;
		onDispose?: () => void;
	} = {},
): SkParagraph {
	const align = options.align ?? "left";
	const rtl = options.rtl ?? false;
	const utf8LineMetrics = options.utf8LineMetrics ?? false;
	const toMetricOffset = (utf16Index: number) =>
		utf8LineMetrics
			? Buffer.byteLength(text.slice(0, utf16Index), "utf8")
			: utf16Index;
	const bounds = graphemeBoundaries(text);
	let layoutWidth = 1000;
	let lines: FakeLine[] = [];

	const computeLines = () => {
		const maxCols = Math.max(1, Math.floor(layoutWidth / CHAR));
		lines = [];
		let lineStart = 0;
		let lineClusters: { start: number; end: number; width: number }[] = [];
		let lineWidth = 0;

		const flush = (end: number, isHardBreak: boolean, newlineLen: number) => {
			let endTrimmed = end;
			while (
				endTrimmed > lineStart &&
				(text[endTrimmed - 1] === " " ||
					text[endTrimmed - 1] === EMPTY_LINE_FILLER)
			) {
				endTrimmed--;
			}
			const visibleWidth = lineClusters.reduce((acc, c) => acc + c.width, 0);
			const left =
				align === "center"
					? (layoutWidth - visibleWidth) / 2
					: align === "right"
						? layoutWidth - visibleWidth
						: 0;
			let x = left;
			const positioned = rtl
				? [...lineClusters].reverse().map((c) => {
						const item = { ...c, x };
						x += c.width;
						return item;
					})
				: lineClusters.map((c) => {
						const item = { ...c, x };
						x += c.width;
						return item;
					});
			lines.push({
				start: lineStart,
				end,
				endTrimmed,
				endIncludingNewline: end + newlineLen,
				isHardBreak,
				clusters: positioned,
				left,
				width: visibleWidth,
			});
			lineStart = end + newlineLen;
			lineClusters = [];
			lineWidth = 0;
		};

		for (let i = 0; i < bounds.length - 1; i++) {
			const s = bounds[i];
			const e = bounds[i + 1];
			const cluster = text.slice(s, e);
			if (cluster === "\n" || cluster === "\r\n" || cluster === "\r") {
				flush(s, true, cluster.length);
				continue;
			}
			const w = cluster === EMPTY_LINE_FILLER ? 0 : CHAR;
			if (lineClusters.length > 0 && lineWidth + w > maxCols * CHAR) {
				flush(s, false, 0);
			}
			lineClusters.push({ start: s, end: e, width: w });
			lineWidth += w;
		}
		flush(text.length, true, 0);
	};

	const isClusterBoundary = (idx: number) => bounds.includes(idx);

	const paragraph = {
		layout: (w: number) => {
			layoutWidth = w;
			computeLines();
		},
		getHeight: () => Math.max(1, lines.length) * LINE,
		getLineMetrics: (): LineMetrics[] =>
			lines.map((l, row) => ({
				startIndex: toMetricOffset(l.start),
				endIndex: toMetricOffset(l.end),
				endExcludingWhitespaces: toMetricOffset(l.endTrimmed),
				endIncludingNewline: toMetricOffset(l.endIncludingNewline),
				isHardBreak: l.isHardBreak,
				ascent: LINE * 0.8,
				descent: LINE * 0.2,
				height: LINE,
				width: l.width,
				left: l.left,
				baseline: row * LINE + LINE * 0.8,
				lineNumber: row,
			})),
		getRectsForRange: (from: number, to: number) => {
			// Match real Skia: splitting inside a grapheme cluster returns no rects.
			if (!isClusterBoundary(from) || !isClusterBoundary(to) || from >= to) {
				return [];
			}
			const rects: { x: number; y: number; width: number; height: number }[] =
				[];
			for (let row = 0; row < lines.length; row++) {
				const l = lines[row];
				const covered = l.clusters.filter(
					(c) => c.start >= from && c.end <= to,
				);
				if (covered.length === 0) continue;
				const minX = Math.min(...covered.map((c) => c.x));
				const maxX = Math.max(...covered.map((c) => c.x + c.width));
				rects.push({
					x: minX,
					y: row * LINE,
					width: maxX - minX,
					height: LINE,
				});
			}
			return rects;
		},
		getGlyphPositionAtCoordinate: (x: number, y: number) => {
			const row = Math.max(0, Math.min(Math.floor(y / LINE), lines.length - 1));
			const l = lines[row];
			if (l.clusters.length === 0) return l.start;
			const nonFiller = l.clusters.filter(
				(c) => text.slice(c.start, c.end) !== EMPTY_LINE_FILLER,
			);
			if (nonFiller.length === 0) return l.start;
			for (const c of nonFiller) {
				if (x < c.x + c.width / 2) return c.start;
			}
			return l.end;
		},
		dispose: () => {
			options.onDispose?.();
		},
	};
	return paragraph as unknown as SkParagraph;
}

describe("createCaretLayout", () => {
	test("puts the caret before a character, and after a line's last", () => {
		const layout = createCaretLayout("ab\ncd", 100, (t) =>
			makeFakeParagraph(t),
		);
		assert.deepEqual(layout.caretRect(1), {
			x: 10,
			y: 0,
			width: 0,
			height: LINE,
		});
		assert.deepEqual(layout.caretRect(2), {
			x: 20,
			y: 0,
			width: 0,
			height: LINE,
		});
		assert.deepEqual(layout.caretRect(5), {
			x: 20,
			y: LINE,
			width: 0,
			height: LINE,
		});
	});

	test("aligns empty text and empty lines accurately for Left, Center, and Right", () => {
		for (const [align, expectedX] of [
			["left", 0],
			["center", 50],
			["right", 100],
		] as const) {
			const empty = createCaretLayout("", 100, (t) =>
				makeFakeParagraph(t, { align }),
			);
			assert.deepEqual(empty.caretRect(0), {
				x: expectedX,
				y: 0,
				width: 0,
				height: LINE,
			});

			const mid = createCaretLayout("a\n\nb", 100, (t) =>
				makeFakeParagraph(t, { align }),
			);
			assert.deepEqual(mid.caretRect(2), {
				x: expectedX,
				y: LINE,
				width: 0,
				height: LINE,
			});
		}
	});

	test("handles surrogate pairs, combining marks, and ZWJ emoji without jumping to (0,0)", () => {
		const text = "a👨‍👩‍👧‍👦e\u0301b";
		const layout = createCaretLayout(text, 200, (t) => makeFakeParagraph(t));
		// Before ZWJ emoji (index 1) -> after 'a'
		assert.equal(layout.caretRect(1).x, 10);
		// Mid-ZWJ offset snaps to cluster boundary cleanly
		assert.equal(layout.caretRect(2).x, 10);
		// After ZWJ emoji (index 12), before combining 'é'
		assert.equal(layout.caretRect(12).x, 20);
		// After combining 'é' (index 14), before 'b'
		assert.equal(layout.caretRect(14).x, 30);
		// End of text (index 15)
		assert.equal(layout.caretRect(15).x, 40);
	});

	test("resolves soft-wrap line boundary affinity on hitTest and caretRect", () => {
		// Width 50 -> 5 chars per line: "hello" (0..5) wraps to "world" (5..10)
		const layout = createCaretLayout("helloworld", 50, (t) =>
			makeFakeParagraph(t),
		);
		assert.equal(layout.lines().length, 2);
		assert.deepEqual(layout.hitTest({ x: 80, y: 5 }), {
			index: 5,
			affinity: "upstream",
		});
		assert.deepEqual(layout.hitTest({ x: 0, y: LINE + 5 }), {
			index: 5,
			affinity: "downstream",
		});
		// Upstream stays at right end of line 0; downstream stands at start of line 1
		assert.deepEqual(layout.caretRect(5, "upstream"), {
			x: 50,
			y: 0,
			width: 0,
			height: LINE,
		});
		assert.deepEqual(layout.caretRect(5, "downstream"), {
			x: 0,
			y: LINE,
			width: 0,
			height: LINE,
		});
	});

	test("moves vertically across visual wrapped lines with sticky X-column", () => {
		// 4 chars per line: "abcd" | "ef" | "ghij"
		const layout = createCaretLayout("abcd\nef\nghij", 40, (t) =>
			makeFakeParagraph(t),
		);
		// Start at 'd' (index 3, x=30) on line 0
		const down1 = layout.moveVertical(3, 1);
		assert.equal(down1.x, 30);
		assert.equal(down1.index, 7); // clamped to end of short line "ef"
		// Keep preferredX = 30 moving down to line 2 ("ghij") -> lands back at col 3!
		const down2 = layout.moveVertical(down1.index, 1, down1.x, down1.affinity);
		assert.equal(down2.x, 30);
		assert.equal(down2.index, 11); // 'j' at col 3
		// Moving past last line goes to text end; past first goes to 0
		assert.equal(layout.moveVertical(11, 1, 30).index, 12);
		assert.equal(layout.moveVertical(3, -1, 30).index, 0);
	});

	test("covers a selection across lines including a visible width on empty lines", () => {
		const layout = createCaretLayout("ab\n\ncd", 100, (t) =>
			makeFakeParagraph(t),
		);
		const rects = layout.selectionRects({ start: 1, end: 6 });
		assert.equal(rects.length, 3);
		assert.deepEqual(rects[0], { x: 10, y: 0, width: 10, height: LINE });
		assert.equal(rects[1].y, LINE);
		assert.ok(rects[1].width >= 4);
		assert.deepEqual(rects[2], { x: 0, y: LINE * 2, width: 20, height: LINE });
	});

	test("places caret on the leading (right) edge for RTL text", () => {
		const layout = createCaretLayout(
			"שלום",
			100,
			(t) => makeFakeParagraph(t, { align: "right", rtl: true }),
			{ textDirection: "rtl" },
		);
		// In RTL right-aligned width 100, 4 chars occupy x=60..100; index 0 is on the right edge (100), end is 60
		assert.equal(layout.caretRect(0).x, 100);
		assert.equal(layout.caretRect(4).x, 60);
	});

	test("disposes its underlying SkParagraph idempotently", () => {
		let disposed = 0;
		const layout = createCaretLayout("hello", 100, (t) =>
			makeFakeParagraph(t, {
				onDispose: () => {
					disposed++;
				},
			}),
		);
		layout.dispose();
		layout.dispose();
		assert.equal(disposed, 1);
	});

	test("converts native UTF-8 byte offsets from getLineMetrics() to UTF-16", () => {
		const emptyLine = createCaretLayout("a\n\nb", 100, (t) =>
			makeFakeParagraph(t, { utf8LineMetrics: true }),
		);
		assert.deepEqual(
			emptyLine.lines().map((l) => ({ start: l.start, end: l.end })),
			[
				{ start: 0, end: 1 },
				{ start: 2, end: 2 },
				{ start: 3, end: 4 },
			],
		);
		assert.equal(emptyLine.lineAt(2)?.lineNumber, 1);
		assert.deepEqual(emptyLine.visualLineRange(3), { start: 3, end: 4 });
		assert.equal(emptyLine.selectionRects({ start: 0, end: 4 }).length, 3);

		const accented = createCaretLayout("café\nnext", 100, (t) =>
			makeFakeParagraph(t, { utf8LineMetrics: true }),
		);
		assert.deepEqual(
			accented.lines().map((l) => ({ start: l.start, end: l.end })),
			[
				{ start: 0, end: 4 },
				{ start: 5, end: 9 },
			],
		);
		assert.equal(accented.lineAt(5)?.lineNumber, 1);
		assert.equal(accented.moveVertical(2, 1).index, 7);

		const emoji = createCaretLayout("a👨‍👩‍👧‍👦b\nnext", 200, (t) =>
			makeFakeParagraph(t, { utf8LineMetrics: true }),
		);
		assert.deepEqual(
			emoji.lines().map((l) => ({ start: l.start, end: l.end })),
			[
				{ start: 0, end: 13 },
				{ start: 14, end: 18 },
			],
		);
		assert.deepEqual(emoji.visualLineRange(14), { start: 14, end: 18 });
	});

	test("positions carets right before CRLF and bare CR line breaks", () => {
		const crlf = createCaretLayout("ab\r\ncd", 100, (t) =>
			makeFakeParagraph(t),
		);
		assert.deepEqual(crlf.caretRect(2), {
			x: 20,
			y: 0,
			width: 0,
			height: LINE,
		});
		assert.deepEqual(crlf.caretRect(4), {
			x: 0,
			y: LINE,
			width: 0,
			height: LINE,
		});

		const emptyCrlf = createCaretLayout("a\r\n\r\nb", 100, (t) =>
			makeFakeParagraph(t),
		);
		assert.deepEqual(emptyCrlf.caretRect(1), {
			x: 10,
			y: 0,
			width: 0,
			height: LINE,
		});
		assert.deepEqual(emptyCrlf.caretRect(3), {
			x: 0,
			y: LINE,
			width: 0,
			height: LINE,
		});
		assert.deepEqual(emptyCrlf.caretRect(5), {
			x: 0,
			y: LINE * 2,
			width: 0,
			height: LINE,
		});
	});

	test("keeps empty-line selection pill centered or within right bounds", () => {
		const centered = createCaretLayout("a\n\nb", 100, (t) =>
			makeFakeParagraph(t, { align: "center" }),
		);
		const centerRect = centered.selectionRects({ start: 0, end: 4 })[1];
		assert.equal(centerRect.x + centerRect.width / 2, 50);

		const right = createCaretLayout("a\n\nb", 100, (t) =>
			makeFakeParagraph(t, { align: "right" }),
		);
		const rightRect = right.selectionRects({ start: 0, end: 4 })[1];
		assert.equal(rightRect.x + rightRect.width, 100);
		assert.ok(rightRect.x >= 0);
	});

	test("positions carets across Thai, Lao, and Indic conjunct clusters", () => {
		const thai = createCaretLayout("น้ำ", 200, (t) => makeFakeParagraph(t));
		assert.equal(thai.caretRect(0).x, 0);
		assert.equal(thai.caretRect(3).x, CHAR);

		const thaiWord = createCaretLayout("ทำงาน", 200, (t) =>
			makeFakeParagraph(t),
		);
		assert.equal(thaiWord.caretRect(0).x, 0);
		assert.equal(thaiWord.caretRect(2).x, CHAR);
		assert.equal(thaiWord.caretRect(5).x, CHAR * 4);

		const lao = createCaretLayout("ກຳ", 200, (t) => makeFakeParagraph(t));
		assert.equal(lao.caretRect(0).x, 0);
		assert.equal(lao.caretRect(2).x, CHAR);

		const hindi = createCaretLayout("aक्षb", 200, (t) => makeFakeParagraph(t));
		assert.equal(hindi.caretRect(1).x, CHAR);
		assert.equal(hindi.caretRect(4).x, CHAR * 2);
		assert.equal(hindi.caretRect(5).x, CHAR * 3);
	});

	test("widens range when Skia refuses to split a cluster the JS segmenter split", () => {
		// Simulate Skia fusing "xy" into one indivisible cluster [1, 3) in "axyz"
		// even though graphemeBoundaries treats "x" and "y" as separate clusters.
		const skiaFusedParagraph = (): SkParagraph =>
			({
				layout: () => {},
				getHeight: () => LINE,
				getLineMetrics: (): LineMetrics[] => [
					{
						startIndex: 0,
						endIndex: 4,
						endExcludingWhitespaces: 4,
						endIncludingNewline: 4,
						isHardBreak: true,
						ascent: LINE * 0.8,
						descent: LINE * 0.2,
						height: LINE,
						width: CHAR * 3,
						left: 0,
						baseline: LINE * 0.8,
						lineNumber: 0,
					},
				],
				getRectsForRange: (from: number, to: number) => {
					const fusedBounds = [0, 1, 3, 4];
					if (
						!fusedBounds.includes(from) ||
						!fusedBounds.includes(to) ||
						from >= to
					) {
						return [];
					}
					const boxes = [
						{ start: 0, end: 1, x: 0, width: CHAR },
						{ start: 1, end: 3, x: CHAR, width: CHAR },
						{ start: 3, end: 4, x: CHAR * 2, width: CHAR },
					].filter((b) => b.start >= from && b.end <= to);
					if (boxes.length === 0) return [];
					const minX = boxes[0].x;
					const maxX =
						boxes[boxes.length - 1].x + boxes[boxes.length - 1].width;
					return [{ x: minX, y: 0, width: maxX - minX, height: LINE }];
				},
				getGlyphPositionAtCoordinate: () => 0,
			}) as unknown as SkParagraph;

		const layout = createCaretLayout("axyz", 100, skiaFusedParagraph);
		// Index 1 starts the fused cluster [1, 3): widens [1, 2) -> [1, 3) instead of falling back to x=0
		assert.equal(layout.caretRect(1).x, CHAR);
		// Index 2 is inside the fused cluster: widens to [1, 3) instead of jumping to x=0
		assert.ok(layout.caretRect(2).x >= CHAR);

		// Also verify end-of-line fused cluster ("axy" with fused [1, 3))
		const skiaFusedEnd = (): SkParagraph =>
			({
				layout: () => {},
				getHeight: () => LINE,
				getLineMetrics: (): LineMetrics[] => [
					{
						startIndex: 0,
						endIndex: 3,
						endExcludingWhitespaces: 3,
						endIncludingNewline: 3,
						isHardBreak: true,
						ascent: LINE * 0.8,
						descent: LINE * 0.2,
						height: LINE,
						width: CHAR * 2,
						left: 0,
						baseline: LINE * 0.8,
						lineNumber: 0,
					},
				],
				getRectsForRange: (from: number, to: number) => {
					const fusedBounds = [0, 1, 3];
					if (
						!fusedBounds.includes(from) ||
						!fusedBounds.includes(to) ||
						from >= to
					) {
						return [];
					}
					if (from === 1 && to === 3) {
						return [{ x: CHAR, y: 0, width: CHAR, height: LINE }];
					}
					if (from === 0 && to === 1) {
						return [{ x: 0, y: 0, width: CHAR, height: LINE }];
					}
					return [{ x: 0, y: 0, width: CHAR * 2, height: LINE }];
				},
				getGlyphPositionAtCoordinate: () => 0,
			}) as unknown as SkParagraph;

		const endLayout = createCaretLayout("axy", 100, skiaFusedEnd);
		// Index 3 (line end): widens [2, 3) -> [1, 3) and places caret at x = 20, not x = 0
		assert.equal(endLayout.caretRect(3).x, CHAR * 2);
	});
});
