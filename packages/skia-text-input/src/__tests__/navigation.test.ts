/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { LineMetrics, SkParagraph } from "react-native-skia";
import { createCaretLayout } from "../caretLayout.ts";
import { graphemeBoundaries } from "../grapheme.ts";
import { type NavigationState, navigateSelection } from "../navigation.ts";

const CHAR = 10;
const LINE = 20;

function makeWrappedLayout(text: string, cols: number) {
	const paragraph = (measured: string): SkParagraph => {
		const bounds = graphemeBoundaries(measured);
		let lines: { start: number; end: number; isHardBreak: boolean }[] = [];
		const compute = () => {
			lines = [];
			let start = 0;
			let count = 0;
			for (let i = 0; i < bounds.length - 1; i++) {
				const s = bounds[i];
				const e = bounds[i + 1];
				const ch = measured.slice(s, e);
				if (ch === "\n") {
					lines.push({ start, end: s, isHardBreak: true });
					start = e;
					count = 0;
					continue;
				}
				if (count >= cols) {
					lines.push({ start, end: s, isHardBreak: false });
					start = s;
					count = 0;
				}
				count++;
			}
			lines.push({ start, end: measured.length, isHardBreak: true });
		};
		return {
			layout: () => compute(),
			getHeight: () => lines.length * LINE,
			getLineMetrics: (): LineMetrics[] =>
				lines.map((l, row) => ({
					startIndex: l.start,
					endIndex: l.end,
					endExcludingWhitespaces: l.end,
					endIncludingNewline: l.end + (l.isHardBreak ? 1 : 0),
					isHardBreak: l.isHardBreak,
					ascent: 16,
					descent: 4,
					height: LINE,
					width: (l.end - l.start) * CHAR,
					left: 0,
					baseline: row * LINE + 16,
					lineNumber: row,
				})),
			getRectsForRange: (from: number, to: number) => {
				const out: { x: number; y: number; width: number; height: number }[] =
					[];
				for (let row = 0; row < lines.length; row++) {
					const l = lines[row];
					const s = Math.max(from, l.start);
					const e = Math.min(to, l.end);
					if (s < e) {
						out.push({
							x: (s - l.start) * CHAR,
							y: row * LINE,
							width: (e - s) * CHAR,
							height: LINE,
						});
					}
				}
				return out;
			},
			getGlyphPositionAtCoordinate: (x: number, y: number) => {
				const row = Math.max(
					0,
					Math.min(Math.floor(y / LINE), lines.length - 1),
				);
				const l = lines[row];
				const col = Math.max(
					0,
					Math.min(Math.round(x / CHAR), l.end - l.start),
				);
				return l.start + col;
			},
		} as unknown as SkParagraph;
	};
	return createCaretLayout(text, cols * CHAR, paragraph);
}

describe("navigateSelection", () => {
	test("moves Up and Down by visual wrapped lines with sticky preferred X", () => {
		// Soft-wrapped into 3 visual lines of 5 chars: "hello" | "world" | "12345"
		const text = "helloworld12345";
		const layout = makeWrappedLayout(text, 5);
		let state: NavigationState = {
			selection: { start: 3, end: 3 },
			preferredX: null,
		};

		const down1 = navigateSelection(text, state, { key: "ArrowDown" }, layout);
		assert.equal(down1.handled, true);
		assert.equal(down1.selection.start, 8);
		assert.equal(down1.preferredX, 30);

		state = { selection: down1.selection, preferredX: down1.preferredX };
		const down2 = navigateSelection(text, state, { key: "ArrowDown" }, layout);
		assert.equal(down2.selection.start, 13);
		assert.equal(down2.preferredX, 30);

		state = { selection: down2.selection, preferredX: down2.preferredX };
		const up1 = navigateSelection(text, state, { key: "ArrowUp" }, layout);
		assert.equal(up1.selection.start, 8);
		assert.equal(up1.preferredX, 30);
	});

	test("preserves anchor vs focus during Shift+Arrow extension and reversal", () => {
		const text = "hello world";
		const layout = makeWrappedLayout(text, 20);
		let state: NavigationState = {
			selection: { start: 5, end: 5 },
			preferredX: null,
		};

		// Extend backward from anchor 5 to 4, then 3
		let res = navigateSelection(
			text,
			state,
			{ key: "ArrowLeft", shiftKey: true },
			layout,
		);
		assert.deepEqual(res.selection, {
			start: 4,
			end: 5,
			direction: "backward",
		});

		state = { selection: res.selection, preferredX: res.preferredX };
		res = navigateSelection(
			text,
			state,
			{ key: "ArrowLeft", shiftKey: true },
			layout,
		);
		assert.deepEqual(res.selection, {
			start: 3,
			end: 5,
			direction: "backward",
		});

		// Shift+Right shrinks from the focus (3 -> 4), keeping anchor at 5
		state = { selection: res.selection, preferredX: res.preferredX };
		res = navigateSelection(
			text,
			state,
			{ key: "ArrowRight", shiftKey: true },
			layout,
		);
		assert.deepEqual(res.selection, {
			start: 4,
			end: 5,
			direction: "backward",
		});
	});

	test("supports Option/Ctrl word jumps, Cmd line edges, Home/End, and Select All", () => {
		const text = "hello world\nfoo";
		const layout = makeWrappedLayout(text, 6); // "hello " | "world" | "foo"

		// macOS Option+Right jumps word
		const word = navigateSelection(
			text,
			{ selection: { start: 0, end: 0 }, preferredX: null },
			{ key: "ArrowRight", altKey: true },
			layout,
			"mac",
		);
		assert.equal(word.selection.start, 5);

		// Windows/Linux Ctrl+Right jumps word
		const winWord = navigateSelection(
			text,
			{ selection: { start: 0, end: 0 }, preferredX: null },
			{ key: "ArrowRight", ctrlKey: true },
			layout,
			"other",
		);
		assert.equal(winWord.selection.start, 5);

		// macOS Cmd+Right goes to end of visual line 0 with upstream affinity (soft break)
		const lineEnd = navigateSelection(
			text,
			{ selection: { start: 2, end: 2 }, preferredX: null },
			{ key: "ArrowRight", metaKey: true },
			layout,
			"mac",
		);
		assert.deepEqual(lineEnd.selection, {
			start: 6,
			end: 6,
			direction: "none",
			affinity: "upstream",
		});

		// Windows/Linux End goes to visual line end; Ctrl+End goes to doc end
		const winEnd = navigateSelection(
			text,
			{ selection: { start: 2, end: 2 }, preferredX: null },
			{ key: "End" },
			layout,
			"other",
		);
		assert.equal(winEnd.selection.start, 6);

		const winDocEnd = navigateSelection(
			text,
			{ selection: { start: 2, end: 2 }, preferredX: null },
			{ key: "End", ctrlKey: true },
			layout,
			"other",
		);
		assert.equal(winDocEnd.selection.start, text.length);

		// Select All
		const all = navigateSelection(
			text,
			{ selection: { start: 2, end: 2 }, preferredX: null },
			{ key: "a", metaKey: true },
			layout,
			"mac",
		);
		assert.deepEqual(all.selection, {
			start: 0,
			end: text.length,
			direction: "forward",
		});
	});

	test("steps over multi-unit emoji as one grapheme", () => {
		const text = "a👨‍👩‍👧‍👦b";
		const layout = makeWrappedLayout(text, 20);
		const right = navigateSelection(
			text,
			{ selection: { start: 1, end: 1 }, preferredX: null },
			{ key: "ArrowRight" },
			layout,
		);
		assert.equal(right.selection.start, 12);
	});

	test("preserves upstream affinity across Shift+Cmd+Right / Shift+End then Shift+ArrowDown/Up", () => {
		// Soft-wrapped into 3 visual lines of 6 chars: "hello " (0..6) | "world " (6..12) | "foobar" (12..18)
		const text = "hello world foobar";
		const layout = makeWrappedLayout(text, 6);

		// macOS Shift+Cmd+Right selects line 0 with upstream affinity at focus=6
		const macEnd = navigateSelection(
			text,
			{ selection: { start: 0, end: 0 }, preferredX: null },
			{ key: "ArrowRight", metaKey: true, shiftKey: true },
			layout,
			"mac",
		);
		assert.deepEqual(macEnd.selection, {
			start: 0,
			end: 6,
			direction: "forward",
			affinity: "upstream",
		});

		// Subsequent Shift+ArrowDown moves from line 0 to line 1 (12), NOT skipping line 1 to line 2 (18)
		const macDown = navigateSelection(
			text,
			{ selection: macEnd.selection, preferredX: macEnd.preferredX },
			{ key: "ArrowDown", shiftKey: true },
			layout,
			"mac",
		);
		assert.deepEqual(macDown.selection, {
			start: 0,
			end: 12,
			direction: "forward",
			affinity: "upstream",
		});

		// Windows/Linux Shift+End followed by Shift+ArrowDown and Shift+ArrowUp
		const winEnd = navigateSelection(
			text,
			{ selection: { start: 0, end: 0 }, preferredX: null },
			{ key: "End", shiftKey: true },
			layout,
			"other",
		);
		assert.equal(winEnd.selection.affinity, "upstream");
		const winDown = navigateSelection(
			text,
			{ selection: winEnd.selection, preferredX: winEnd.preferredX },
			{ key: "ArrowDown", shiftKey: true },
			layout,
			"other",
		);
		assert.equal(winDown.selection.end, 12);
		const winUp = navigateSelection(
			text,
			{ selection: winDown.selection, preferredX: winDown.preferredX },
			{ key: "ArrowUp", shiftKey: true },
			layout,
			"other",
		);
		assert.equal(winUp.selection.end, 6);
		assert.equal(winUp.selection.affinity, "upstream");
	});

	test("collapsing a range selection vertically ignores stale preferredX", () => {
		// 5 chars per line: "abcde" (0..5) | "fghij" (5..10) | "klmno" (10..15)
		const text = "abcdefghijklmno";
		const layout = makeWrappedLayout(text, 5);

		// Selection [6, 9] ("ghi" on line 1), stale preferredX = 0 from an earlier vertical move.
		// Collapsing ArrowDown starts from current.end (9, x=40) -> lands at 14 (x=40), not 10 (x=0).
		const down = navigateSelection(
			text,
			{
				selection: { start: 6, end: 9, direction: "forward" },
				preferredX: 0,
			},
			{ key: "ArrowDown" },
			layout,
		);
		assert.equal(down.selection.start, 14);
		assert.equal(down.selection.end, 14);
		assert.equal(down.preferredX, 40);

		// Collapsing ArrowUp starts from current.start (6, x=10) -> lands at 1 (x=10), not 4 (x=40).
		const up = navigateSelection(
			text,
			{
				selection: { start: 6, end: 9, direction: "forward" },
				preferredX: 40,
			},
			{ key: "ArrowUp" },
			layout,
		);
		assert.equal(up.selection.start, 1);
		assert.equal(up.selection.end, 1);
		assert.equal(up.preferredX, 10);
	});

	test("moves Home/End to visual line edges and Cmd+Home/End/Up/Down to document edges on macOS", () => {
		const text = "hello world\nfoo";
		const layout = makeWrappedLayout(text, 6); // "hello " (0..6) | "world" (6..11) | "foo" (12..15)

		const macHome = navigateSelection(
			text,
			{ selection: { start: 8, end: 8 }, preferredX: null },
			{ key: "Home" },
			layout,
			"mac",
		);
		assert.equal(macHome.selection.start, 6);

		const macEnd = navigateSelection(
			text,
			{ selection: { start: 2, end: 2 }, preferredX: null },
			{ key: "End" },
			layout,
			"mac",
		);
		assert.deepEqual(macEnd.selection, {
			start: 6,
			end: 6,
			direction: "none",
			affinity: "upstream",
		});

		const macDocStart = navigateSelection(
			text,
			{ selection: { start: 8, end: 8 }, preferredX: null },
			{ key: "Home", metaKey: true },
			layout,
			"mac",
		);
		assert.equal(macDocStart.selection.start, 0);

		const macDocEnd = navigateSelection(
			text,
			{ selection: { start: 2, end: 2 }, preferredX: null },
			{ key: "End", metaKey: true },
			layout,
			"mac",
		);
		assert.equal(macDocEnd.selection.start, text.length);

		const macCmdUp = navigateSelection(
			text,
			{ selection: { start: 8, end: 8 }, preferredX: null },
			{ key: "ArrowUp", metaKey: true },
			layout,
			"mac",
		);
		assert.equal(macCmdUp.selection.start, 0);

		const macCmdDown = navigateSelection(
			text,
			{ selection: { start: 2, end: 2 }, preferredX: null },
			{ key: "ArrowDown", metaKey: true },
			layout,
			"mac",
		);
		assert.equal(macCmdDown.selection.start, text.length);
	});
});
