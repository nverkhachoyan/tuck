/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { addStroke } from "../../strokes.ts";
import { createDrawingLayer, type Stroke } from "../drawing.ts";
import {
	continuesMark,
	MARK_GAP,
	MARK_PAUSE_MS,
	MARK_QUICK_MS,
	MARK_QUICK_PX,
	sameStyle,
} from "../marks.ts";

const pen = (
	points: number[],
	extra: Partial<Stroke & { type: "pen" }> = {},
): Stroke & { type: "pen" } => ({
	type: "pen",
	color: "#1C1C1E",
	width: 5,
	points,
	...extra,
});

// An arrow's shaft along y 0, from x 0 to 100, ended at t 0.
const shaft = () => createDrawingLayer(pen([0, 0, 100, 0]));
const lastOf = (id: string, endedAt = 0) => ({ markId: id, endedAt });

describe("continuesMark", () => {
	test("an arrow's head 300 ms after its shaft, from its end, is one mark", () => {
		const mark = shaft();
		const head = pen([100, 0, 85, -10]);
		assert.equal(continuesMark(mark, lastOf(mark.id), head, 300, 1), true);
	});

	test("a circle 1.5 s later, elsewhere, is a new mark", () => {
		const mark = shaft();
		const circle = pen([400, 300, 420, 320]);
		assert.equal(continuesMark(mark, lastOf(mark.id), circle, 1500, 1), false);
	});

	test("touching the mark after a long pause starts a new one", () => {
		const mark = shaft();
		const touching = pen([50, 0, 50, 40]);
		const pause = MARK_PAUSE_MS + 500;
		assert.equal(
			continuesMark(mark, lastOf(mark.id), touching, pause, 1),
			false,
		);
	});

	test("reaches further right after a stroke than a little later", () => {
		const mark = shaft();
		const joins = (distance: number, pause: number, scale = 1) =>
			continuesMark(
				mark,
				lastOf(mark.id),
				// The ink reaches 2.5 from the line.
				pen([50, 2.5 + distance, 60, 200]),
				pause,
				scale,
			);
		assert.equal(joins(MARK_QUICK_PX - 1, MARK_QUICK_MS), true);
		assert.equal(joins(MARK_QUICK_PX + 1, MARK_QUICK_MS), false);
		assert.equal(joins(MARK_QUICK_PX - 1, MARK_QUICK_MS + 1), false);
		assert.equal(joins(MARK_GAP * 5 - 1, MARK_PAUSE_MS), true);
		assert.equal(joins(MARK_GAP * 5 + 1, MARK_PAUSE_MS), false);
		// Zoomed in, the same distance on screen is less of the canvas.
		assert.equal(joins(MARK_QUICK_PX - 1, MARK_QUICK_MS, 2), false);
		assert.equal(joins(MARK_QUICK_PX / 2 - 1, MARK_QUICK_MS, 2), true);
	});

	// Drawn with a finger on an iPhone 17 Pro Max, at 0.33 points a pixel.
	for (const [name, pause, distance, width, expected] of [
		["the next letter of a word", 254, 185, 10.8, true],
		["a letter after the longest pause in a word", 470, 117, 10.8, true],
		["a letter's crossbar", 236, 30, 10.8, true],
		["an arrow's head", 470, 25, 10.8, true],
		["an arrow's head begun off its shaft", 403, 84, 10.8, true],
		["the next tick of a quick list", 135, 103, 10.8, true],
		["a highlight crossing another", 507, 255, 43.2, true],
		["the next line of writing", 528, 228, 10.8, false],
		["an arrow to the circle just drawn", 444, 375, 10.8, false],
		["the circle after an arrow", 736, 295, 10.8, false],
		["the next arrow", 1054, 669, 10.8, false],
		["the next word after a thought", 902, 166, 10.8, false],
	] as const) {
		test(`${name} ${expected ? "joins" : "is a new mark"}`, () => {
			const mark = createDrawingLayer(pen([0, 0, 400, 0], { width }));
			const y = width / 2 + distance;
			const next = pen([200, y, 200, y + 50], { width });
			assert.equal(
				continuesMark(mark, lastOf(mark.id), next, pause, 0.33),
				expected,
			);
		});
	}

	test("a color or tip change starts a new mark; a size change doesn't", () => {
		const mark = shaft();
		const last = lastOf(mark.id);
		const at = [100, 0, 120, 0];
		assert.equal(
			continuesMark(mark, last, pen(at, { color: "#FF3B30" }), 200, 1),
			false,
		);
		assert.equal(
			continuesMark(mark, last, pen(at, { tip: "marker" }), 200, 1),
			false,
		);
		assert.equal(
			continuesMark(mark, last, pen(at, { width: 12 }), 200, 1),
			true,
		);
	});

	test("never continues another mark, a locked one, or with no last stroke", () => {
		const mark = shaft();
		const next = pen([100, 0, 120, 0]);
		assert.equal(continuesMark(mark, lastOf("other"), next, 200, 1), false);
		assert.equal(
			continuesMark({ ...mark, locked: true }, lastOf(mark.id), next, 200, 1),
			false,
		);
		assert.equal(continuesMark(mark, null, next, 200, 1), false);
	});

	test("ink the Eraser cleared isn't near", () => {
		const whole = shaft();
		const erased = addStroke(whole, {
			type: "eraser",
			width: 100,
			points: [100, 0],
		});
		// The ink now ends at x 50; x 125 is 75 from it.
		const next = pen([125, 0, 145, 0]);
		assert.equal(continuesMark(whole, lastOf(whole.id), next, 200, 1), true);
		assert.equal(continuesMark(erased, lastOf(erased.id), next, 200, 1), false);
	});
});

describe("sameStyle", () => {
	test("compares tip and color, not size or case", () => {
		assert.equal(
			sameStyle(pen([]), pen([], { color: "#1c1c1e", width: 9 })),
			true,
		);
		assert.equal(sameStyle(pen([]), { type: "eraser", width: 5 }), false);
	});

	test("compares ends and opacity, as drawn rather than as saved", () => {
		const ink = pen([], { tip: "ink" });
		assert.equal(sameStyle(ink, pen([], { tip: "ink", ends: "round" })), false);
		assert.equal(sameStyle(ink, pen([], { tip: "ink", opacity: 0.45 })), true);
		assert.equal(sameStyle(pen([]), pen([], { opacity: 0.5 })), false);
		// Pen ends are always round, whatever was saved.
		assert.equal(sameStyle(pen([]), pen([], { ends: "square" })), true);
	});
});
