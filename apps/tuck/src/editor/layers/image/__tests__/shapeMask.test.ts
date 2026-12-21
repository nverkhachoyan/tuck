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

function polygonVertices(ops: readonly PathOp[]): { x: number; y: number }[] {
	const points: { x: number; y: number }[] = [];
	for (const op of ops) {
		if (op.op === "move" || op.op === "line") {
			points.push({ x: op.x, y: op.y });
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

	test("hexagon and star vertices have exact geometry and orientation", () => {
		const hexagon = imageShapeMaskOps("hexagon", 200, 200);
		const hexStart = hexagon[0];
		assert.equal(hexStart.op, "move");
		if (hexStart.op !== "move") throw new Error("expected move");
		assertClose(hexStart.x, 0);
		assertClose(hexStart.y, -100);
		const hexagonVertices = polygonVertices(hexagon);
		assert.equal(hexagonVertices.length, 6);
		const hexBox = bounds(hexagon);
		const hexHalfWidth = (100 * Math.sqrt(3)) / 2;
		assertClose(hexBox.minX, -hexHalfWidth);
		assertClose(hexBox.maxX, hexHalfWidth);
		for (const vertex of hexagonVertices) {
			assertClose(Math.hypot(vertex.x, vertex.y), 100);
		}

		const star = imageShapeMaskOps("star", 200, 200);
		const starStart = star[0];
		assert.equal(starStart.op, "move");
		if (starStart.op !== "move") throw new Error("expected move");
		assertClose(starStart.x, 0);
		assertClose(starStart.y, -100);
		const starVertices = polygonVertices(star);
		assert.equal(starVertices.length, 10);
		starVertices.forEach((vertex, index) => {
			const expectedRadius = index % 2 === 0 ? 100 : 42;
			assertClose(Math.hypot(vertex.x, vertex.y), expectedRadius);
		});
	});

	test("all masks reject every invalid dimension class", () => {
		const invalid: [number, number][] = [
			[0, 100],
			[100, 0],
			[-10, 100],
			[100, -10],
			[-0, 100],
			[Number.NaN, 100],
			[Number.POSITIVE_INFINITY, 100],
			[100, Number.NEGATIVE_INFINITY],
		];
		for (const mask of imageShapeMasks) {
			for (const [width, height] of invalid) {
				assert.deepEqual(
					imageShapeMaskOps(mask, width, height),
					[],
					`${mask} ${width}x${height}`,
				);
			}
			const huge = imageShapeMaskOps(mask, 1e7, 1e7);
			assert.ok(huge.length > 0, mask);
			for (const point of allPoints(huge)) {
				assert.equal(Number.isFinite(point.x), true, mask);
				assert.equal(Number.isFinite(point.y), true, mask);
			}
		}
	});

	test("pill bounds are exact on square and portrait rectangles", () => {
		for (const [width, height] of [
			[200, 200],
			[200, 400],
		]) {
			const ops = imageShapeMaskOps("pill", width, height);
			const box = bounds(ops);
			assertClose(box.minX, -width / 2);
			assertClose(box.maxX, width / 2);
			assertClose(box.minY, -height / 2);
			assertClose(box.maxY, height / 2);
			for (const point of allPoints(ops)) {
				assert.equal(Number.isFinite(point.x), true);
				assert.equal(Number.isFinite(point.y), true);
			}
		}
	});

	test("squircle control points follow anisotropic half extents", () => {
		const hw = 200;
		const hh = 100;
		const ops = imageShapeMaskOps("squircle", hw * 2, hh * 2);
		assert.equal(ops.length, 6);
		assert.deepEqual(ops[0], { op: "move", x: 0, y: -hh });
		const cubics: Extract<PathOp, { op: "cubic" }>[] = [];
		for (const op of ops) {
			if (op.op === "cubic") cubics.push(op);
		}
		assert.equal(cubics.length, 4);
		assertClose(cubics[0].cp1x, hw * 0.88);
		assertClose(cubics[0].cp1y, -hh);
		assertClose(cubics[0].cp2x, hw);
		assertClose(cubics[0].cp2y, -hh * 0.88);
		assertClose(cubics[0].x, hw);
		assertClose(cubics[0].y, 0);
		assertClose(cubics[1].cp1x, hw);
		assertClose(cubics[1].cp1y, hh * 0.88);
		assertClose(cubics[1].cp2x, hw * 0.88);
		assertClose(cubics[1].cp2y, hh);
		assertClose(cubics[1].x, 0);
		assertClose(cubics[1].y, hh);
		assertClose(cubics[2].cp1x, -hw * 0.88);
		assertClose(cubics[2].cp1y, hh);
		assertClose(cubics[2].cp2x, -hw);
		assertClose(cubics[2].cp2y, hh * 0.88);
		assertClose(cubics[2].x, -hw);
		assertClose(cubics[2].y, 0);
		assertClose(cubics[3].cp1x, -hw);
		assertClose(cubics[3].cp1y, -hh * 0.88);
		assertClose(cubics[3].cp2x, -hw * 0.88);
		assertClose(cubics[3].cp2y, -hh);
		assertClose(cubics[3].x, 0);
		assertClose(cubics[3].y, -hh);
	});
});
