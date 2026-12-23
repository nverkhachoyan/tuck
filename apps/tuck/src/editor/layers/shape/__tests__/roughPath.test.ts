/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	type RoughOp,
	roughClipMargin,
	roughPolygonOps,
	roughShapeFillOps,
	roughShapeStrokeOps,
	roughStrokeWidth,
} from "../roughPath";
import type { ShapeKind } from "../shape";

function coordsOf(ops: readonly RoughOp[]): number[] {
	const out: number[] = [];
	for (const op of ops) {
		if (op.op === "move" || op.op === "line") {
			out.push(op.x, op.y);
		} else if (op.op === "cubic") {
			out.push(op.cp1x, op.cp1y, op.cp2x, op.cp2y, op.x, op.y);
		}
	}
	return out;
}

const level = { rotation: 0, startSide: null, endSide: null };

describe("roughPath determinism and stability", () => {
	const shapes: readonly ShapeKind[] = [
		"rectangle",
		"ellipse",
		"triangle",
		"diamond",
		"polygon",
		"star",
		"line",
		"arrow",
	];

	test.each(shapes)(
		"produces identical ops for the same seed (%s)",
		(shape) => {
			const a = roughShapeStrokeOps(
				shape,
				120,
				70,
				10,
				16,
				424242,
				null,
				level,
			);
			const b = roughShapeStrokeOps(
				shape,
				120,
				70,
				10,
				16,
				424242,
				null,
				level,
			);
			assert.deepEqual(a, b);
			assert.ok(a.length > 0);
			for (const n of coordsOf(a)) {
				assert.ok(Number.isFinite(n), "all coordinates must be finite");
			}
		},
	);

	test.each(shapes)(
		"produces distinct ops for different seeds (%s)",
		(shape) => {
			const a = roughShapeStrokeOps(shape, 120, 70, 10, 0, 111, null, level);
			const b = roughShapeStrokeOps(shape, 120, 70, 10, 0, 222, null, level);
			assert.notDeepEqual(a, b);
		},
	);

	test("resizing changes coordinates smoothly without structural jumps or shimmer", () => {
		const cases: readonly [ShapeKind, number][] = [
			["rectangle", 0],
			["rectangle", 24],
			["ellipse", 0],
			["triangle", 0],
			["triangle", 18],
			["diamond", 0],
			["diamond", 18],
			["polygon", 0],
			["polygon", 16],
			["star", 0],
			["star", 12],
			["line", 0],
			["arrow", 0],
		];
		for (const [shape, cornerRadius] of cases) {
			const base = roughShapeStrokeOps(
				shape,
				150,
				90,
				12,
				cornerRadius,
				98765,
				null,
				level,
			);
			const nudged = roughShapeStrokeOps(
				shape,
				151,
				90,
				12,
				cornerRadius,
				98765,
				null,
				level,
			);
			assert.equal(base.length, nudged.length);
			const baseCoords = coordsOf(base);
			const nudgedCoords = coordsOf(nudged);
			assert.equal(baseCoords.length, nudgedCoords.length);
			let maxDelta = 0;
			for (let i = 0; i < baseCoords.length; i++) {
				maxDelta = Math.max(
					maxDelta,
					Math.abs(baseCoords[i] - nudgedCoords[i]),
				);
			}
			// A 1 px halfWidth nudge should move every control point by at most ~2 px.
			assert.ok(
				maxDelta <= 2.5,
				`${shape} (r=${cornerRadius}) jumped by ${maxDelta}px on 1px resize`,
			);
		}
	});

	test("keeps rough stroke coordinates within shape bounds + roughClipMargin", () => {
		const strokeWidth = 14;
		const margin = roughClipMargin(strokeWidth);
		for (const [shape, halfW, halfH, r] of [
			["rectangle", 120, 80, 0],
			["rectangle", 120, 80, 24],
			["ellipse", 120, 80, 0],
			["triangle", 120, 80, 0],
			["triangle", 120, 80, 20],
			["diamond", 120, 80, 0],
			["polygon", 120, 80, 16],
			["star", 120, 80, 12],
			["line", 150, 7, 0],
			["arrow", 150, 35, 0],
		] as const) {
			const ops = roughShapeStrokeOps(
				shape,
				halfW,
				halfH,
				strokeWidth,
				r,
				777,
				null,
				level,
			);
			for (const op of ops) {
				if (op.op === "move" || op.op === "line") {
					assert.ok(Math.abs(op.x) <= halfW + margin);
					assert.ok(Math.abs(op.y) <= halfH + margin);
				} else if (op.op === "cubic") {
					assert.ok(Math.abs(op.x) <= halfW + margin);
					assert.ok(Math.abs(op.y) <= halfH + margin);
				}
			}
		}
	});

	test("roughShapeFillOps produces deterministic closed contours for boxes", () => {
		for (const [shape, r] of [
			["rectangle", 0],
			["rectangle", 20],
			["ellipse", 0],
			["triangle", 0],
			["triangle", 16],
			["diamond", 0],
			["polygon", 0],
			["polygon", 14],
			["star", 0],
			["star", 10],
		] as const) {
			const a = roughShapeFillOps(shape, 100, 60, r, 5, 555);
			const b = roughShapeFillOps(shape, 100, 60, r, 5, 555);
			assert.deepEqual(a, b);
			assert.ok(a.length > 2);
			assert.equal(a[0].op, "move");
			assert.equal(a[a.length - 1].op, "close");
			for (const n of coordsOf(a)) {
				assert.ok(Number.isFinite(n));
			}
		}
		assert.deepEqual(roughShapeFillOps("rectangle", 10, 10, 0, 10, 1), []);
	});

	test("roughPolygonOps handles open polylines and closed polygons cleanly", () => {
		const triangle = roughPolygonOps([0, -50, 50, 50, -50, 50], true, 8, 99);
		// 3 edges * 2 passes * (move + cubic) = 12 ops
		assert.equal(triangle.length, 12);
		const elbow = roughPolygonOps([0, 0, 80, 0, 80, 60], false, 8, 99);
		// 2 edges * 2 passes * (move + cubic) = 8 ops
		assert.equal(elbow.length, 8);
		assert.deepEqual(roughPolygonOps([10, 10], true, 8, 99), []);
	});

	test("roughStrokeWidth scales cleanly and floors at 1px", () => {
		assert.equal(roughStrokeWidth(20), 15);
		assert.equal(roughStrokeWidth(1), 1);
		assert.equal(roughStrokeWidth(0.5), 1);
	});

	test("roughShapeStrokeOps and roughShapeFillOps handle callout and badge deterministically", () => {
		const calloutParams = { tail: { x: -45, y: 140 } };
		const cStrokeA = roughShapeStrokeOps(
			"callout",
			100,
			60,
			8,
			16,
			4242,
			calloutParams,
			level,
		);
		const cStrokeB = roughShapeStrokeOps(
			"callout",
			100,
			60,
			8,
			16,
			4242,
			calloutParams,
			level,
		);
		assert.deepEqual(cStrokeA, cStrokeB);
		assert.ok(cStrokeA.length > 8);
		for (const n of coordsOf(cStrokeA)) assert.ok(Number.isFinite(n));

		const cFill = roughShapeFillOps(
			"callout",
			100,
			60,
			16,
			4,
			4242,
			calloutParams,
		);
		assert.equal(cFill[0].op, "move");
		assert.equal(cFill[cFill.length - 1].op, "close");

		// Circular badge (50x50) and pill badge (90x40) both emit finite deterministic ops.
		for (const [hw, hh] of [
			[50, 50],
			[90, 40],
		] as const) {
			const bStrokeA = roughShapeStrokeOps(
				"badge",
				hw,
				hh,
				8,
				0,
				5150,
				null,
				level,
			);
			const bStrokeB = roughShapeStrokeOps(
				"badge",
				hw,
				hh,
				8,
				0,
				5150,
				null,
				level,
			);
			assert.deepEqual(bStrokeA, bStrokeB);
			assert.ok(bStrokeA.length > 4);
			const bFill = roughShapeFillOps("badge", hw, hh, 0, 4, 5150);
			assert.ok(bFill.length > 4);
			for (const n of [...coordsOf(bStrokeA), ...coordsOf(bFill)]) {
				assert.ok(Number.isFinite(n));
			}
		}
	});

	test("roughShapeStrokeOps handles curved and elbow lines with all 5 tips deterministically", () => {
		for (const routing of ["straight", "curved", "elbow"] as const) {
			for (const tip of ["none", "arrow", "chevron", "dot", "bar"] as const) {
				const params = {
					routing,
					bend: routing === "straight" ? 0 : -65,
					startTip: tip,
					endTip: tip,
				};
				const a = roughShapeStrokeOps(
					"arrow",
					120,
					80,
					10,
					0,
					777,
					params,
					level,
				);
				const b = roughShapeStrokeOps(
					"arrow",
					120,
					80,
					10,
					0,
					777,
					params,
					level,
				);
				assert.deepEqual(a, b);
				assert.ok(a.length >= 2);
				for (const n of coordsOf(a)) {
					assert.ok(Number.isFinite(n));
				}
			}
		}
	});
});
