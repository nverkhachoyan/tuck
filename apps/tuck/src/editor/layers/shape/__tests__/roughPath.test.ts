/// <reference types="node" />
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, expect, test } from "@jest/globals";
import { lineBounds } from "../lineGeometry";
import {
	type RoughOp,
	roughClipMargin,
	roughPolygonOps,
	roughShapeFillOps,
	roughShapeStrokeOps,
	roughStrokeWidth,
} from "../roughPath";
import {
	type BoxShapeKind,
	calloutTail,
	type ShapeKind,
	type ShapeParams,
} from "../shape";
import { calloutVisualBounds } from "../shapeGeometry";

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
			const margin = roughClipMargin(shape, halfW, halfH, strokeWidth);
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
			const a = roughShapeFillOps(shape, 100, 60, r, 5, 10, 555);
			const b = roughShapeFillOps(shape, 100, 60, r, 5, 10, 555);
			assert.deepEqual(a, b);
			assert.ok(a.length > 2);
			assert.equal(a[0].op, "move");
			assert.equal(a[a.length - 1].op, "close");
			for (const n of coordsOf(a)) {
				assert.ok(Number.isFinite(n));
			}
		}
		assert.deepEqual(roughShapeFillOps("rectangle", 10, 10, 0, 10, 10, 1), []);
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
			8,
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
			const bFill = roughShapeFillOps("badge", hw, hh, 0, 4, 8, 5150);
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

type StrokeCase = readonly [
	name: string,
	shape: ShapeKind,
	halfWidth: number,
	halfHeight: number,
	cornerRadius: number,
	params: ShapeParams | null,
];

const curved = (tip: "none" | "arrow" | "chevron" | "dot" | "bar") => ({
	routing: "curved" as const,
	bend: -65,
	startTip: tip,
	endTip: tip,
});

const strokeCases: readonly StrokeCase[] = [
	["box", "rectangle", 200, 140, 0, null],
	["rounded box", "rectangle", 200, 140, 48, null],
	["ellipse", "ellipse", 200, 140, 0, null],
	["tiny ellipse", "ellipse", 17, 16, 0, null],
	["triangle", "triangle", 200, 140, 0, null],
	["rounded star", "star", 200, 180, 20, null],
	// Near-round corners keep the tail base under the pixel cap every stroke style has.
	["callout", "callout", 100, 100, 100, { tail: { x: -40, y: 210 } }],
	["round badge", "badge", 90, 90, 0, null],
	["pill badge", "badge", 180, 80, 0, null],
	["straight line", "line", 220, 7, 0, null],
	["straight arrow", "arrow", 220, 35, 0, null],
	["curve", "arrow", 220, 90, 0, curved("none")],
	["arrow tips", "arrow", 220, 90, 0, curved("arrow")],
	["chevron tips", "arrow", 220, 90, 0, curved("chevron")],
	["dot tips", "arrow", 220, 90, 0, curved("dot")],
	["short dot tips", "arrow", 12, 12, 0, curved("dot")],
	["bar tips", "arrow", 220, 90, 0, curved("bar")],
	[
		"elbow",
		"arrow",
		220,
		120,
		0,
		{ routing: "elbow", bend: -140, startTip: "none", endTip: "arrow" },
	],
];

const fillCases: readonly StrokeCase[] = strokeCases
	.filter(([, shape]) => shape !== "line" && shape !== "arrow")
	.concat([["rounded triangle", "triangle", 200, 140, 40, null]]);

function scaledParams(
	params: ShapeParams | null,
	s: number,
): ShapeParams | null {
	if (!params) return null;
	return {
		...params,
		...(params.bend === undefined ? {} : { bend: params.bend * s }),
		...(params.tail === undefined
			? {}
			: { tail: { x: params.tail.x * s, y: params.tail.y * s } }),
	};
}

function strokeOf(
	[, shape, halfWidth, halfHeight, cornerRadius, params]: StrokeCase,
	strokeWidth: number,
	s: number,
	seed: number,
): RoughOp[] {
	return roughShapeStrokeOps(
		shape,
		halfWidth * s,
		halfHeight * s,
		strokeWidth * s,
		cornerRadius * s,
		seed,
		scaledParams(params, s),
		level,
	);
}

function fillOf(
	[, shape, halfWidth, halfHeight, cornerRadius, params]: StrokeCase,
	strokeWidth: number,
	s: number,
	seed: number,
): RoughOp[] {
	return roughShapeFillOps(
		shape as BoxShapeKind,
		halfWidth * s,
		halfHeight * s,
		cornerRadius * s,
		(Math.min(strokeWidth, halfWidth, halfHeight) * s) / 2,
		strokeWidth * s,
		seed,
		scaledParams(params, s),
	);
}

function assertScaledUp(
	small: readonly RoughOp[],
	large: readonly RoughOp[],
	s: number,
	name: string,
): void {
	assert.deepEqual(
		large.map((op) => op.op),
		small.map((op) => op.op),
		name,
	);
	const expected = coordsOf(small);
	const actual = coordsOf(large);
	for (let i = 0; i < expected.length; i++) {
		assert.ok(
			Math.abs(actual[i] - expected[i] * s) < 1e-6,
			`${name}: coordinate ${i} is ${actual[i]}, expected ${expected[i] * s}`,
		);
	}
}

// The points the path draws through: control points overstate a curve's reach.
function drawnPoints(ops: readonly RoughOp[]): [number, number][] {
	const points: [number, number][] = [];
	let x = 0;
	let y = 0;
	for (const op of ops) {
		if (op.op === "close") continue;
		if (op.op === "cubic") {
			for (let i = 1; i <= 32; i++) {
				const t = i / 32;
				const u = 1 - t;
				const at = (a: number, b: number, c: number, d: number) =>
					u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
				points.push([
					at(x, op.cp1x, op.cp2x, op.x),
					at(y, op.cp1y, op.cp2y, op.y),
				]);
			}
		} else {
			points.push([op.x, op.y]);
		}
		x = op.x;
		y = op.y;
	}
	return points;
}

function digest(ops: readonly RoughOp[]): string {
	return createHash("sha256")
		.update(JSON.stringify(ops))
		.digest("hex")
		.slice(0, 16);
}

describe("roughPath on large canvases", () => {
	const scale = 52 / 14;

	test.each(strokeCases)(
		"scales the stroke with its width (%s)",
		(...entry) => {
			for (const seed of [1, 777, 424242]) {
				assertScaledUp(
					strokeOf(entry, 14, 1, seed),
					strokeOf(entry, 14, scale, seed),
					scale,
					entry[0],
				);
			}
		},
	);

	test.each(fillCases)("scales the fill with the stroke (%s)", (...entry) => {
		for (const seed of [1, 777, 424242]) {
			assertScaledUp(
				fillOf(entry, 14, 1, seed),
				fillOf(entry, 14, scale, seed),
				scale,
				entry[0],
			);
		}
	});

	test("leaves strokes of 14 and less as they were", () => {
		const pinned = Object.fromEntries(
			[6, 14].map((width) => [
				width,
				{
					stroke: Object.fromEntries(
						strokeCases.map((entry) => [
							entry[0],
							digest(strokeOf(entry, width, 1, 777)),
						]),
					),
					fill: Object.fromEntries(
						fillCases.map((entry) => [
							entry[0],
							digest(fillOf(entry, width, 1, 777)),
						]),
					),
				},
			]),
		);
		expect(pinned).toMatchInlineSnapshot(`
{
  "14": {
    "fill": {
      "box": "b6becfa18285e0b6",
      "callout": "a95ad2e09d6b5bb4",
      "ellipse": "4409998e9e2ecaa9",
      "pill badge": "762c80e8a9e79a6f",
      "round badge": "e71b060faf55f027",
      "rounded box": "50fda66b8bb4c635",
      "rounded star": "35ddb837cf49c603",
      "rounded triangle": "ff77d64893a4c87f",
      "tiny ellipse": "9f73b03a97c063e9",
      "triangle": "e69bcccc231428d1",
    },
    "stroke": {
      "arrow tips": "f2bd46e859aaf62e",
      "bar tips": "97cf06ef867c9c7a",
      "box": "a37bb52fea873a61",
      "callout": "7c2bf128c9e911b5",
      "chevron tips": "c3b32abbc9c5f6a5",
      "curve": "355d95ecbcc387b7",
      "dot tips": "6c93c75be69593c2",
      "elbow": "bc1e2211052063c9",
      "ellipse": "cc0df44954461a6d",
      "pill badge": "28190274fa151302",
      "round badge": "4af10d4b66437c65",
      "rounded box": "03d5fdcb54214c7e",
      "rounded star": "4d3d9ee5ae4e95d0",
      "short dot tips": "0502c33d5ffdc544",
      "straight arrow": "7b62d906bb20c2e6",
      "straight line": "434cefe0770532fc",
      "tiny ellipse": "35f90669c6618cb2",
      "triangle": "b9cb316bde873cfd",
    },
  },
  "6": {
    "fill": {
      "box": "ced6176d796319a8",
      "callout": "4543445168654660",
      "ellipse": "9b9b11a128e20937",
      "pill badge": "e8b41a3cb6639b6a",
      "round badge": "b74cf86a9ca69ad0",
      "rounded box": "e00d35418f410d73",
      "rounded star": "b3fa098a93fca011",
      "rounded triangle": "423b8fc230c74752",
      "tiny ellipse": "ec32313baef54984",
      "triangle": "11913ded48a56568",
    },
    "stroke": {
      "arrow tips": "814624549c2eaf0a",
      "bar tips": "8589ad4bcc4126d4",
      "box": "8a87f81c1005d149",
      "callout": "a950d25047d9f257",
      "chevron tips": "c4dbe1fa93120d1d",
      "curve": "48b010616f265e4e",
      "dot tips": "65d2a30a58376972",
      "elbow": "ff6d56c6cd427e42",
      "ellipse": "d40ff52f21462dee",
      "pill badge": "bd7b13af572325f2",
      "round badge": "e97ee7263e2adb62",
      "rounded box": "f3f9c40510663955",
      "rounded star": "80f1e50882e6947f",
      "short dot tips": "4fc4462ed63f5e22",
      "straight arrow": "ec915966523ea610",
      "straight line": "f181efef697f08be",
      "tiny ellipse": "43c0831764293c65",
      "triangle": "ce3e3d8f0e7ca04b",
    },
  },
}
`);
	});

	test("keeps a 52px stroke inside roughClipMargin", () => {
		const strokeWidth = 52;
		const half = roughStrokeWidth(strokeWidth) / 2;
		for (const entry of strokeCases) {
			const [name, shape, halfWidth, halfHeight, , params] = entry;
			const s = scale;
			const sized = scaledParams(params, s);
			let box: { minX: number; minY: number; maxX: number; maxY: number };
			if (shape === "callout") {
				box = calloutVisualBounds(
					halfWidth * s,
					halfHeight * s,
					strokeWidth,
					calloutTail(halfWidth * s, halfHeight * s, sized),
				);
			} else {
				const size =
					shape === "line" || shape === "arrow"
						? lineBounds(shape, halfWidth * s, strokeWidth, sized, level)
						: { halfWidth: halfWidth * s, halfHeight: halfHeight * s };
				box = {
					minX: -size.halfWidth,
					minY: -size.halfHeight,
					maxX: size.halfWidth,
					maxY: size.halfHeight,
				};
			}
			const allowed = roughClipMargin(
				shape,
				halfWidth * s,
				halfHeight * s,
				strokeWidth,
			);
			let over = Number.NEGATIVE_INFINITY;
			for (let seed = 0; seed < 500; seed++) {
				const ops = roughShapeStrokeOps(
					shape,
					halfWidth * s,
					halfHeight * s,
					strokeWidth,
					entry[4] * s,
					seed,
					sized,
					level,
				);
				for (const [x, y] of drawnPoints(ops)) {
					over = Math.max(
						over,
						box.minX - (x - half),
						x + half - box.maxX,
						box.minY - (y - half),
						y + half - box.maxY,
					);
				}
			}
			assert.ok(
				over <= allowed,
				`${name} reaches ${over} past its box, margin ${allowed}`,
			);
		}
	});

	test.each([
		["ellipse", 1900, 400],
		["ellipse", 400, 1900],
		["ellipse", 1900, 1900],
		["badge", 1900, 1900],
	] as const)(
		"covers a large %s (%i by %i half size) without overshooting",
		(shape, halfWidth, halfHeight) => {
			for (const strokeWidth of [6, 14, 52]) {
				const allowed = roughClipMargin(
					shape,
					halfWidth,
					halfHeight,
					strokeWidth,
				);
				const half = roughStrokeWidth(strokeWidth) / 2;
				let over = Number.NEGATIVE_INFINITY;
				for (let seed = 0; seed < 2000; seed++) {
					const ops = roughShapeStrokeOps(
						shape,
						halfWidth,
						halfHeight,
						strokeWidth,
						0,
						seed,
						null,
						level,
					);
					for (const [x, y] of drawnPoints(ops)) {
						over = Math.max(
							over,
							Math.abs(x) + half - halfWidth,
							Math.abs(y) + half - halfHeight,
						);
					}
				}
				const reached = `${strokeWidth}px reaches ${over}, margin ${allowed}`;
				assert.ok(over <= allowed, reached);
				// Every random number at its extreme at once is rarer than any seed
				// here. A thick stroke's own margin, which a box gets, is the floor.
				const floor = roughClipMargin("rectangle", 1, 1, strokeWidth);
				assert.ok(allowed <= Math.max(floor, over * 1.75), reached);
			}
		},
	);

	test("keeps the stroke's own margin for every other shape", () => {
		for (const [strokeWidth, margin] of [
			[6, 15],
			[14, 21],
			[52, 77],
		] as const) {
			for (const shape of ["rectangle", "star", "callout", "arrow"] as const) {
				assert.equal(roughClipMargin(shape, 1900, 400, strokeWidth), margin);
			}
			// A pill badge is a rounded box, and a small ellipse stays well inside.
			assert.equal(roughClipMargin("badge", 1900, 400, strokeWidth), margin);
			assert.equal(roughClipMargin("ellipse", 100, 70, strokeWidth), margin);
		}
	});
});
