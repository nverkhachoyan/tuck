/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	alongOfSize,
	scrubbedOpacity,
	scrubbedSize,
	sizeAlong,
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
});

describe("scrubbing", () => {
	test("sizes sideways, and not at all straight up", () => {
		assert.equal(scrubbedSize(RANGE, 0.0123456, 0), 0.0123456);
		assert.equal(scrubbedSize(RANGE, 0.01, 120), 0.1);
		assert.equal(scrubbedSize(RANGE, 0.01, -120), 0.001);
	});

	test("keeps a size past the range until the drag makes it smaller", () => {
		assert.equal(scrubbedSize(RANGE, 0.5, 0), 0.5);
		assert.equal(scrubbedSize(RANGE, 0.5, 40), 0.5);
		assert.equal(scrubbedSize(RANGE, 0.5, -120), 0.01);
	});

	test("raises the opacity upward, down to its minimum", () => {
		assert.equal(scrubbedOpacity(0.456, 0.1, 0), 0.456);
		assert.equal(scrubbedOpacity(0.5, 0.1, 80), 0.95);
		assert.equal(scrubbedOpacity(0.5, 0.1, 500), 1);
		assert.equal(scrubbedOpacity(0.5, 0.1, -500), 0.1);
	});
});
