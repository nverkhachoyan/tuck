/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	chevronTarget,
	fadeCut,
	fadeCutLeft,
	isCovered,
	leafEdges,
	rowEdges,
	rowWindow,
	scrollTarget,
} from "../rowFade";

describe("rowEdges", () => {
	test("adds each option's x to its group's and its parents'", () => {
		const edges = rowEdges(
			{ g1: 0, g2: 100 },
			{
				a: { parent: "g1", x: 10, width: 40 },
				control: { parent: "g2", x: 5, width: 60 },
				segment: { parent: "control", x: 20, width: 30 },
			},
		);
		assert.deepEqual(edges, [
			{ left: 10, right: 50 },
			{ left: 105, right: 165 },
			{ left: 125, right: 155 },
		]);
	});

	test("leaves out an option whose group isn't measured yet", () => {
		assert.deepEqual(
			rowEdges({}, { a: { parent: "g1", x: 10, width: 40 } }),
			[],
		);
	});
});

describe("leafEdges", () => {
	test("drops a box that only holds smaller options", () => {
		const control = { left: 0, right: 100 };
		const first = { left: 0, right: 50 };
		const second = { left: 50, right: 100 };
		assert.deepEqual(leafEdges([control, first, second]), [first, second]);
	});

	test("keeps options side by side", () => {
		const edges = [
			{ left: 0, right: 40 },
			{ left: 42, right: 80 },
		];
		assert.deepEqual(leafEdges(edges), edges);
	});
});

describe("fadeCut", () => {
	const edges = [
		{ left: 0, right: 40 },
		{ left: 42, right: 80 },
		{ left: 82, right: 120 },
	];

	test("ends on the first option that doesn't fit whole", () => {
		assert.equal(fadeCut(edges, 100), 82);
	});

	test("is null when the row already ends between options", () => {
		assert.equal(fadeCut(edges, 81), null);
		assert.equal(fadeCut(edges, 120), null);
	});
});

describe("fadeCutLeft", () => {
	const edges = [
		{ left: 0, right: 40 },
		{ left: 42, right: 80 },
		{ left: 82, right: 120 },
	];

	test("ends on the last option that runs in from the left", () => {
		assert.equal(fadeCutLeft(edges, 50), 80);
	});

	test("is null at the start, or between options", () => {
		assert.equal(fadeCutLeft(edges, 0), null);
		assert.equal(fadeCutLeft(edges, 81), null);
	});
});

// Five 60-wide options in a 200-wide row, 70 apart.
const row = [0, 70, 140, 210, 280].map((left) => ({ left, right: left + 60 }));
const at = (offset: number) => ({ offset, width: 200, contentWidth: 340 });

describe("rowWindow", () => {
	test("leaves 24 for a chevron at each end with more", () => {
		assert.deepEqual(rowWindow(row, at(0)), {
			before: false,
			after: true,
			start: 0,
			end: 176,
		});
		assert.deepEqual(rowWindow(row, at(70)), {
			before: true,
			after: true,
			start: 94,
			end: 246,
		});
		assert.deepEqual(rowWindow(row, at(140)), {
			before: true,
			after: false,
			start: 164,
			end: 340,
		});
	});

	test("has no chevron for a row that fits", () => {
		const fits = { offset: 0, width: 340, contentWidth: 340 };
		assert.deepEqual(rowWindow(row, fits), {
			before: false,
			after: false,
			start: 0,
			end: 340,
		});
	});

	test("has no chevron while only padding is past the edge", () => {
		const padded = { offset: 0, width: 344, contentWidth: 356 };
		assert.equal(rowWindow(row, padded).after, false);
		assert.equal(rowWindow(row, { ...padded, offset: 12 }).before, true);
		const inside = [{ left: 16, right: 340 }];
		assert.equal(rowWindow(inside, { ...padded, offset: 12 }).before, false);
	});

	test("counts anything past the edge when nothing is measured", () => {
		assert.equal(rowWindow([], at(0)).after, true);
		assert.equal(rowWindow([], at(0)).before, false);
		assert.equal(rowWindow([], at(70)).before, true);
	});

	test("counts unmeasured content wider than a chevron", () => {
		const view = { offset: 0, width: 340, contentWidth: 420 };
		assert.equal(rowWindow(row, view).after, true);
	});
});

describe("the cover beside a chevron", () => {
	test("starts at the first option the chevron would cut", () => {
		const { start, end } = rowWindow(row, at(0));
		assert.equal(fadeCut(row, end, start), 140);
	});

	test("ends at the last option the left chevron would cut", () => {
		const { start, end } = rowWindow(row, at(70));
		assert.equal(fadeCutLeft(row, start, end), 130);
		assert.equal(fadeCut(row, end, start), 210);
	});

	test("is null where the row ends between options", () => {
		const between = { offset: 0, width: 228, contentWidth: 340 };
		const { start, end } = rowWindow(row, between);
		assert.equal(end, 204);
		assert.equal(fadeCut(row, end, start), null);
		assert.equal(rowWindow(row, between).after, true);
	});

	test("never hides an option that fills the whole view", () => {
		const wide = [{ left: 0, right: 500 }];
		assert.equal(fadeCut(wide, 176, 0), null);
		assert.equal(fadeCutLeft(wide, 124, 276), null);
	});
});

describe("isCovered", () => {
	test("is true only for options past the clear part of the row", () => {
		const window = rowWindow(row, at(70));
		assert.deepEqual(
			row.map((edge) => isCovered(edge, window)),
			[true, true, false, true, true],
		);
	});

	test("is false at an end with nothing more", () => {
		const window = rowWindow(row, at(140));
		assert.equal(isCovered({ left: 280, right: 340 }, window), false);
	});
});

describe("scrollTarget", () => {
	const option = (left: number, width = 60) => ({ left, right: left + width });

	test("is null for an option already clear of the chevrons", () => {
		assert.equal(scrollTarget(option(140), row, at(70)), null);
		assert.equal(scrollTarget(option(0), row, at(0)), null);
	});

	test("puts an option on the left just past the chevron", () => {
		assert.equal(scrollTarget(option(70), row, at(140)), 46);
		assert.equal(scrollTarget(option(0), row, at(140)), 0);
	});

	test("puts an option on the right just short of the chevron", () => {
		assert.equal(scrollTarget(option(140), row, at(0)), 24);
		assert.equal(scrollTarget(option(280), row, at(0)), 140);
	});

	test("lines an option wider than the view up with its start", () => {
		const view = { offset: 0, width: 200, contentWidth: 600 };
		const wide = option(100, 180);
		assert.equal(scrollTarget(wide, [wide], view), 76);
		assert.equal(scrollTarget(wide, [wide], { ...view, offset: 76 }), null);
	});
});

describe("chevronTarget", () => {
	test("brings the first hidden option at that end into view", () => {
		assert.equal(chevronTarget(row, at(0), "end"), 24);
		assert.equal(chevronTarget(row, at(140), "start"), 116);
	});

	test("pages along a row with nothing measured", () => {
		assert.equal(chevronTarget([], at(0), "end"), 140);
		assert.equal(chevronTarget([], at(140), "start"), 0);
	});

	test("moves on past an option wider than the view", () => {
		const wide = [{ left: 0, right: 600 }];
		const view = { offset: 0, width: 200, contentWidth: 600 };
		assert.equal(chevronTarget(wide, view, "end"), 152);
	});
});
