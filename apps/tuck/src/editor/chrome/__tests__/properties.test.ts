/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import type { Box, Transform } from "../../document/geometry.ts";
import {
	groupPropertiesOf,
	movedTo,
	propertiesOf,
	resizedCenter,
	sizeFor,
	turnedTo,
} from "../properties.ts";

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
