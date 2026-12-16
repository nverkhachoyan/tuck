/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { taperWidths } from "../../../layers/drawing/penWidths.ts";
import { createLiveWidths, updateLiveWidths } from "../liveWidths.ts";

describe("updateLiveWidths", () => {
	for (const width of [1, 11, 60]) {
		test(`shows at every point what a ${width} px line would be saved with`, () => {
			const live = createLiveWidths();
			const points: number[] = [];
			const shares: number[] = [];
			const settled: number[] = [];
			for (let i = 0; i < 400; i++) {
				points.push(i * 5, 30 * Math.sin(i / 8));
				shares.push(0.8 + 0.2 * Math.cos(i / 5));
				updateLiveWidths(live, points, shares, width);
				const saved =
					taperWidths(points, shares, width) ?? points.map(() => 100);
				assert.deepEqual(live.widths, saved.slice(0, shares.length));
				// A settled width never changes again.
				for (let j = settled.length; j < live.settled; j++) {
					settled.push(live.widths[j]);
				}
				assert.deepEqual(live.widths.slice(0, settled.length), settled);
			}
			assert.ok(live.settled > 100);
		});
	}

	test("is even without shares", () => {
		const live = createLiveWidths();
		updateLiveWidths(live, [0, 0, 300, 0], [], 10);
		assert.deepEqual(live.widths, [100, 100]);
		assert.equal(live.settled, 0);
	});
});
