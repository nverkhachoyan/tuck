/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import type { Transform } from "../../../document/geometry";
import {
	measureDistances,
	type SnapRect,
	snapAngle,
	snapEqualSpacing,
	snapLinesFor,
	snapRectsFor,
	snapSide,
	snapSides,
	snapSpan,
	snapTo,
} from "../snapping";

describe("snapTo", () => {
	test("returns the target within the tolerance, on either side", () => {
		assert.equal(snapTo(96, 100, 5), 100);
		assert.equal(snapTo(105, 100, 5), 100);
	});

	test("returns null outside the tolerance", () => {
		assert.equal(snapTo(94, 100, 5), null);
	});
});

describe("snapAngle", () => {
	const quarter = Math.PI / 2;

	test("snaps near a multiple of the step and leaves others alone", () => {
		assert.equal(snapAngle(quarter + 0.01, quarter, 0.05), quarter);
		assert.equal(snapAngle(-quarter - 0.01, quarter, 0.05), -quarter);
		assert.equal(snapAngle(0.3, quarter, 0.05), null);
	});

	test("snaps an angle already on a multiple to that same value", () => {
		const half = snapAngle(2 * quarter, quarter, 0.05);
		assert.equal(snapAngle(half ?? Number.NaN, quarter, 0.05), half);
	});
});

describe("snapSpan", () => {
	// A canvas 200 wide: edges at 0 and 200, center line at 100.
	const snap = (center: number, halfLength: number) =>
		snapSpan(center, halfLength, [0, 200], [100], 5);

	test("snaps either end onto an edge", () => {
		assert.deepEqual(snap(43, 40), { center: 40, line: 0 });
		assert.deepEqual(snap(157, 40), { center: 160, line: 200 });
	});

	test("snaps the center onto a center line", () => {
		assert.deepEqual(snap(98, 40), { center: 100, line: 100 });
	});

	test("picks the closest line when several are in reach", () => {
		// Its end is 0.5 from 200; its center is 2.5 from 100.
		assert.deepEqual(snap(102.5, 97), { center: 103, line: 200 });
	});

	test("prefers the center line on a tie", () => {
		// As wide as the canvas: both ends and the center are 1 off.
		assert.deepEqual(snap(101, 100), { center: 100, line: 100 });
	});

	test("returns null when no line is in reach", () => {
		assert.equal(snap(60, 40), null);
	});
});

describe("snapLinesFor", () => {
	const canvas = { width: 200, height: 100 };
	const at = (x: number, y: number, rotation = 0): Transform => ({
		x,
		y,
		scaleX: 1,
		scaleY: 1,
		rotation,
	});
	const box = { halfWidth: 20, halfHeight: 10 };

	test("starts from the canvas's edges and center", () => {
		assert.deepEqual(snapLinesFor(canvas, []), {
			x: { edges: [0, 200], centers: [100] },
			y: { edges: [0, 100], centers: [50] },
		});
	});

	test("adds each other layer's edges and center", () => {
		const lines = snapLinesFor(canvas, [
			{ transform: at(60, 40), box, clipped: false },
		]);
		assert.deepEqual(lines.x, { edges: [0, 200, 40, 80], centers: [100, 60] });
		assert.deepEqual(lines.y, { edges: [0, 100, 30, 50], centers: [50, 40] });
	});

	test("uses the upright box around a rotated layer", () => {
		const lines = snapLinesFor(canvas, [
			{ transform: at(60, 40, Math.PI / 2), box, clipped: false },
		]);
		assert.deepEqual(lines.x.edges, [0, 200, 50, 70]);
		assert.deepEqual(lines.y.edges, [0, 100, 20, 60]);
	});

	test("leaves out lines past the canvas's edges", () => {
		const lines = snapLinesFor(canvas, [
			{ transform: at(190, 50), box, clipped: false },
		]);
		assert.deepEqual(lines.x, { edges: [0, 200, 170], centers: [100, 190] });
	});

	test("counts a clipped layer only as far as the canvas shows it", () => {
		const photo = { halfWidth: 100, halfHeight: 50 };
		const clipped = snapLinesFor(canvas, [
			{ transform: at(150, 50), box: photo, clipped: true },
		]);
		assert.deepEqual(clipped.x, {
			edges: [0, 200, 50, 200],
			centers: [100, 125],
		});
		const unclipped = snapLinesFor(canvas, [
			{ transform: at(150, 50), box: photo, clipped: false },
		]);
		assert.deepEqual(unclipped.x, { edges: [0, 200, 50], centers: [100, 150] });
	});

	test("ignores a clipped layer the canvas doesn't show at all", () => {
		assert.deepEqual(
			snapLinesFor(canvas, [{ transform: at(400, 50), box, clipped: true }]),
			snapLinesFor(canvas, []),
		);
	});
});

describe("snapSide", () => {
	const lines = {
		x: { edges: [0, 200], centers: [100] },
		y: { edges: [0, 100], centers: [50] },
	};
	// A box drawn at twice its size, centered at (60, 40).
	const at = (rotation: number): Transform => ({
		x: 60,
		y: 40,
		scaleX: 2,
		scaleY: 2,
		rotation,
	});

	test("snaps an upright side onto an edge or a center line", () => {
		// Its right side, 19 units out, is at x = 98: 2 short of the center.
		assert.deepEqual(snapSide(at(0), "x", 19, lines, 5), {
			position: 20,
			guide: "x",
			line: 100,
		});
		// Its top side, 18 up, is at y = 4.
		assert.deepEqual(snapSide(at(0), "y", -18, lines, 5), {
			position: -20,
			guide: "y",
			line: 0,
		});
	});

	test("snaps along the document's other axis once turned a quarter", () => {
		// A quarter turn points the layer's x axis down: 4 units is y = 48.
		assert.deepEqual(snapSide(at(Math.PI / 2), "x", 4, lines, 5), {
			position: 5,
			guide: "y",
			line: 50,
		});
		// And its y axis to the left: 30 units is x = 0.
		assert.deepEqual(snapSide(at(Math.PI / 2), "y", 30, lines, 5), {
			position: 30,
			guide: "x",
			line: 0,
		});
	});

	test("leaves a slanted side alone, and one out of reach", () => {
		assert.equal(snapSide(at(0.3), "x", 19, lines, 5), null);
		assert.equal(snapSide(at(0), "x", 10, lines, 5), null);
	});
});

describe("snapSides", () => {
	const lines = {
		x: { edges: [0, 200], centers: [100] },
		y: { edges: [0, 100], centers: [50] },
	};
	const upright: Transform = {
		x: 60,
		y: 40,
		scaleX: 2,
		scaleY: 2,
		rotation: 0,
	};
	const box = { halfWidth: 10, halfHeight: 10 };

	test("snaps each side the handle moves, and names the lines", () => {
		// The right side goes to 10 + 9 units, x = 98; the bottom to 10 + 4, y = 68.
		assert.deepEqual(
			snapSides(upright, box, { x: 1, y: 1 }, { x: 9, y: 4 }, lines, 5, 1),
			{ offset: { x: 10, y: 4 }, guideX: 100, guideY: null },
		);
	});

	test("leaves a side the handle doesn't move alone", () => {
		assert.deepEqual(
			snapSides(upright, box, { x: 0, y: 1 }, { x: 9, y: 0 }, lines, 5, 1),
			{ offset: { x: 9, y: 0 }, guideX: null, guideY: null },
		);
	});

	test("skips a snap that would take the box under its minimum", () => {
		// The left side dragged to 1 unit from the right; the snap onto x = 0
		// is far, but onto 100 would cross it.
		const result = snapSides(
			upright,
			box,
			{ x: -1, y: 0 },
			{ x: 19, y: 0 },
			lines,
			100,
			4,
		);
		assert.deepEqual(result.offset, { x: 19, y: 0 });
	});
});

describe("snapEqualSpacing", () => {
	const rect = (
		left: number,
		top: number,
		width: number,
		height: number,
	): SnapRect => ({
		left,
		right: left + width,
		top,
		bottom: top + height,
	});

	test("Case 1: snaps centered between two horizontally aligned siblings", () => {
		// [A: 0..40] —gap 20— [dragged: 60..100, center=80] —gap 20— [B: 120..160]
		const siblings = [rect(0, 10, 40, 40), rect(120, 10, 40, 40)];
		const snap = snapEqualSpacing("x", 83, 20, 10, 50, siblings, 8);
		assert.ok(snap);
		assert.equal(snap.center, 80);
		assert.deepEqual(snap.guides, [
			{ axis: "x", start: 40, end: 60, crossPosition: 30, gapPx: 20 },
			{ axis: "x", start: 100, end: 120, crossPosition: 30, gapPx: 20 },
		]);
	});

	test("Case 2: snaps after two horizontally aligned siblings", () => {
		// [A: 0..40] —gap 24— [B: 64..104] —gap 24— [dragged: 128..168, center=148]
		const siblings = [rect(0, 10, 40, 40), rect(64, 10, 40, 40)];
		const snap = snapEqualSpacing("x", 151, 20, 10, 50, siblings, 8);
		assert.ok(snap);
		assert.equal(snap.center, 148);
		assert.deepEqual(snap.guides, [
			{ axis: "x", start: 40, end: 64, crossPosition: 30, gapPx: 24 },
			{ axis: "x", start: 104, end: 128, crossPosition: 30, gapPx: 24 },
		]);
	});

	test("Case 3: snaps before two horizontally aligned siblings", () => {
		// [dragged: 12..52, center=32] —gap 24— [A: 76..116] —gap 24— [B: 140..180]
		const siblings = [rect(76, 10, 40, 40), rect(140, 10, 40, 40)];
		const snap = snapEqualSpacing("x", 29, 20, 10, 50, siblings, 8);
		assert.ok(snap);
		assert.equal(snap.center, 32);
		assert.deepEqual(snap.guides, [
			{ axis: "x", start: 52, end: 76, crossPosition: 30, gapPx: 24 },
			{ axis: "x", start: 116, end: 140, crossPosition: 30, gapPx: 24 },
		]);
	});

	test("snaps vertically across all three patterns", () => {
		const between = snapEqualSpacing(
			"y",
			102,
			20,
			10,
			50,
			[rect(10, 0, 40, 40), rect(10, 160, 40, 40)],
			8,
		);
		assert.ok(between);
		assert.equal(between.center, 100);
		assert.equal(between.guides[0]?.gapPx, 40);
		assert.equal(between.guides[1]?.gapPx, 40);

		const after = snapEqualSpacing(
			"y",
			135,
			20,
			10,
			50,
			[rect(10, 0, 40, 40), rect(10, 56, 40, 40)],
			8,
		);
		assert.ok(after);
		// gap = 16 -> B.bottom (96) + 16 + 20 = 132
		assert.equal(after.center, 132);
		assert.equal(after.guides[0]?.gapPx, 16);

		const before = snapEqualSpacing(
			"y",
			41,
			20,
			10,
			50,
			[rect(10, 76, 40, 40), rect(10, 132, 40, 40)],
			8,
		);
		assert.ok(before);
		// gap = 16 -> A.top (76) - 16 - 20 = 40
		assert.equal(before.center, 40);
		assert.equal(before.guides[0]?.gapPx, 16);
	});

	test("ignores siblings whose perpendicular spans do not overlap", () => {
		// Siblings are at y = 200..240, dragged is at y = 10..50.
		const siblings = [rect(0, 200, 40, 40), rect(120, 200, 40, 40)];
		assert.equal(snapEqualSpacing("x", 80, 20, 10, 50, siblings, 8), null);
	});

	test("returns null when outside tolerance or fewer than two aligned siblings", () => {
		const siblings = [rect(0, 10, 40, 40), rect(120, 10, 40, 40)];
		assert.equal(snapEqualSpacing("x", 92, 20, 10, 50, siblings, 8), null);
		assert.equal(snapEqualSpacing("x", 80, 20, 10, 50, [siblings[0]], 8), null);
	});
});

describe("measureDistances", () => {
	const canvas = { width: 400, height: 300 };

	test("measures distances to all four canvas edges when target is null", () => {
		const guides = measureDistances(
			{ left: 50, right: 150, top: 40, bottom: 100 },
			null,
			canvas,
		);
		assert.deepEqual(guides, [
			{ axis: "x", start: 0, end: 50, crossPosition: 70, gapPx: 50 },
			{ axis: "x", start: 150, end: 400, crossPosition: 70, gapPx: 250 },
			{ axis: "y", start: 0, end: 40, crossPosition: 100, gapPx: 40 },
			{ axis: "y", start: 100, end: 300, crossPosition: 100, gapPx: 200 },
		]);
	});

	test("measures horizontal and vertical gaps to a non-overlapping sibling", () => {
		const guides = measureDistances(
			{ left: 20, right: 80, top: 20, bottom: 60 },
			{ left: 110, right: 170, top: 100, bottom: 140 },
			canvas,
		);
		assert.deepEqual(guides, [
			{ axis: "x", start: 80, end: 110, crossPosition: 40, gapPx: 30 },
			{ axis: "y", start: 60, end: 100, crossPosition: 50, gapPx: 40 },
		]);
	});

	test("measures insets when target encloses selection", () => {
		const guides = measureDistances(
			{ left: 60, right: 140, top: 50, bottom: 110 },
			{ left: 40, right: 200, top: 20, bottom: 150 },
			canvas,
		);
		assert.deepEqual(guides, [
			{ axis: "x", start: 40, end: 60, crossPosition: 80, gapPx: 20 },
			{ axis: "x", start: 140, end: 200, crossPosition: 80, gapPx: 60 },
			{ axis: "y", start: 20, end: 50, crossPosition: 100, gapPx: 30 },
			{ axis: "y", start: 110, end: 150, crossPosition: 100, gapPx: 40 },
		]);
	});
});

describe("snapRectsFor", () => {
	test("clips clipped layers to canvas bounds and omits off-canvas ones", () => {
		const rects = snapRectsFor({ width: 200, height: 100 }, [
			{
				transform: { x: 150, y: 50, scaleX: 1, scaleY: 1, rotation: 0 },
				box: { halfWidth: 100, halfHeight: 50 },
				clipped: true,
			},
			{
				transform: { x: 400, y: 50, scaleX: 1, scaleY: 1, rotation: 0 },
				box: { halfWidth: 20, halfHeight: 20 },
				clipped: true,
			},
		]);
		assert.deepEqual(rects, [{ left: 50, right: 200, top: 0, bottom: 100 }]);
	});
});
