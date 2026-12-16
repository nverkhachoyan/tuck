/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { hitTestDrawing } from "../../../layers/strokes.ts";
import { findLayerAt, type LayerTarget } from "../hitTest.ts";
import { target } from "./testTargets.ts";

describe("hit-test scaling", () => {
	test("findLayerAt scales linearly over 100+ layers without complexity blow-up", () => {
		const LAYER_COUNT = 150;
		const targets: LayerTarget[] = [];
		for (let i = 0; i < LAYER_COUNT; i++) {
			targets.push(target(`layer-${i}`, i * 5, i * 5, { halfSize: 20 }));
		}

		const top = findLayerAt(targets, {
			x: (LAYER_COUNT - 1) * 5,
			y: (LAYER_COUNT - 1) * 5,
		});
		assert.equal(top?.id, `layer-${LAYER_COUNT - 1}`);

		const bottom = findLayerAt(targets, { x: 0, y: 0 });
		assert.ok(bottom !== null);

		const outside = findLayerAt(targets, { x: -1000, y: -1000 });
		assert.equal(outside, null);

		const start = performance.now();
		for (let q = 0; q < 1000; q++) {
			findLayerAt(targets, {
				x: (q % LAYER_COUNT) * 5,
				y: (q % LAYER_COUNT) * 5,
			});
		}
		const elapsed = performance.now() - start;

		// Wide ceiling (~1-3ms typical) to catch only algorithmic regressions.
		assert.ok(
			elapsed < 250,
			`findLayerAt took ${elapsed.toFixed(2)}ms for 1,000 queries over ${LAYER_COUNT} layers (ceiling 250ms)`,
		);
	});

	test("stroke hit-testing scales over a long point list without complexity blow-up", () => {
		const POINT_COUNT = 5000;
		const points: number[] = new Array(POINT_COUNT * 2);
		for (let i = 0; i < POINT_COUNT; i++) {
			points[i * 2] = i * 2;
			points[i * 2 + 1] = Math.sin(i / 10) * 50;
		}

		const layer = {
			strokes: [
				{
					type: "pen" as const,
					color: "#000000",
					width: 10,
					points,
				},
			],
		};

		assert.equal(
			hitTestDrawing(layer, { x: 200, y: Math.sin(100 / 10) * 50 }, 0),
			true,
		);
		assert.equal(hitTestDrawing(layer, { x: 200, y: 500 }, 0), false);

		const start = performance.now();
		for (let q = 0; q < 1000; q++) {
			hitTestDrawing(layer, { x: (q * 10) % (POINT_COUNT * 2), y: 0 }, 5);
		}
		const elapsed = performance.now() - start;

		// Wide ceiling (~5-15ms typical) to catch only algorithmic regressions.
		assert.ok(
			elapsed < 500,
			`hitTestDrawing took ${elapsed.toFixed(2)}ms for 1,000 queries on ${POINT_COUNT}-point stroke (ceiling 500ms)`,
		);
	});
});
