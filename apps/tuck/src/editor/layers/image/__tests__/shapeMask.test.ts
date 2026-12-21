/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import type { PathOp } from "../../shape/shapeGeometry";
import {
	IMAGE_SHAPE_MASK_LABELS,
	imageShapeMaskOps,
	imageShapeMasks,
	isImageShapeMask,
} from "../shapeMask";

function allPoints(ops: readonly PathOp[]): { x: number; y: number }[] {
	const points: { x: number; y: number }[] = [];
	for (const op of ops) {
		if (op.op === "move" || op.op === "line") {
			points.push({ x: op.x, y: op.y });
		} else if (op.op === "cubic") {
			points.push(
				{ x: op.cp1x, y: op.cp1y },
				{ x: op.cp2x, y: op.cp2y },
				{ x: op.x, y: op.y },
			);
		}
	}
	return points;
}

function bounds(ops: readonly PathOp[]) {
	const points = allPoints(ops);
	return {
		minX: Math.min(...points.map((point) => point.x)),
		maxX: Math.max(...points.map((point) => point.x)),
		minY: Math.min(...points.map((point) => point.y)),
		maxY: Math.max(...points.map((point) => point.y)),
	};
}

function assertClose(actual: number, expected: number, epsilon = 1e-6) {
	assert.ok(
		Math.abs(actual - expected) <= epsilon,
		`expected ${actual} to be within ${epsilon} of ${expected}`,
	);
}

describe("isImageShapeMask", () => {
	test("accepts every mask name and rejects anything else", () => {
		for (const mask of imageShapeMasks) {
			assert.equal(isImageShapeMask(mask), true);
			assert.ok(IMAGE_SHAPE_MASK_LABELS[mask].length > 0);
		}
		for (const value of ["triangle", "Circle", "", null, undefined, 1, {}]) {
			assert.equal(isImageShapeMask(value), false);
		}
	});
});

describe("imageShapeMaskOps", () => {
	test("every mask produces a closed path of operations", () => {
		for (const mask of imageShapeMasks) {
			const ops = imageShapeMaskOps(mask, 400, 200);
			assert.ok(ops.length >= 4, mask);
			assert.equal(ops[0].op, "move", mask);
			assert.equal(ops[ops.length - 1].op, "close", mask);
		}
	});

	test("circle, diamond, hexagon, and star fit the centered inscribed square", () => {
		for (const mask of ["circle", "diamond", "hexagon", "star"] as const) {
			const box = bounds(imageShapeMaskOps(mask, 400, 200));
			assert.ok(box.minX >= -100 - 1e-6, mask);
			assert.ok(box.maxX <= 100 + 1e-6, mask);
			assert.ok(box.minY >= -100 - 1e-6, mask);
			assert.ok(box.maxY <= 100 + 1e-6, mask);
			assertClose(box.minY, -100, 1e-6);
		}
		for (const mask of ["circle", "diamond"] as const) {
			const box = bounds(imageShapeMaskOps(mask, 400, 200));
			assertClose(box.minX, -100, 1e-6);
			assertClose(box.maxX, 100, 1e-6);
			assertClose(box.minY, -100, 1e-6);
			assertClose(box.maxY, 100, 1e-6);
		}
	});

	test("pill and squircle span the full width and height on non-square rectangles", () => {
		for (const mask of ["pill", "squircle"] as const) {
			const box = bounds(imageShapeMaskOps(mask, 400, 200));
			assertClose(box.minX, -200, 1e-6);
			assertClose(box.maxX, 200, 1e-6);
			assertClose(box.minY, -100, 1e-6);
			assertClose(box.maxY, 100, 1e-6);
		}
	});

	test("circle and pill use cubic curves; polygons use straight edges", () => {
		for (const mask of ["circle", "pill", "squircle"] as const) {
			assert.ok(
				imageShapeMaskOps(mask, 400, 200).some((op) => op.op === "cubic"),
				mask,
			);
		}
		for (const mask of ["diamond", "hexagon", "star"] as const) {
			assert.ok(
				imageShapeMaskOps(mask, 400, 200).every((op) => op.op !== "cubic"),
				mask,
			);
		}
	});

	test("star and hexagon have the expected vertex counts", () => {
		for (const mask of ["diamond", "hexagon", "star"] as const) {
			const ops = imageShapeMaskOps(mask, 400, 400);
			const lines = ops.filter((op) => op.op === "line").length;
			assert.equal(
				lines,
				mask === "diamond" ? 3 : mask === "hexagon" ? 5 : 9,
				mask,
			);
		}
	});

	test("invalid or non-positive dimensions return an empty path", () => {
		for (const [width, height] of [
			[0, 100],
			[100, 0],
			[-10, 100],
			[100, -10],
			[Number.NaN, 100],
			[Number.POSITIVE_INFINITY, 100],
		]) {
			assert.deepEqual(imageShapeMaskOps("circle", width, height), []);
		}
	});
});
