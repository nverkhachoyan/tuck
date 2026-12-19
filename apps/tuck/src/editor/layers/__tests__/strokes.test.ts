/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { type Point, toDocumentSpace } from "../../document/geometry";
import {
	createDrawingLayer,
	type DrawingLayer,
	type Stroke,
} from "../drawing/drawing";
import { duplicateLayer } from "../layer";
import { createRedactionStrokes } from "../redaction/redaction";
import {
	addStroke,
	createStrokeCaches,
	createStrokePathCache,
	drawingBox,
	hitTestDrawing,
	mirrorStrokes,
	recenterDrawing,
	straightStroke,
	strokeBoxes,
	strokesHitBy,
} from "../strokes";

const pen = (points: number[], width = 10): Stroke & { type: "pen" } => ({
	type: "pen",
	color: "#FF3B30",
	width,
	points,
});

const eraser = (points: number[], width = 10): Stroke => ({
	type: "eraser",
	width,
	points,
});

// Where each of a stroke's points lands in the document.
function documentPoints(layer: DrawingLayer, index: number): Point[] {
	const { points } = layer.strokes[index];
	const result: Point[] = [];
	for (let i = 0; i < points.length; i += 2) {
		const { x, y } = toDocumentSpace(layer.transform, {
			x: points[i],
			y: points[i + 1],
		});
		result.push({ x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 });
	}
	return result;
}

describe("createDrawingLayer", () => {
	test("centers on what the stroke covers, and draws where it was drawn", () => {
		const layer = createDrawingLayer(pen([100, 200, 300, 200]));
		assert.equal(layer.transform.x, 200);
		assert.equal(layer.transform.y, 200);
		assert.deepEqual(layer.strokes[0].points, [-100, 0, 100, 0]);
		assert.deepEqual(documentPoints(layer, 0), [
			{ x: 100, y: 200 },
			{ x: 300, y: 200 },
		]);
	});

	test("its box reaches the stroke's edge, not just its points", () => {
		const layer = createDrawingLayer(pen([100, 200, 300, 200], 20));
		assert.deepEqual(drawingBox(layer), { halfWidth: 110, halfHeight: 10 });
	});

	test("a single point is a dot", () => {
		const layer = createDrawingLayer(pen([50, 60], 8));
		assert.deepEqual(drawingBox(layer), { halfWidth: 4, halfHeight: 4 });
		assert.ok(hitTestDrawing(layer, { x: 3, y: 0 }, 0));
		assert.ok(!hitTestDrawing(layer, { x: 5, y: 0 }, 0));
	});
});

describe("addStroke", () => {
	test("keeps earlier strokes where they were as the box grows", () => {
		const first = createDrawingLayer(pen([0, 0, 100, 0]));
		const layer = addStroke(first, pen([100, 0, 100, 300]));
		assert.deepEqual(documentPoints(layer, 0), [
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
		]);
		assert.deepEqual(documentPoints(layer, 1), [
			{ x: 100, y: 0 },
			{ x: 100, y: 300 },
		]);
		assert.deepEqual(drawingBox(layer), { halfWidth: 55, halfHeight: 155 });
	});

	test("draws where the finger was on a moved, scaled, and turned drawing", () => {
		const drawn = createDrawingLayer(pen([0, 0, 100, 0]));
		const moved: DrawingLayer = {
			...drawn,
			transform: {
				x: 500,
				y: 400,
				scaleX: 2,
				scaleY: 2,
				rotation: Math.PI / 2,
			},
		};
		const layer = addStroke(moved, pen([500, 400, 600, 400], 10));
		assert.deepEqual(documentPoints(layer, 1), [
			{ x: 500, y: 400 },
			{ x: 600, y: 400 },
		]);
		// Drawn at 10 wide on a layer twice the size.
		assert.equal(layer.strokes[1].width, 5);
	});

	test("keeps a pen's tip and color through the move into the layer", () => {
		const drawn = createDrawingLayer(pen([0, 0, 100, 0]));
		const moved = { ...drawn, transform: { ...drawn.transform, x: 300 } };
		const layer = addStroke(moved, {
			...pen([0, 0, 50, 50], 30),
			color: "#34C759",
			tip: "marker",
		});
		assert.deepEqual(
			{ ...layer.strokes[1], points: [] },
			{
				type: "pen",
				color: "#34C759",
				width: 30,
				tip: "marker",
				points: [],
			},
		);
	});

	test("an eraser doesn't move the drawing's middle", () => {
		const drawn = createDrawingLayer(pen([0, 0, 100, 0]));
		const layer = addStroke(drawn, eraser([100, 0, 900, 900], 40));
		assert.deepEqual(layer.transform, drawn.transform);
		assert.equal(layer.strokes[0], drawn.strokes[0]);
		assert.deepEqual(drawingBox(layer), drawingBox(drawn));
	});
});

describe("recenterDrawing", () => {
	test("leaves a drawing that's already centered as it is", () => {
		const layer = createDrawingLayer(pen([0, 0, 100, 50]));
		assert.equal(recenterDrawing(layer), layer);
	});

	function fakePathCache() {
		const built: number[][] = [];
		const offsets: { from: number[]; dx: number; dy: number }[] = [];
		const pathFor = createStrokePathCache<number[]>(
			(points) => {
				built.push(points);
				return [...points];
			},
			(path, dx, dy) => {
				offsets.push({ from: path, dx, dy });
				return path.map(
					(value, index) =>
						Math.round((value + (index % 2 === 0 ? dx : dy)) * 100) / 100,
				);
			},
		);
		return { pathFor, built, offsets };
	}

	test("records the exact shift so cached paths translate instead of rebuilding, and preserves undo", () => {
		const { pathFor, built, offsets } = fakePathCache();
		const first = createDrawingLayer(pen([0, 0, 100, 0]));
		const p0 = pathFor(first.strokes[0]);
		assert.equal(built.length, 1);
		assert.deepEqual(p0, [-50, 0, 50, 0]);

		// Adding a stroke to the right moves centerX by +50, centerY by 0.
		const second = addStroke(first, pen([100, 0, 200, 0]));
		const p0Shifted = pathFor(second.strokes[0]);
		const p1 = pathFor(second.strokes[1]);

		assert.equal(built.length, 2);
		assert.equal(offsets.length, 1);
		assert.equal(offsets[0].from, p0);
		assert.ok(Object.is(offsets[0].dx, -50));
		assert.ok(Object.is(offsets[0].dy, 0));
		assert.deepEqual(p0Shifted, second.strokes[0].points);
		assert.deepEqual(p1, second.strokes[1].points);

		// Undo returns to `first`: direct cache hit with original path untouched.
		assert.equal(pathFor(first.strokes[0]), p0);
		assert.deepEqual(p0, [-50, 0, 50, 0]);
		assert.equal(built.length, 2);
		assert.equal(offsets.length, 1);
	});

	test("records no shift when the center does not move", () => {
		const { pathFor, built, offsets } = fakePathCache();
		const first = createDrawingLayer(pen([0, 0, 100, 0]));
		const p0 = pathFor(first.strokes[0]);

		const same = recenterDrawing(first);
		assert.equal(pathFor(same.strokes[0]), p0);

		const erased = addStroke(first, eraser([20, -10, 80, 10]));
		assert.equal(pathFor(erased.strokes[0]), p0);
		assert.equal(built.length, 1);
		assert.equal(offsets.length, 0);
	});

	test("consumes the shift entry on first lookup so rendered strokes do not retain predecessors", () => {
		const firstCache = fakePathCache();
		const first = createDrawingLayer(pen([0, 0, 100, 0]));
		firstCache.pathFor(first.strokes[0]);

		const second = addStroke(first, pen([100, 0, 200, 0]));
		firstCache.pathFor(second.strokes[0]);
		assert.equal(firstCache.offsets.length, 1);

		// A fresh cache with `first` primed sees no remaining shift entry for `second`.
		const secondCache = fakePathCache();
		secondCache.pathFor(first.strokes[0]);
		secondCache.pathFor(second.strokes[0]);
		assert.equal(secondCache.offsets.length, 0);
		assert.equal(secondCache.built.length, 2);
	});

	test("collapses consecutive unrendered recenterings and reuses directly on zero net shift", () => {
		const { pathFor, built, offsets } = fakePathCache();
		const first = createDrawingLayer(pen([0, 0, 100, 0]));
		const p0 = pathFor(first.strokes[0]);

		// Two recenterings before `pathFor` is called on the intermediate layer.
		const second = addStroke(first, pen([100, 0, 200, 0]));
		const third = addStroke(second, pen([200, 0, 300, 0]));
		const p0AtThird = pathFor(third.strokes[0]);
		assert.equal(built.length, 1);
		assert.equal(offsets.length, 1);
		assert.equal(offsets[0].from, p0);
		assert.deepEqual(
			{ dx: offsets[0].dx, dy: offsets[0].dy },
			{ dx: -100, dy: 0 },
		);
		assert.deepEqual(p0AtThird, third.strokes[0].points);

		// Unrendered shift right then back to the original center cancels to (0, 0).
		const shiftedOut = addStroke(first, pen([100, 0, 200, 0]));
		const shiftedBack = recenterDrawing({
			...shiftedOut,
			strokes: [shiftedOut.strokes[0]],
		});
		const p0Back = pathFor(shiftedBack.strokes[0]);
		assert.equal(p0Back, p0);
		assert.equal(built.length, 1);
		assert.equal(offsets.length, 1);
	});

	test("reuses cached paths across restyled wrappers and brushed redactions", () => {
		const { pathFor, built, offsets } = fakePathCache();
		const first = createDrawingLayer(pen([0, 0, 100, 0]));
		const p0 = pathFor(first.strokes[0]);

		// Restyling wraps the same `points` array in a new stroke object.
		const restyled = { ...first.strokes[0], color: "#007AFF" };
		assert.equal(pathFor(restyled), p0);
		assert.equal(built.length, 1);
		assert.equal(offsets.length, 0);

		// Brushed redactions go through `addStroke` -> `recenterDrawing` too.
		const redaction = createRedactionStrokes(
			{ type: "pen", width: 20, points: [0, 0, 100, 0] },
			{ type: "solid", color: "#000000" },
		);
		const r0 = pathFor(redaction.strokes[0]);
		const wider = addStroke(redaction, {
			type: "pen",
			width: 20,
			points: [100, 0, 200, 0],
		});
		const r0Shifted = pathFor(wider.strokes[0]);
		assert.equal(built.length, 2);
		assert.equal(offsets.length, 1);
		assert.equal(offsets[0].from, r0);
		assert.deepEqual(r0Shifted, wider.strokes[0].points);
	});

	test("builds each stroke only once over 200 rightward recentering landings", () => {
		const { pathFor, built, offsets } = fakePathCache();
		let layer = createDrawingLayer(pen([0, 0, 20, 0]));
		for (const stroke of layer.strokes) pathFor(stroke);

		for (let i = 1; i < 200; i++) {
			const x = i * 20;
			layer = addStroke(layer, pen([x, 0, x + 20, 0]));
			for (const stroke of layer.strokes) pathFor(stroke);
		}

		assert.equal(built.length, 200);
		assert.equal(offsets.length, (199 * 200) / 2);
		for (const stroke of layer.strokes) {
			assert.deepEqual(pathFor(stroke), stroke.points);
		}
	});

	test("caches rounded-end outlines across recenterings, width changes, and undo", () => {
		const builtPaths: number[][] = [];
		const builtOutlines: { path: number[]; width: number }[] = [];
		const offsetOutlines: { dx: number; dy: number }[] = [];
		const shiftPoints = (pts: number[], dx: number, dy: number) =>
			pts.map(
				(value, index) =>
					Math.round((value + (index % 2 === 0 ? dx : dy)) * 100) / 100,
			);
		const { pathFor, outlineFor } = createStrokeCaches<
			number[],
			{ points: number[]; width: number }
		>(
			(points) => {
				builtPaths.push(points);
				return [...points];
			},
			shiftPoints,
			(path, { width }) => {
				builtOutlines.push({ path, width });
				return { points: [...path], width };
			},
			(outline, dx, dy) => {
				offsetOutlines.push({ dx, dy });
				return {
					points: shiftPoints(outline.points, dx, dy),
					width: outline.width,
				};
			},
		);

		let layer = createDrawingLayer(pen([0, 0, 20, 0], 10));
		pathFor(layer.strokes[0]);
		const firstOutline = outlineFor(layer.strokes[0]);
		assert.equal(builtOutlines.length, 1);

		// Landing 199 more rightward strokes recenters each time but outlines only the new stroke.
		for (let i = 1; i < 200; i++) {
			const x = i * 20;
			layer = addStroke(layer, pen([x, 0, x + 20, 0], 10));
			for (const stroke of layer.strokes) {
				pathFor(stroke);
				outlineFor(stroke);
			}
		}
		assert.equal(builtPaths.length, 200);
		assert.equal(builtOutlines.length, 200);
		assert.equal(offsetOutlines.length, (199 * 200) / 2);
		for (const stroke of layer.strokes) {
			assert.deepEqual(outlineFor(stroke), {
				points: stroke.points,
				width: 10,
			});
		}

		// Restyling width keeps `points`, builds a new outline, and undo reuses the old one.
		const wider = { ...layer.strokes[0], width: 24 };
		const oldOutline = outlineFor(layer.strokes[0]);
		const widerOutline = outlineFor(wider);
		assert.equal(builtOutlines.length, 201);
		assert.equal(widerOutline?.width, 24);
		assert.equal(outlineFor(layer.strokes[0]), oldOutline);
		assert.equal(builtOutlines.length, 201);
		assert.notEqual(firstOutline, null);
	});
});

describe("widths", () => {
	const widths = [60, 100];
	const tapered = (points: number[]) => ({ ...pen(points), widths });

	test("stay a stroke's own as its drawing grows, shrinks and is copied", () => {
		const first = createDrawingLayer(tapered([0, 0, 100, 0]));
		const scaled = {
			...first,
			transform: { ...first.transform, scaleX: 2, scaleY: 2 },
		};
		const grown = addStroke(scaled, tapered([200, 50, 400, 90]));
		assert.deepEqual(
			grown.strokes.map((stroke) => stroke.widths),
			[widths, widths],
		);
		assert.equal(grown.strokes[1].width, 5);
		const shrunk = recenterDrawing({ ...grown, strokes: [grown.strokes[1]] });
		assert.deepEqual(shrunk.strokes[0].widths, widths);
		const copy = duplicateLayer(grown) as DrawingLayer;
		assert.deepEqual(copy.strokes[0].widths, widths);
	});

	test("stay with their points in a mirrored stroke", () => {
		const stroke = tapered([-50, 0, 50, 10]);
		assert.deepEqual(mirrorStrokes([stroke]), [
			{ ...stroke, points: [50, 0, -50, 10] },
		]);
		assert.deepEqual(mirrorStrokes([stroke], "vertical"), [
			{ ...stroke, points: [-50, 0, 50, -10] },
		]);
		// Negating zero does not produce -0.
		assert.equal(
			Object.is(mirrorStrokes([stroke], "vertical")[0].points[1], 0),
			true,
		);
	});

	test("each have an outline of their own for the same points", () => {
		const built: (number[] | null)[] = [];
		const { outlineFor } = createStrokeCaches<number[], object>(
			(points) => points,
			(path) => path,
			(_path, _stroke, each) => {
				built.push(each);
				return {};
			},
			(outline) => outline,
		);
		const stroke = pen([0, 0, 100, 0]);
		const even = outlineFor(stroke);
		const varied = outlineFor(stroke, widths);
		const other = outlineFor(stroke, [80, 80]);
		assert.equal(new Set([even, varied, other]).size, 3);
		assert.equal(outlineFor(stroke), even);
		assert.equal(outlineFor(stroke, widths), varied);
		assert.deepEqual(built, [null, widths, [80, 80]]);
	});
});

describe("hitTestDrawing", () => {
	// A square outline, 200 across, drawn 10 wide around the origin.
	const square = createDrawingLayer(
		pen([-100, -100, 100, -100, 100, 100, -100, 100, -100, -100]),
	);

	test("hits along the line, within the padding", () => {
		assert.ok(hitTestDrawing(square, { x: 0, y: -100 }, 0));
		assert.ok(hitTestDrawing(square, { x: 0, y: -94 }, 2));
		assert.ok(!hitTestDrawing(square, { x: 0, y: -90 }, 2));
	});

	test("misses inside a shape drawn around something", () => {
		assert.ok(!hitTestDrawing(square, { x: 0, y: 0 }, 14));
	});

	test("ignores what the eraser drew", () => {
		const layer = addStroke(square, eraser([0, 0, 50, 50]));
		assert.ok(!hitTestDrawing(layer, { x: 25, y: 25 }, 0));
	});

	// The top side erased from x -30 to 30, by an eraser narrower than the
	// tap's padding.
	const gap = addStroke(square, eraser([-30, -100, 30, -100], 20));

	test("misses ink that was erased, even with a padding wider than the eraser", () => {
		assert.ok(!hitTestDrawing(gap, { x: 0, y: -100 }, 14));
		assert.ok(!hitTestDrawing(gap, { x: 0, y: -90 }, 14));
	});

	test("hits the ink left beside an erased gap", () => {
		assert.ok(hitTestDrawing(gap, { x: 25, y: -100 }, 14));
		assert.ok(!hitTestDrawing(gap, { x: 25, y: -100 }, 0));
		assert.ok(hitTestDrawing(gap, { x: -100, y: 0 }, 0));
	});

	test("hits a pen drawn over ink an earlier eraser cleared", () => {
		const redrawn = addStroke(gap, pen([-30, -100, 30, -100]));
		assert.ok(hitTestDrawing(redrawn, { x: 0, y: -100 }, 14));
	});
});

describe("straightStroke", () => {
	test("is the line from the first point to the last", () => {
		assert.deepEqual(
			straightStroke([0, 0, 20, 40, 30, 10, 80, 50]),
			[0, 0, 80, 50],
		);
	});

	test("snaps to level within 5 degrees, and keeps a steeper line", () => {
		assert.deepEqual(straightStroke([0, 0, 40, 10, 100, 8]), [0, 0, 100, 0]);
		assert.deepEqual(straightStroke([0, 0, -100, 4]), [0, 0, -100, 0]);
		assert.deepEqual(straightStroke([0, 0, 100, 10]), [0, 0, 100, 10]);
	});

	test("snaps to upright within 5 degrees, up or down", () => {
		assert.deepEqual(straightStroke([0, 0, 10, 40, 8, 100]), [0, 0, 0, 100]);
		assert.deepEqual(straightStroke([0, 0, -4, -100]), [0, 0, 0, -100]);
		assert.deepEqual(straightStroke([0, 0, 10, 100]), [0, 0, 10, 100]);
		assert.deepEqual(straightStroke([0, 0, 0, 100]), [0, 0, 0, 100]);
	});

	test("leaves a dot alone", () => {
		assert.deepEqual(straightStroke([4, 6]), [4, 6]);
		assert.deepEqual(straightStroke([]), []);
	});
});

describe("duplicateLayer", () => {
	test("offsets a drawing by a tenth of its longer side", () => {
		const line = createDrawingLayer(pen([0, 0, 190, 0]));
		const copy = duplicateLayer(line);
		assert.notEqual(copy.id, line.id);
		assert.equal(copy.transform.x - line.transform.x, 20);
		assert.equal(copy.transform.y - line.transform.y, 20);
		assert.equal(copy.strokes, line.strokes);
	});
});

describe("strokesHitBy", () => {
	const still = { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 };

	test("names the strokes a path crosses, and not the rest", () => {
		const strokes = [pen([0, 0, 100, 0]), pen([0, 50, 100, 50])];
		assert.deepEqual(strokesHitBy(strokes, still, [50, -20, 50, 20], 5), [0]);
		assert.deepEqual(
			strokesHitBy(strokes, still, [50, -20, 50, 70], 5).sort(),
			[0, 1],
		);
		assert.deepEqual(strokesHitBy(strokes, still, [50, 20, 50, 30], 5), []);
	});

	test("names a stroke an eraser cut in two from either half, but not where it's erased", () => {
		const strokes = [pen([0, 0, 100, 0]), eraser([50, -20, 50, 20], 20)];
		assert.deepEqual(strokesHitBy(strokes, still, [20, -10, 20, 10], 2), [0]);
		assert.deepEqual(strokesHitBy(strokes, still, [80, -10, 80, 10], 2), [0]);
		assert.deepEqual(strokesHitBy(strokes, still, [50, -10, 50, 10], 1), []);
	});

	test("a tap takes a dot under it", () => {
		const strokes = [pen([30, 30])];
		assert.deepEqual(strokesHitBy(strokes, still, [33, 30], 5), [0]);
		assert.deepEqual(strokesHitBy(strokes, still, [60, 30], 5), []);
	});

	test("follows the layer's transform", () => {
		const moved = { ...still, x: 200, scaleX: 2, scaleY: 2 };
		const strokes = [pen([0, 0, 50, 0])];
		// The line runs from x 200 to 300 in the document.
		assert.deepEqual(strokesHitBy(strokes, moved, [280, -10, 280, 10], 4), [0]);
		assert.deepEqual(strokesHitBy(strokes, moved, [320, -10, 320, 10], 4), []);
	});

	test("names the same strokes with boxes as without", () => {
		// A small linear congruential generator, so a failure repeats.
		let seed = 7;
		const random = () => {
			seed = (seed * 1103515245 + 12345) % 2147483648;
			return seed / 2147483648;
		};
		const line = (count: number) =>
			Array.from({ length: count * 2 }, () => Math.round(random() * 400) - 200);
		let hits = 0;
		for (let run = 0; run < 200; run++) {
			const strokes = Array.from({ length: 12 }, () =>
				random() < 0.25
					? eraser(line(1 + Math.floor(random() * 4)), 5 + random() * 30)
					: pen(line(1 + Math.floor(random() * 6)), 1 + random() * 20),
			);
			const scale = 0.5 + random() * 2;
			const transform = {
				x: random() * 100,
				y: random() * 100,
				rotation: random() * Math.PI,
				scaleX: scale,
				scaleY: scale,
			};
			const boxes = strokeBoxes(strokes);
			const tap = line(1);
			const swipe = line(2 + Math.floor(random() * 4));
			const reach = 2 + random() * 12;
			for (const points of [tap, swipe]) {
				const hit = strokesHitBy(strokes, transform, points, reach);
				assert.deepEqual(
					strokesHitBy(strokes, transform, points, reach, boxes),
					hit,
				);
				hits += hit.length;
			}
		}
		assert.ok(hits > 100);
	});
});
