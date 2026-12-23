/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, expect, test } from "@jest/globals";
import {
	placePopover,
	placeSubmenu,
	popoverMaxHeight,
} from "../popoverPlacement";

const viewport = { width: 800, height: 600 };
const card = { width: 200, height: 120 };

describe("placePopover", () => {
	test("hangs the card below the control, lined up with its left", () => {
		assert.deepEqual(
			placePopover({ x: 40, y: 50, width: 44, height: 44 }, card, viewport),
			{ left: 40, top: 102 },
		);
	});

	test("flips above the control when the card would pass the bottom", () => {
		assert.deepEqual(
			placePopover({ x: 40, y: 500, width: 44, height: 44 }, card, viewport),
			{ left: 40, top: 372 },
		);
	});

	test("opens beside the control, top-aligned, and moves up at the bottom", () => {
		assert.deepEqual(
			placePopover(
				{ x: 40, y: 80, width: 44, height: 44 },
				card,
				viewport,
				"beside",
			),
			{ left: 92, top: 80 },
		);
		assert.deepEqual(
			placePopover(
				{ x: 40, y: 560, width: 44, height: 36 },
				card,
				viewport,
				"beside",
			),
			{ left: 92, top: 472 },
		);
	});

	test("hangs the card above the control, centered horizontally", () => {
		assert.deepEqual(
			placePopover(
				{ x: 100, y: 300, width: 44, height: 44 },
				card,
				viewport,
				"above",
			),
			{ left: 22, top: 172 },
		);
	});

	test("flips below the control when above would pass the top", () => {
		assert.deepEqual(
			placePopover(
				{ x: 100, y: 50, width: 44, height: 44 },
				card,
				viewport,
				"above",
			),
			{ left: 22, top: 102 },
		);
	});

	test("clamps to margin when fitting neither above nor below", () => {
		assert.deepEqual(
			placePopover(
				{ x: 100, y: 30, width: 44, height: 44 },
				card,
				{ width: 800, height: 140 },
				"above",
			),
			{ left: 22, top: 8 },
		);
	});

	test("clamps horizontally to keep above card within the window", () => {
		assert.deepEqual(
			placePopover(
				{ x: 10, y: 300, width: 44, height: 44 },
				card,
				viewport,
				"above",
			),
			{ left: 8, top: 172 },
		);
		assert.deepEqual(
			placePopover(
				{ x: 750, y: 300, width: 44, height: 44 },
				card,
				viewport,
				"above",
			),
			{ left: 592, top: 172 },
		);
	});

	test("keeps the card inside the window when the control is at an edge", () => {
		assert.deepEqual(
			placePopover({ x: 760, y: 8, width: 44, height: 44 }, card, viewport),
			{ left: 592, top: 60 },
		);
		// Above the control, and in from the left edge.
		assert.deepEqual(
			placePopover({ x: 4, y: 540, width: 44, height: 80 }, card, viewport),
			{ left: 8, top: 412 },
		);
	});

	test("lifts an above-dock popover clear of the soft keyboard", () => {
		// Phone dock chip at y=639 on an 807 pt screen with a 340 pt keyboard:
		// usable bottom is 807 - 340 - 8 = 459, so a 120 pt card rises to 339.
		assert.deepEqual(
			placePopover(
				{ x: 240, y: 639, width: 52, height: 36 },
				{ width: 280, height: 120 },
				{ width: 393, height: 807 },
				"above",
				{ top: 24, bottom: 340 },
			),
			{ left: 105, top: 339 },
		);
	});

	test("respects safe top inset when keyboard pushes a tall popover upward", () => {
		// Usable bottom is 807 - 340 - 8 = 459; 459 - 420 = 39 clamps to safeTop + 8 = 56.
		assert.deepEqual(
			placePopover(
				{ x: 100, y: 600, width: 44, height: 44 },
				{ width: 260, height: 420 },
				{ width: 393, height: 807 },
				"above",
				{ top: 48, bottom: 340 },
			),
			{ left: 8, top: 56 },
		);
	});

	test("flips a below-anchored inspector popover above the keyboard", () => {
		assert.deepEqual(
			placePopover(
				{ x: 1120, y: 520, width: 44, height: 36 },
				{ width: 220, height: 160 },
				{ width: 1366, height: 1024 },
				"below",
				{ top: 24, bottom: 420 },
			),
			{ left: 1120, top: 352 },
		);
	});
});

describe("popoverMaxHeight", () => {
	test("subtracts top and bottom insets plus both outer margins", () => {
		assert.equal(popoverMaxHeight(807, { top: 24, bottom: 340 }), 427);
		assert.equal(popoverMaxHeight(300, { top: 200, bottom: 200 }), 0);
	});
});

describe("placeSubmenu", () => {
	const window = { width: 768, height: 1024 };
	const size = { width: 184, height: 160 };
	const menu = (x: number) => ({ x, y: 300, width: 184, height: 320 });

	test("opens to the right where it fits", () => {
		expect(placeSubmenu(menu(40), 400, size, window)).toEqual({
			side: "right",
			top: 400,
		});
	});

	test("opens to the left where only that fits", () => {
		expect(placeSubmenu(menu(425), 400, size, window)).toEqual({
			side: "left",
			top: 400,
		});
	});

	test("opens in place where neither side fits", () => {
		expect(
			placeSubmenu(menu(190), 400, size, { width: 564, height: 1024 }).side,
		).toBe("inPlace");
	});

	test("moves up from near the bottom", () => {
		expect(placeSubmenu(menu(40), 950, size, window).top).toBe(856);
	});

	test("starts at the top margin where it's taller than the window", () => {
		expect(
			placeSubmenu(
				menu(40),
				100,
				{ width: 184, height: 700 },
				{
					width: 768,
					height: 500,
				},
			).top,
		).toBe(8);
	});

	test("takes a side with exactly the margin to spare", () => {
		// The menu ends 8 short of a submenu that ends 8 short of the window.
		expect(placeSubmenu(menu(384), 400, size, window).side).toBe("right");
		expect(placeSubmenu(menu(385), 400, size, window).side).toBe("left");
		const narrow = { width: 500, height: 1024 };
		expect(placeSubmenu(menu(200), 400, size, narrow).side).toBe("left");
		expect(placeSubmenu(menu(199), 400, size, narrow).side).toBe("inPlace");
	});
});
