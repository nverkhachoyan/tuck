/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { pressureShare, speedShare, taperWidths } from "../penWidths.ts";

const line = (count: number, gap = 4) =>
	Array.from({ length: count }, (_, i) => [i * gap, 0]).flat();
const full = (count: number) => Array.from({ length: count }, () => 1);

describe("speedShare", () => {
	test("is full when slow, and never drops past 70%", () => {
		assert.equal(speedShare(0), 1);
		assert.equal(speedShare(0.25), 1);
		assert.ok(speedShare(0.6) > 0.9);
		assert.ok(speedShare(1) > speedShare(2));
		assert.ok(Math.abs(speedShare(50) - 0.7) < 1e-9);
	});
});

describe("pressureShare", () => {
	test("is full well before a Pencil's most force, and thin when light", () => {
		assert.equal(pressureShare(0.42), 1);
		assert.equal(pressureShare(1), 1);
		assert.ok(pressureShare(0.1) < pressureShare(0.25));
		assert.ok(pressureShare(0.001) > 0.5);
	});
});

describe("taperWidths", () => {
	test("leaves a dot even", () => {
		assert.equal(taperWidths([5, 5], [0.6], 10), undefined);
	});

	test("leaves a line without shares even, as a straightened one is", () => {
		assert.equal(taperWidths([0, 0, 100, 0], [], 10), undefined);
	});

	test("thins both ends of a long line alike, and keeps its middle full", () => {
		const widths = taperWidths(line(101), full(101), 10);
		assert.ok(widths);
		assert.equal(widths.length, 101);
		assert.equal(widths[0], 55);
		assert.equal(widths[100], 55);
		assert.deepEqual(widths, [...widths].reverse());
		assert.equal(widths[50], 100);
		assert.ok(widths.every((each) => Number.isInteger(each)));
	});

	test("hardly changes a line shorter than it is wide", () => {
		const widths = taperWidths([0, 0, 1, 0], [0.6, 0.6], 10);
		assert.ok(widths === undefined || widths.every((each) => each >= 98));
	});
});
