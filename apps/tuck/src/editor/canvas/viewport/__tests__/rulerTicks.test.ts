/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	labelWidth,
	niceStep,
	rulerSpacing,
	stepsBetween,
} from "../rulerTicks.ts";

describe("niceStep", () => {
	test("rounds up to 1, 2, or 5 of a power of ten, never under 1", () => {
		assert.equal(niceStep(0.2), 1);
		assert.equal(niceStep(1.5), 2);
		assert.equal(niceStep(3), 5);
		assert.equal(niceStep(7), 10);
		assert.equal(niceStep(120), 200);
		assert.equal(niceStep(500), 500);
	});
});

describe("rulerSpacing", () => {
	test("spreads out as the view zooms out", () => {
		assert.deepEqual(rulerSpacing(0.05, 0, 6000), {
			label: 1000,
			half: 500,
			tick: 200,
		});
		assert.deepEqual(rulerSpacing(0.3, 0, 4000), {
			label: 200,
			half: 100,
			tick: 40,
		});
		assert.deepEqual(rulerSpacing(1, 0, 1600), {
			label: 50,
			half: 25,
			tick: 10,
		});
	});

	test("comes down to single pixels zoomed in", () => {
		assert.deepEqual(rulerSpacing(8, 100, 200), {
			label: 5,
			half: 0,
			tick: 1,
		});
	});

	test("keeps ticks at least 8 points apart", () => {
		for (const scale of [0.05, 0.13, 0.3, 0.7, 1, 2.5, 8, 32]) {
			const { tick } = rulerSpacing(scale, 0, 5000);
			assert.ok(tick * scale >= 8 || tick === 1, `scale ${scale}`);
		}
	});

	test("never puts labels closer than their width", () => {
		for (const scale of [0.05, 0.13, 0.3, 0.7, 1, 2.5, 8, 32]) {
			const from = -12000;
			const to = 12000;
			const { label } = rulerSpacing(scale, from, to);
			assert.ok(label * scale > labelWidth(from), `scale ${scale}`);
		}
	});
});

describe("stepsBetween", () => {
	test("lists the steps across zero", () => {
		assert.deepEqual(stepsBetween(-250, 120, 100), [-200, -100, 0, 100]);
	});

	test("keeps zero positive", () => {
		assert.ok(Object.is(stepsBetween(-50, 50, 100)[0], 0));
	});

	test("stops at the limit", () => {
		assert.equal(stepsBetween(0, 1e9, 1, 50).length, 50);
	});
});
