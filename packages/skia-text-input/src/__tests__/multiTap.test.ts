/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createMultiTap, extendUnitRange } from "../multiTap.ts";

describe("createMultiTap", () => {
	test("classifies 1, 2, and 3 nearby rapid taps and cycles on 4", () => {
		const taps = createMultiTap();
		assert.equal(taps.tap({ x: 10, y: 10 }, 1000), 1);
		assert.equal(taps.tap({ x: 14, y: 12 }, 1200), 2);
		assert.equal(taps.tap({ x: 12, y: 11 }, 1400), 3);
		assert.equal(taps.tap({ x: 12, y: 11 }, 1550), 1);
	});

	test("resets after timeout, distance, or explicit reset", () => {
		const taps = createMultiTap();
		assert.equal(taps.tap({ x: 10, y: 10 }, 1000), 1);
		assert.equal(taps.tap({ x: 10, y: 10 }, 1500), 1);
		assert.equal(taps.tap({ x: 50, y: 10 }, 1600), 1);
		assert.equal(taps.tap({ x: 52, y: 10 }, 1700), 2);
		taps.reset();
		assert.equal(taps.tap({ x: 52, y: 10 }, 1750), 1);
	});
});

describe("extendUnitRange", () => {
	test("extends forward, backward, and snaps back to anchor unit", () => {
		const anchor = { start: 6, end: 11 };
		assert.deepEqual(extendUnitRange(anchor, { start: 12, end: 17 }), {
			start: 6,
			end: 17,
			direction: "forward",
		});
		assert.deepEqual(extendUnitRange(anchor, { start: 0, end: 5 }), {
			start: 0,
			end: 11,
			direction: "backward",
		});
		assert.deepEqual(extendUnitRange(anchor, { start: 6, end: 11 }), {
			start: 6,
			end: 11,
			direction: "forward",
		});
	});
});
