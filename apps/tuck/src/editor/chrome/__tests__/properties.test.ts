/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import type { Box, Transform } from "../../document/geometry";
import {
	groupPropertiesOf,
	isHeightReadOnly,
	movedTo,
	propertiesOf,
	resizedCenter,
	sizeFor,
	textMaxWidthForTypedWidth,
	turnedTo,
} from "../properties";

const box: Box = { halfWidth: 50, halfHeight: 20 };
const turned: Transform = {
	x: 300,
	y: 200,
	scaleX: 2,
	scaleY: 1.5,
	rotation: Math.PI / 2,
};

function close(actual: number, expected: number) {
	assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≉ ${expected}`);
}

describe("propertiesOf", () => {
	test("a turned, scaled box shows its size and its top-left before the turn", () => {
		const fields = propertiesOf(turned, box);
		assert.deepEqual(fields, {
			x: 200,
			y: 170,
			width: 200,
			height: 60,
			rotation: 90,
		});
	});

	test("a mirrored box still has a positive size", () => {
		const fields = propertiesOf({ ...turned, scaleX: -2 }, box);
		assert.equal(fields.width, 200);
	});
});

describe("movedTo", () => {
	test("a typed X moves the center by as much, leaving Y and the rest alone", () => {
		const moved = movedTo(turned, box, { x: 250 });
		assert.deepEqual(moved, { ...turned, x: 350 });
		assert.equal(propertiesOf(moved, box).x, 250);
	});
});

describe("sizeFor", () => {
	const current = { width: 200, height: 60 };

	test("a typed W carries H with it while the ratio is held", () => {
		assert.deepEqual(sizeFor(current, { width: 100 }, true), {
			width: 100,
			height: 30,
		});
	});

	test("a typed W leaves H where it was while the ratio is free", () => {
		assert.deepEqual(sizeFor(current, { width: 100 }, false), {
			width: 100,
			height: 60,
		});
	});

	test("a typed H carries W with it while the ratio is held", () => {
		assert.deepEqual(sizeFor(current, { height: 120 }, true), {
			width: 400,
			height: 120,
		});
	});
});

describe("resizedCenter", () => {
	test("an upright box grows right and down, keeping its top-left", () => {
		const upright = { ...turned, rotation: 0 };
		const center = resizedCenter(upright, box, { width: 300, height: 60 });
		assert.deepEqual(center, { x: 350, y: 200 });
	});

	test("a turned box grows along its own width, which points down", () => {
		const center = resizedCenter(turned, box, { width: 300, height: 60 });
		close(center.x, 300);
		close(center.y, 250);
	});
});

describe("turnedTo", () => {
	test("a typed rotation turns the box about its center", () => {
		const next = turnedTo(turned, -45);
		assert.equal(next.x, turned.x);
		assert.equal(next.y, turned.y);
		close(next.rotation, -Math.PI / 4);
	});

	test("a turn past half a circle comes back within it", () => {
		close(turnedTo(turned, 270).rotation, -Math.PI / 2);
	});
});

describe("groupPropertiesOf", () => {
	test("several boxes show their upright bounding box", () => {
		const fields = groupPropertiesOf([
			{
				transform: { x: 100, y: 100, scaleX: 1, scaleY: 1, rotation: 0 },
				box: { halfWidth: 10, halfHeight: 10 },
			},
			{
				transform: { ...turned, scaleX: 1, scaleY: 1 },
				box,
			},
		]);
		assert.ok(fields);
		close(fields.x, 90);
		close(fields.y, 90);
		close(fields.width, 230);
		close(fields.height, 160);
		assert.equal(fields.rotation, 0);
	});

	test("nothing selected has no box", () => {
		assert.equal(groupPropertiesOf([]), null);
	});
});

describe("textWidth Properties helpers", () => {
	test("textMaxWidthForTypedWidth removes selection padding and clamps to minWidth without inflating", () => {
		// fontSize = 40, no bg -> padX = 8, minTextWidth = 60.
		// Displayed W for maxWidth = 400 at scaleX = 1 is 400 + 16 = 416.
		close(textMaxWidthForTypedWidth(416, 1, 8, 60), 400);
		// With background -> padX = 20, displayed W at scaleX = 2 is (400 + 40) * 2 = 880.
		close(textMaxWidthForTypedWidth(880, 2, 20, 60), 400);
		// Below minimum clamps cleanly to minWidth.
		close(textMaxWidthForTypedWidth(40, 1, 8, 60), 60);
		close(textMaxWidthForTypedWidth(100, -2, 8, 60), 60);
	});

	test("isHeightReadOnly marks textWidth and endpoints as read-only", () => {
		assert.equal(isHeightReadOnly("textWidth"), true);
		assert.equal(isHeightReadOnly("endpoints"), true);
		assert.equal(isHeightReadOnly("box"), false);
		assert.equal(isHeightReadOnly("stretch"), false);
		assert.equal(isHeightReadOnly("none"), false);
	});

	test("resizedCenter keeps top-left anchored when narrowing W makes a text box taller", () => {
		const startTransform: Transform = {
			x: 300,
			y: 200,
			scaleX: 1,
			scaleY: 1,
			rotation: 0,
		};
		const startBox: Box = { halfWidth: 108, halfHeight: 33 };
		const before = propertiesOf(startTransform, startBox);
		// Narrower W (120) wraps taller H (116).
		const nextBox: Box = { halfWidth: 60, halfHeight: 58 };
		const nextCenter = resizedCenter(startTransform, startBox, {
			width: 120,
			height: 116,
		});
		const after = propertiesOf({ ...startTransform, ...nextCenter }, nextBox);
		close(after.x, before.x);
		close(after.y, before.y);
		close(after.width, 120);
		close(after.height, 116);
	});
});
