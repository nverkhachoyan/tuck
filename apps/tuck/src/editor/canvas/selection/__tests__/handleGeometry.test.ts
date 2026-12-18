/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import type { Transform } from "../../../document/geometry";
import {
	CORNERS,
	type Handle,
	handleAt,
	handlePosition,
	handleUnderMetrics,
	resizeByDrag,
	resizeLockedByDrag,
	rotateByDrag,
	scaleByDrag,
	shownHandlesFor,
	TOUCH_HANDLE_METRICS,
} from "../handleGeometry";

const near = (actual: number, expected: number) =>
	assert.ok(
		Math.abs(actual - expected) < 1e-9,
		`expected ${actual} to be ${expected}`,
	);

describe("handlePosition", () => {
	const box = { halfWidth: 50, halfHeight: 10 };

	test("puts the corners on the scaled box and the knob above it", () => {
		const transform: Transform = {
			x: 100,
			y: 100,
			scaleX: 2,
			scaleY: 2,
			rotation: 0,
		};
		const at = (handle: Parameters<typeof handlePosition>[2]) =>
			handlePosition(transform, box, handle, 30);
		near(at("top-left").x, 0);
		near(at("top-left").y, 80);
		near(at("bottom-right").x, 200);
		near(at("bottom-right").y, 120);
		near(at("right").x, 200);
		near(at("right").y, 100);
		// 30 units above the top edge, unaffected by the layer's scale.
		near(at("rotate").x, 100);
		near(at("rotate").y, 50);
	});

	test("rotates the knob with the layer", () => {
		const quarterTurn: Transform = {
			x: 0,
			y: 0,
			scaleX: 1,
			scaleY: 1,
			rotation: Math.PI / 2,
		};
		// A quarter turn clockwise points the layer's "up" to the right.
		const rotate = handlePosition(quarterTurn, box, "rotate", 30);
		near(rotate.x, 40);
		near(rotate.y, 0);
	});
});

describe("handleAt", () => {
	const transform: Transform = {
		x: 0,
		y: 0,
		scaleX: 1,
		scaleY: 1,
		rotation: 0,
	};
	const box = { halfWidth: 50, halfHeight: 10 };

	const all: Handle[] = [...CORNERS, "top", "right", "bottom", "left"];

	test("finds the handle within the radius, or none", () => {
		assert.equal(
			handleAt(transform, box, { x: 52, y: 12 }, 5, 30, [...all, "rotate"]),
			"bottom-right",
		);
		assert.equal(
			handleAt(transform, box, { x: 0, y: -40 }, 5, 30, [...all, "rotate"]),
			"rotate",
		);
		assert.equal(handleAt(transform, box, { x: 0, y: 0 }, 5, 30, all), null);
	});

	test("only finds the handles it's given", () => {
		const onRightSide = { x: 51, y: 1 };
		assert.equal(handleAt(transform, box, onRightSide, 5, 30, all), "right");
		assert.equal(handleAt(transform, box, onRightSide, 5, 30, CORNERS), null);
	});

	test("picks the nearest when handles overlap", () => {
		const tiny = { halfWidth: 2, halfHeight: 2 };
		assert.equal(
			handleAt(transform, tiny, { x: 3, y: 3 }, 10, 30, all),
			"bottom-right",
		);
	});
});

describe("scaleByDrag", () => {
	test("scales with the pointer's distance from the center", () => {
		const center = { x: 0, y: 0 };
		near(scaleByDrag(center, { x: 10, y: 0 }, { x: 0, y: 30 }, 2), 6);
	});

	test("keeps the scale when the drag starts on the center", () => {
		const center = { x: 5, y: 5 };
		assert.equal(scaleByDrag(center, center, { x: 50, y: 5 }, 1.5), 1.5);
	});
});

describe("resizeByDrag", () => {
	// A 100×20 box at (100, 100), drawn at twice its size.
	const box = { halfWidth: 50, halfHeight: 10 };
	const transform: Transform = {
		x: 100,
		y: 100,
		scaleX: 2,
		scaleY: 2,
		rotation: 0,
	};

	test("moves only the dragged side", () => {
		const resized = resizeByDrag(transform, box, "right", { x: 20, y: 7 }, 1);
		assert.deepEqual(resized.box, { halfWidth: 60, halfHeight: 10 });
		// The left side stays at x = 0: the center moves half as far, scaled.
		near(resized.transform.x, 120);
		near(resized.transform.y, 100);
		assert.equal(resized.transform.scaleX, 2);
	});

	test("moves both sides that meet at a corner", () => {
		const resized = resizeByDrag(
			transform,
			box,
			"top-left",
			{ x: -10, y: -4 },
			1,
		);
		assert.deepEqual(resized.box, { halfWidth: 55, halfHeight: 12 });
		// The bottom-right corner stays at (200, 120).
		near(resized.transform.x + 55 * 2, 200);
		near(resized.transform.y + 12 * 2, 120);
	});

	test("keeps the opposite side put in the layer's rotated frame", () => {
		const turned = { ...transform, rotation: Math.PI / 2 };
		const resized = resizeByDrag(turned, box, "left", { x: -30, y: 0 }, 1);
		assert.equal(resized.box.halfWidth, 65);
		// A quarter turn points the layer's x axis down, so the right side,
		// which stays put, is at y = 200, and the box now reaches up to y = -60.
		near(resized.transform.x, 100);
		near(resized.transform.y, 70);
		near(resized.transform.y + 65 * 2, 200);
	});

	test("stops at the minimum size rather than flipping", () => {
		const resized = resizeByDrag(transform, box, "bottom", { x: 0, y: -50 }, 4);
		assert.equal(resized.box.halfHeight, 2);
		// The top side stays at y = 80.
		near(resized.transform.y - 2 * 2, 80);
	});

	test("lets a box already under the minimum grow without jumping", () => {
		const thin = { halfWidth: 50, halfHeight: 1 };
		const held = resizeByDrag(transform, thin, "bottom", { x: 0, y: 0 }, 4);
		assert.equal(held.box.halfHeight, 1);
		near(held.transform.y, 100);
	});
});

describe("resizeLockedByDrag", () => {
	const box = { halfWidth: 50, halfHeight: 10 };
	const transform: Transform = {
		x: 100,
		y: 100,
		scaleX: 2,
		scaleY: 2,
		rotation: 0,
	};

	test("keeps a side resize at the box's original proportions", () => {
		const resized = resizeLockedByDrag(
			transform,
			box,
			"right",
			{ x: 20, y: 0 },
			1,
		);
		assert.deepEqual(resized.box, { halfWidth: 60, halfHeight: 12 });
		// The left side stays put, while the height expands around its center.
		near(resized.transform.x, 120);
		near(resized.transform.y, 100);
	});

	test("uses the further relative corner drag to choose the locked size", () => {
		const resized = resizeLockedByDrag(
			transform,
			box,
			"bottom-right",
			{ x: 10, y: 6 },
			1,
		);
		assert.deepEqual(resized.box, { halfWidth: 65, halfHeight: 13 });
		// The top-left remains fixed while the more-proportional size wins.
		near(resized.transform.x - resized.box.halfWidth * 2, 0);
		near(resized.transform.y - resized.box.halfHeight * 2, 80);
	});
});

describe("rotateByDrag", () => {
	test("adds the angle swept around the center", () => {
		const center = { x: 0, y: 0 };
		// From straight up to straight right is a quarter turn clockwise.
		near(
			rotateByDrag(center, { x: 0, y: -10 }, { x: 10, y: 0 }, 0.1),
			0.1 + Math.PI / 2,
		);
	});
});

describe("custom control handle and endpoints", () => {
	const transform: Transform = {
		x: 200,
		y: 100,
		scaleX: 1,
		scaleY: 1,
		rotation: 0,
	};
	// Curved/elbow line with length 200 (endpointHalfLength = 100), widened box halfWidth = 125.
	const box = { halfWidth: 125, halfHeight: 85 };
	const extras = {
		controlMode: "bend" as const,
		control: { x: 0, y: -80 },
		endpointHalfLength: 100,
	};

	test("places endpoint handles on endpointHalfLength and control handle at (0, bend)", () => {
		near(handlePosition(transform, box, "left", 22, extras).x, 100);
		near(handlePosition(transform, box, "left", 22, extras).y, 100);
		near(handlePosition(transform, box, "right", 22, extras).x, 300);
		near(handlePosition(transform, box, "right", 22, extras).y, 100);
		near(handlePosition(transform, box, "control", 22, extras).x, 200);
		near(handlePosition(transform, box, "control", 22, extras).y, 20);
	});

	test("shows and hit-tests the control handle with 44pt touch target", () => {
		const shown = shownHandlesFor(box, 1, 1, 1, "endpoints", 22, extras);
		assert.deepEqual(shown, ["left", "right", "control"]);
		// Touch hitRadius is 22pt (44pt diameter): 20pt away from (200, 20) still hits "control".
		assert.equal(
			handleUnderMetrics(
				transform,
				box,
				"endpoints",
				{ x: 200, y: 40 },
				1,
				TOUCH_HANDLE_METRICS,
				extras,
			),
			"control",
		);
		// 25pt away misses.
		assert.equal(
			handleUnderMetrics(
				transform,
				box,
				"endpoints",
				{ x: 200, y: 45 },
				1,
				TOUCH_HANDLE_METRICS,
				extras,
			),
			null,
		);
	});

	test("supports free 2D point control handles on box shapes (reusable by callouts)", () => {
		const boxExtras = {
			controlMode: "point" as const,
			control: { x: -40, y: 120 },
		};
		const shown = shownHandlesFor(
			{ halfWidth: 80, halfHeight: 50 },
			1,
			1,
			1,
			"box",
			8,
			boxExtras,
		);
		assert.equal(shown.includes("control"), true);
		const pos = handlePosition(
			transform,
			{ halfWidth: 80, halfHeight: 50 },
			"control",
			22,
			boxExtras,
		);
		near(pos.x, 160);
		near(pos.y, 220);
	});
});

describe("textWidth handle visibility and hit-testing", () => {
	const transform: Transform = {
		x: 300,
		y: 200,
		scaleX: 1,
		scaleY: 1,
		rotation: 0,
	};

	test("shows corners, rotate knob, and left/right handles while hiding top/bottom", () => {
		const tallTextBox = { halfWidth: 120, halfHeight: 90 };
		const shown = shownHandlesFor(tallTextBox, 1, 1, 1, "textWidth", 22);
		assert.deepEqual(shown, [...CORNERS, "rotate", "left", "right"]);
		assert.equal(shown.includes("top"), false);
		assert.equal(shown.includes("bottom"), false);

		// Hit-tests left, right, corners, and rotate, while top/bottom midpoints miss.
		assert.equal(
			handleUnderMetrics(
				transform,
				tallTextBox,
				"textWidth",
				{ x: 180, y: 200 },
				1,
				TOUCH_HANDLE_METRICS,
			),
			"left",
		);
		assert.equal(
			handleUnderMetrics(
				transform,
				tallTextBox,
				"textWidth",
				{ x: 420, y: 200 },
				1,
				TOUCH_HANDLE_METRICS,
			),
			"right",
		);
		assert.equal(
			handleUnderMetrics(
				transform,
				tallTextBox,
				"textWidth",
				{ x: 300, y: 110 },
				1,
				TOUCH_HANDLE_METRICS,
			),
			null,
		);
		assert.equal(
			handleUnderMetrics(
				transform,
				tallTextBox,
				"textWidth",
				{ x: 300, y: 290 },
				1,
				TOUCH_HANDLE_METRICS,
			),
			null,
		);
	});

	test("hides left and right side handles when text box is narrower than 2 touch targets", () => {
		// Touch hitRadius = 22 -> target = 44, side handles require width >= 88.
		const narrowBox = { halfWidth: 30, halfHeight: 30 };
		const shown = shownHandlesFor(narrowBox, 1, 1, 1, "textWidth", 22);
		assert.deepEqual(shown, [...CORNERS, "rotate"]);
	});
});
