/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
	clampSelection,
	nextWordBoundary,
	paragraphLineRange,
	prevWordBoundary,
	selectionAnchor,
	selectionFocus,
	selectionFromAnchorFocus,
	selectionsEqual,
	wordRange,
} from "../selection.ts";

describe("wordRange", () => {
	const text = "hello big   world!";

	test("selects the word a caret is before, inside, or after", () => {
		assert.deepEqual(wordRange(text, 0), { start: 0, end: 5 });
		assert.deepEqual(wordRange(text, 2), { start: 0, end: 5 });
		assert.deepEqual(wordRange(text, 5), { start: 0, end: 5 });
		assert.deepEqual(wordRange(text, 6), { start: 6, end: 9 });
	});

	test("selects a run of spaces between words or trailing a line", () => {
		assert.deepEqual(wordRange(text, 10), { start: 9, end: 12 });
		assert.deepEqual(wordRange("a   ", 4), { start: 1, end: 4 });
		assert.deepEqual(wordRange("a   \nb", 4), { start: 1, end: 4 });
	});

	test("selects punctuation on its own", () => {
		assert.deepEqual(wordRange(text, 18), { start: 17, end: 18 });
		assert.deepEqual(wordRange("a!!", 1), { start: 0, end: 1 });
		assert.deepEqual(wordRange("!!", 0), { start: 0, end: 1 });
	});

	test("keeps apostrophes and combining marks in words", () => {
		assert.deepEqual(wordRange("don't go", 1), { start: 0, end: 5 });
		assert.deepEqual(wordRange("cafe\u0301!", 2), { start: 0, end: 5 });
	});

	test("selects whole emoji, ZWJ sequences, and flags as single clusters", () => {
		assert.deepEqual(wordRange("a 😀", 2), { start: 2, end: 4 });
		assert.deepEqual(wordRange("a 👨‍👩‍👧‍👦 b", 2), { start: 2, end: 13 });
		assert.deepEqual(wordRange("🇺🇸🇯🇵", 0), { start: 0, end: 4 });
	});

	test("selects nothing on an empty line", () => {
		assert.deepEqual(wordRange("a\n\nb", 2), { start: 2, end: 2 });
		assert.deepEqual(wordRange("", 0), { start: 0, end: 0 });
	});
});

describe("word boundaries and line ranges", () => {
	test("jumps by words left and right", () => {
		const text = "hello,   world\nnext";
		assert.equal(nextWordBoundary(text, 0), 5);
		assert.equal(nextWordBoundary(text, 5), 6);
		assert.equal(nextWordBoundary(text, 6), 14);
		assert.equal(nextWordBoundary(text, 14), 15);
		assert.equal(nextWordBoundary(text, 15), 19);

		assert.equal(prevWordBoundary(text, 19), 15);
		assert.equal(prevWordBoundary(text, 15), 14);
		assert.equal(prevWordBoundary(text, 14), 9);
		assert.equal(prevWordBoundary(text, 9), 5);
		assert.equal(prevWordBoundary(text, 5), 0);
	});

	test("returns hard-line ranges", () => {
		assert.deepEqual(paragraphLineRange("abc\ndef\nghi", 5), {
			start: 4,
			end: 7,
		});
		assert.deepEqual(paragraphLineRange("a\n\nb", 2), { start: 2, end: 2 });
	});
});

describe("selection helpers", () => {
	test("tracks anchor and focus from direction", () => {
		const forward = selectionFromAnchorFocus(2, 6);
		assert.deepEqual(forward, { start: 2, end: 6, direction: "forward" });
		assert.equal(selectionAnchor(forward), 2);
		assert.equal(selectionFocus(forward), 6);

		const backward = selectionFromAnchorFocus(6, 2);
		assert.deepEqual(backward, { start: 2, end: 6, direction: "backward" });
		assert.equal(selectionAnchor(backward), 6);
		assert.equal(selectionFocus(backward), 2);

		const upstream = selectionFromAnchorFocus(0, 6, "upstream");
		assert.deepEqual(upstream, {
			start: 0,
			end: 6,
			direction: "forward",
			affinity: "upstream",
		});
	});

	test("clampSelection orders, clamps, snaps to grapheme boundaries, and preserves affinity", () => {
		assert.deepEqual(clampSelection({ start: 8, end: 2 }, 5), {
			start: 2,
			end: 5,
		});
		assert.deepEqual(clampSelection({ start: -1, end: 3 }, 5), {
			start: 0,
			end: 3,
		});
		// Mid-emoji offset snaps cleanly when text is passed
		assert.deepEqual(clampSelection({ start: 2, end: 10 }, "a👨‍👩‍👧‍👦b"), {
			start: 1,
			end: 12,
		});
		assert.deepEqual(
			clampSelection(
				{ start: 0, end: 6, direction: "forward", affinity: "upstream" },
				"hello world",
			),
			{ start: 0, end: 6, direction: "forward", affinity: "upstream" },
		);
	});

	test("selectionsEqual compares range, direction, and affinity", () => {
		assert.equal(
			selectionsEqual(
				{ start: 2, end: 2 },
				{ start: 2, end: 2, direction: "none", affinity: "downstream" },
			),
			true,
		);
		assert.equal(
			selectionsEqual(
				{ start: 2, end: 2, affinity: "upstream" },
				{ start: 2, end: 2, affinity: "downstream" },
			),
			false,
		);
		assert.equal(
			selectionsEqual(
				{ start: 1, end: 4, direction: "forward" },
				{ start: 1, end: 4, direction: "backward" },
			),
			false,
		);
	});
});
