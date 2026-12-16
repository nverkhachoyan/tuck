/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
	alongOfSize,
	placeBrushSlider,
	scrubbedOpacity,
	scrubbedSize,
	sizeAlong,
	slidSize,
} from "../brushSizing.ts";

const RANGE = [0.001, 0.1] as const;

describe("slider scale", () => {
	test("is logarithmic and clamped to the range", () => {
		assert.equal(sizeAlong(RANGE, 0.5), 0.01);
		assert.equal(alongOfSize(RANGE, 0.01), 0.5);
		assert.equal(sizeAlong(RANGE, 2), 0.1);
		assert.equal(alongOfSize(RANGE, 0), 0);
		assert.equal(alongOfSize(RANGE, 0.5), 1);
	});

	test("keeps a size past the slider's end until it moves off it", () => {
		assert.equal(slidSize(RANGE, 0.5, 1), 0.5);
		assert.equal(slidSize(RANGE, 0.5, 1.2), 0.5);
		assert.equal(slidSize(RANGE, 0.5, 0.5), 0.01);
	});
});

describe("scrubbing", () => {
	test("sizes sideways, and not at all straight up", () => {
		assert.equal(scrubbedSize(RANGE, 0.0123456, 0), 0.0123456);
		assert.equal(scrubbedSize(RANGE, 0.01, 120), 0.1);
		assert.equal(scrubbedSize(RANGE, 0.01, -120), 0.001);
	});

	test("raises the opacity upward, down to its minimum", () => {
		assert.equal(scrubbedOpacity(0.456, 0.1, 0), 0.456);
		assert.equal(scrubbedOpacity(0.5, 0.1, 80), 0.95);
		assert.equal(scrubbedOpacity(0.5, 0.1, 500), 1);
		assert.equal(scrubbedOpacity(0.5, 0.1, -500), 0.1);
	});
});

describe("placeBrushSlider", () => {
	const gaps = { margin: 12, clearBelow: 46 };

	test("centers in a tall canvas", () => {
		assert.deepEqual(placeBrushSlider(0, 600, gaps), { top: 196, height: 208 });
	});

	test("rises clear of Fit, then shortens, then goes", () => {
		assert.deepEqual(placeBrushSlider(0, 290, gaps), { top: 24, height: 208 });
		assert.deepEqual(placeBrushSlider(0, 220, gaps), { top: 12, height: 150 });
		assert.equal(placeBrushSlider(0, 180, gaps), null);
	});
});
