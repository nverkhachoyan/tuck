/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	createBlankDocument,
	createDocumentFromImage,
	type EditorDocument,
} from "../../document/document";
import type { Box } from "../../document/geometry";
import { identityTransform } from "../base";
import type { ImageLayer } from "../image/image";
import type { Layer } from "../layer";
import { setLayerFlag } from "../layerEdits";
import {
	alignLayers,
	countLayoutItems,
	defaultTidyGap,
	distributeLayers,
	fitCanvasToLayers,
	MAX_TIDY_GAP_SHARE,
	tidyLayers,
} from "../layerLayout";
import { createRedactionBox } from "../redaction/redaction";
import {
	connectorPortPoint,
	defaultLayerBox,
	lineEndpoints,
	recomputeBoundLines,
} from "../shape/connectorBindings";
import {
	createShapeLayer,
	type LineShape,
	type ShapeLayer,
} from "../shape/shape";
import type { TextLayer } from "../text/text";
import { addTextLayer } from "../text/textEdits";

// The photo, locked, under an unlocked text layer.
const document = () =>
	addTextLayer(
		createDocumentFromImage("file:///photo.jpg", 4000, 3000, true),
		"Hello",
	);

function stack() {
	let d = document();
	d = addTextLayer(d, "B");
	d = addTextLayer(d, "C");
	d = addTextLayer(d, "D");
	const [, a, b, c, dLayer] = d.layers as [
		ImageLayer,
		TextLayer,
		TextLayer,
		TextLayer,
		TextLayer,
	];
	return { document: d, a, b, c, d: dLayer };
}

describe("alignLayers and distributeLayers", () => {
	const box: Box = { halfWidth: 10, halfHeight: 5 };
	const boxOf = (_layer: Layer) => box;
	// a at (0, 0), b at (100, 40), c at (30, 100), with a 20×10 box each.
	function placed() {
		const { document: start, a, b, c, d } = stack();
		const at: Record<string, [number, number]> = {
			[a.id]: [0, 0],
			[b.id]: [100, 40],
			[c.id]: [30, 100],
		};
		const document = {
			...start,
			layers: start.layers.map((layer) =>
				at[layer.id]
					? {
							...layer,
							transform: {
								...identityTransform,
								x: at[layer.id][0],
								y: at[layer.id][1],
							},
						}
					: layer,
			),
		};
		return { document, a, b, c, d };
	}
	const position = (document: EditorDocument, id: string) => {
		const { x, y } = document.layers.find((layer) => layer.id === id)
			?.transform ?? { x: Number.NaN, y: Number.NaN };
		return [x, y];
	};

	test("aligns each edge and center of the layers' bounds together", () => {
		const { document: start, a, b, c } = placed();
		const ids = [a.id, b.id, c.id];
		const xs = (alignment: "left" | "center" | "right") => {
			const next = alignLayers(start, ids, alignment, boxOf);
			return ids.map((id) => position(next, id)[0]);
		};
		const ys = (alignment: "top" | "middle" | "bottom") => {
			const next = alignLayers(start, ids, alignment, boxOf);
			return ids.map((id) => position(next, id)[1]);
		};
		assert.deepEqual(xs("left"), [0, 0, 0]);
		assert.deepEqual(xs("center"), [50, 50, 50]);
		assert.deepEqual(xs("right"), [100, 100, 100]);
		assert.deepEqual(ys("top"), [0, 0, 0]);
		assert.deepEqual(ys("middle"), [50, 50, 50]);
		assert.deepEqual(ys("bottom"), [100, 100, 100]);
		const left = alignLayers(start, ids, "left", boxOf);
		assert.deepEqual(position(left, b.id), [0, 40]);
	});

	test("measures a rotated layer by its rotated bounds", () => {
		const { document: placedDocument, a, b } = placed();
		const start = {
			...placedDocument,
			layers: placedDocument.layers.map((layer) =>
				layer.id === b.id
					? {
							...layer,
							transform: { ...layer.transform, rotation: Math.PI / 2 },
						}
					: layer,
			),
		};
		const next = alignLayers(start, [a.id, b.id], "left", boxOf);
		// Turned a quarter, b is 10 wide and 20 tall.
		const [bx] = position(next, b.id);
		assert.ok(Math.abs(bx - -5) < 1e-9);
		assert.deepEqual(position(next, a.id), [0, 0]);
	});

	test("leaves locked layers alone", () => {
		const { document: placedDocument, a, b, c } = placed();
		const start = setLayerFlag(placedDocument, a.id, "locked", true);
		const next = alignLayers(start, [a.id, b.id, c.id], "left", boxOf);
		assert.deepEqual(position(next, a.id), [0, 0]);
		assert.deepEqual(position(next, b.id), [30, 40]);
		assert.deepEqual(position(next, c.id), [30, 100]);
		assert.equal(
			distributeLayers(start, [a.id, b.id, c.id], "vertical", boxOf),
			start,
		);
	});

	test("distributes the middle layers between the first and last by center", () => {
		const { document: start, a, b, c } = placed();
		const ids = [a.id, b.id, c.id];
		const across = distributeLayers(start, ids, "horizontal", boxOf);
		assert.deepEqual(position(across, a.id), [0, 0]);
		assert.deepEqual(position(across, c.id), [50, 100]);
		assert.deepEqual(position(across, b.id), [100, 40]);
		const down = distributeLayers(start, ids, "vertical", boxOf);
		assert.deepEqual(position(down, b.id), [100, 50]);
		assert.deepEqual(position(down, c.id), [30, 100]);
	});

	test("spaces overlapping layers with a negative gap", () => {
		const { document: start, a, b, c } = placed();
		const wide = (layer: Layer) =>
			layer.id === c.id ? { halfWidth: 60, halfHeight: 5 } : box;
		const next = distributeLayers(
			start,
			[a.id, b.id, c.id],
			"horizontal",
			wide,
		);
		// Bounds span -10..110 holding 20 + 120 + 20, so each gap is -20.
		assert.deepEqual(position(next, c.id), [50, 100]);
	});

	test("returns the same document when nothing moves", () => {
		const { document: start, a, b, c } = placed();
		const left = alignLayers(start, [a.id, b.id, c.id], "left", boxOf);
		assert.equal(alignLayers(left, [a.id, b.id, c.id], "left", boxOf), left);
		const spaced = distributeLayers(
			start,
			[a.id, b.id, c.id],
			"horizontal",
			boxOf,
		);
		assert.equal(
			distributeLayers(spaced, [a.id, b.id, c.id], "horizontal", boxOf),
			spaced,
		);
		assert.equal(alignLayers(start, [a.id], "left", boxOf), start);
		assert.equal(
			distributeLayers(start, [a.id, b.id], "vertical", boxOf),
			start,
		);
	});
});

function blankWithTexts(
	count: number,
	width = 1000,
	height = 1000,
): EditorDocument {
	let document = createBlankDocument(width, height, null);
	for (let i = 0; i < count; i++) {
		document = addTextLayer(document, `T${i}`);
	}
	return document;
}

function placeAt(
	document: EditorDocument,
	positions: Record<string, [number, number]>,
	rotations: Record<string, number> = {},
): EditorDocument {
	return {
		...document,
		layers: document.layers.map((layer) => {
			const at = positions[layer.id];
			if (!at) return layer;
			return {
				...layer,
				transform: {
					...identityTransform,
					x: at[0],
					y: at[1],
					rotation: rotations[layer.id] ?? 0,
				},
			};
		}),
	};
}

function positionOf(document: EditorDocument, id: string): [number, number] {
	const transform = document.layers.find((layer) => layer.id === id)
		?.transform ?? { x: Number.NaN, y: Number.NaN };
	return [transform.x, transform.y];
}

function assertPoint(
	actual: { x: number; y: number },
	expected: { x: number; y: number },
) {
	assert.ok(Math.abs(actual.x - expected.x) < 1e-6, `x ${actual.x}`);
	assert.ok(Math.abs(actual.y - expected.y) < 1e-6, `y ${actual.y}`);
}

describe("tidyLayers and fitCanvasToLayers", () => {
	const unitBox: Box = { halfWidth: 10, halfHeight: 5 };
	const shapeStyle = { color: "#FF3B30", strokeWidth: 8 };

	function mixedThree() {
		const document = blankWithTexts(3);
		const [a, b, c] = document.layers as [TextLayer, TextLayer, TextLayer];
		const placed = placeAt(document, {
			[a.id]: [300, 100],
			[b.id]: [100, 100],
			[c.id]: [500, 100],
		});
		const sizes: Record<string, Box> = {
			[a.id]: { halfWidth: 50, halfHeight: 25 },
			[b.id]: { halfWidth: 30, halfHeight: 40 },
			[c.id]: { halfWidth: 20, halfHeight: 30 },
		};
		return {
			placed,
			a,
			b,
			c,
			boxOf: (layer: Layer) => sizes[layer.id] ?? unitBox,
		};
	}

	function mixedFour() {
		const document = blankWithTexts(4);
		const [a, b, c, d] = document.layers as [
			TextLayer,
			TextLayer,
			TextLayer,
			TextLayer,
		];
		const placed = placeAt(document, {
			[a.id]: [50, 100],
			[b.id]: [200, 100],
			[c.id]: [350, 100],
			[d.id]: [500, 100],
		});
		const sizes: Record<string, Box> = {
			[a.id]: { halfWidth: 10, halfHeight: 20 },
			[b.id]: { halfWidth: 30, halfHeight: 10 },
			[c.id]: { halfWidth: 20, halfHeight: 30 },
			[d.id]: { halfWidth: 40, halfHeight: 15 },
		};
		return {
			placed,
			a,
			b,
			c,
			d,
			boxOf: (layer: Layer) => sizes[layer.id] ?? unitBox,
		};
	}

	test("defaultTidyGap is 3% of the canvas short side, rounded", () => {
		assert.equal(defaultTidyGap({ width: 1000, height: 800 }), 24);
		assert.equal(defaultTidyGap({ width: 800, height: 1000 }), 24);
		assert.equal(defaultTidyGap({ width: 4000, height: 3000 }), 90);
		assert.equal(MAX_TIDY_GAP_SHARE, 0.25);
	});

	test("tidies a row with cells sized by the largest member and centers each member", () => {
		const { placed, a, b, c, boxOf } = mixedThree();
		const next = tidyLayers(
			placed,
			[a.id, b.id, c.id],
			{ layout: "row", gap: 10, columns: null },
			boxOf,
		);
		// Left-to-right order by x: b (100), a (300), c (500).
		assert.deepEqual(positionOf(next, b.id), [100, 100]);
		assert.deepEqual(positionOf(next, a.id), [190, 100]);
		assert.deepEqual(positionOf(next, c.id), [270, 100]);
		// a and c are centered vertically in the 80-high row; b in column 0.
		const layerAt = (id: string) =>
			next.layers.find((layer) => layer.id === id) as TextLayer;
		const box = (id: string) => boxOf(layerAt(id));
		const aBox = box(a.id);
		const bBox = box(b.id);
		const cBox = box(c.id);
		assert.equal(layerAt(a.id).transform.x - aBox.halfWidth, 140);
		assert.equal(layerAt(a.id).transform.y - aBox.halfHeight, 75);
		assert.equal(layerAt(b.id).transform.x - bBox.halfWidth, 70);
		assert.equal(layerAt(b.id).transform.y - bBox.halfHeight, 60);
		assert.equal(layerAt(c.id).transform.x - cBox.halfWidth, 250);
		assert.equal(layerAt(c.id).transform.y - cBox.halfHeight, 70);
	});

	test("tidies a column stacking ordered members at the shared width", () => {
		const { placed, a, b, c, boxOf } = mixedThree();
		const next = tidyLayers(
			placed,
			[a.id, b.id, c.id],
			{ layout: "column", gap: 10, columns: null },
			boxOf,
		);
		assert.deepEqual(positionOf(next, b.id), [120, 100]);
		assert.deepEqual(positionOf(next, a.id), [120, 175]);
		assert.deepEqual(positionOf(next, c.id), [120, 240]);
	});

	test("tidies a grid with explicit columns", () => {
		const { placed, a, b, c, d, boxOf } = mixedFour();
		const next = tidyLayers(
			placed,
			[a.id, b.id, c.id, d.id],
			{ layout: "grid", gap: 10, columns: 2 },
			boxOf,
		);
		assert.deepEqual(positionOf(next, a.id), [60, 90]);
		assert.deepEqual(positionOf(next, b.id), [130, 90]);
		assert.deepEqual(positionOf(next, c.id), [60, 150]);
		assert.deepEqual(positionOf(next, d.id), [130, 150]);
	});

	test("a grid with null columns picks ceil(sqrt(n)) columns", () => {
		const document = blankWithTexts(5);
		const layers = document.layers as TextLayer[];
		const placed = placeAt(
			document,
			Object.fromEntries(
				layers.map((layer, i) => [layer.id, [i * 100, 100]]),
			) as Record<string, [number, number]>,
		);
		const next = tidyLayers(
			placed,
			layers.map((layer) => layer.id),
			{ layout: "grid", gap: 0, columns: null },
			() => unitBox,
		);
		assert.deepEqual(positionOf(next, layers[0].id), [0, 100]);
		assert.deepEqual(positionOf(next, layers[1].id), [20, 100]);
		assert.deepEqual(positionOf(next, layers[2].id), [40, 100]);
		assert.deepEqual(positionOf(next, layers[3].id), [0, 110]);
		assert.deepEqual(positionOf(next, layers[4].id), [20, 110]);
	});

	test("orders by visual rows banded by half the median height, then x", () => {
		const document = blankWithTexts(4);
		const [a, b, c, d] = document.layers as [
			TextLayer,
			TextLayer,
			TextLayer,
			TextLayer,
		];
		const placed = placeAt(document, {
			[a.id]: [100, 100],
			[b.id]: [50, 105],
			[c.id]: [150, 90],
			[d.id]: [0, 200],
		});
		const tallBox: Box = { halfWidth: 10, halfHeight: 20 };
		const next = tidyLayers(
			placed,
			[a.id, b.id, c.id, d.id],
			{ layout: "row", gap: 0, columns: null },
			() => tallBox,
		);
		// Row 1 holds c, a, b (y 90-105) ordered by x as b, a, c; d is below.
		assert.deepEqual(positionOf(next, b.id), [0, 90]);
		assert.deepEqual(positionOf(next, a.id), [20, 90]);
		assert.deepEqual(positionOf(next, c.id), [40, 90]);
		assert.deepEqual(positionOf(next, d.id), [60, 90]);
	});

	test("keeps document order for identically positioned layers", () => {
		const document = blankWithTexts(3);
		const [a, b, c] = document.layers as [TextLayer, TextLayer, TextLayer];
		const placed = placeAt(document, {
			[a.id]: [100, 100],
			[b.id]: [100, 100],
			[c.id]: [100, 100],
		});
		const next = tidyLayers(
			placed,
			[a.id, b.id, c.id],
			{ layout: "row", gap: 0, columns: null },
			() => unitBox,
		);
		assert.deepEqual(positionOf(next, a.id), [100, 100]);
		assert.deepEqual(positionOf(next, b.id), [120, 100]);
		assert.deepEqual(positionOf(next, c.id), [140, 100]);
	});

	test("keeps the selection's top-left corner in place", () => {
		const document = blankWithTexts(3);
		const [a, b, c] = document.layers as [TextLayer, TextLayer, TextLayer];
		const placed = placeAt(document, {
			[a.id]: [100, 100],
			[b.id]: [200, 150],
			[c.id]: [50, 300],
		});
		const next = tidyLayers(
			placed,
			[a.id, b.id, c.id],
			{ layout: "row", gap: 5, columns: null },
			() => unitBox,
		);
		assert.deepEqual(positionOf(next, a.id), [50, 100]);
		assert.deepEqual(positionOf(next, b.id), [75, 100]);
		assert.deepEqual(positionOf(next, c.id), [100, 100]);
	});

	test("measures a rotated member by its axis-aligned bounds", () => {
		const document = blankWithTexts(2);
		const [a, b] = document.layers as [TextLayer, TextLayer];
		const placed = placeAt(
			document,
			{ [a.id]: [100, 100], [b.id]: [200, 100] },
			{ [b.id]: Math.PI / 2 },
		);
		const next = tidyLayers(
			placed,
			[a.id, b.id],
			{ layout: "row", gap: 10, columns: null },
			() => ({ halfWidth: 10, halfHeight: 5 }),
		);
		// Quarter-turned b is 10 wide and 20 tall, so it sets the row height.
		assert.deepEqual(positionOf(next, a.id), [100, 100]);
		assert.deepEqual(positionOf(next, b.id), [125, 100]);
	});

	test("skips locked members and is a no-op with fewer than two unlocked", () => {
		const document = blankWithTexts(3);
		const [a, b, c] = document.layers as [TextLayer, TextLayer, TextLayer];
		const placed = placeAt(document, {
			[a.id]: [100, 100],
			[b.id]: [200, 100],
			[c.id]: [300, 100],
		});
		const onlyOne = setLayerFlag(
			setLayerFlag(placed, b.id, "locked", true),
			c.id,
			"locked",
			true,
		);
		assert.equal(
			tidyLayers(
				onlyOne,
				[a.id, b.id, c.id],
				{ layout: "row", gap: 10, columns: null },
				() => unitBox,
			),
			onlyOne,
		);

		const oneLocked = setLayerFlag(placed, b.id, "locked", true);
		const next = tidyLayers(
			oneLocked,
			[a.id, b.id, c.id],
			{ layout: "row", gap: 10, columns: null },
			() => unitBox,
		);
		assert.deepEqual(positionOf(next, a.id), [100, 100]);
		assert.deepEqual(positionOf(next, b.id), [200, 100]);
		assert.deepEqual(positionOf(next, c.id), [130, 100]);
	});

	test("clamps the gap to [0, MAX_TIDY_GAP_SHARE * shortSide]", () => {
		const document = blankWithTexts(2, 100, 100);
		const [a, b] = document.layers as [TextLayer, TextLayer];
		const placed = placeAt(document, {
			[a.id]: [100, 100],
			[b.id]: [200, 100],
		});
		const tidy = (gap: number) =>
			tidyLayers(
				placed,
				[a.id, b.id],
				{ layout: "row", gap, columns: null },
				() => unitBox,
			);
		assert.deepEqual(positionOf(tidy(1000), b.id), [145, 100]);
		assert.deepEqual(positionOf(tidy(-5), b.id), [120, 100]);
		assert.deepEqual(positionOf(tidy(Number.NaN), b.id), [120, 100]);
	});

	test("re-syncs bound arrows after tidying their target shapes", () => {
		const a = createShapeLayer(
			"rectangle",
			{ x: 100, y: 100, rotation: 0, width: 100, height: 60 },
			shapeStyle,
		) as ShapeLayer;
		const b = createShapeLayer(
			"rectangle",
			{ x: 400, y: 100, rotation: 0, width: 100, height: 60 },
			shapeStyle,
		) as ShapeLayer;
		const arrow = createShapeLayer(
			"arrow",
			{ x: 250, y: 100, rotation: 0, width: 150, height: 0 },
			{
				...shapeStyle,
				startBinding: { layerId: a.id, anchor: "right" },
				endBinding: { layerId: b.id, anchor: "left" },
			},
		) as ShapeLayer;
		const start = recomputeBoundLines(
			{
				...createBlankDocument(1000, 800, "#ffffff"),
				layers: [a, b, arrow],
			},
			[a.id, b.id],
			defaultLayerBox,
		);
		const next = tidyLayers(
			start,
			[a.id, b.id],
			{ layout: "row", gap: 20, columns: null },
			defaultLayerBox,
		);
		const layerOf = (id: string) =>
			next.layers.find((layer) => layer.id === id) as ShapeLayer;
		const line = layerOf(arrow.id) as LineShape;
		const endpoints = lineEndpoints(line);
		assertPoint(endpoints.start, connectorPortPoint(layerOf(a.id), "right"));
		assertPoint(endpoints.end, connectorPortPoint(layerOf(b.id), "left"));
	});

	test("is idempotent and returns the same document when already tidy", () => {
		const { placed, a, b, c, boxOf } = mixedThree();
		const options = { layout: "row" as const, gap: 10, columns: null };
		const once = tidyLayers(placed, [a.id, b.id, c.id], options, boxOf);
		const twice = tidyLayers(once, [a.id, b.id, c.id], options, boxOf);
		assert.equal(twice, once);
	});

	test("fitCanvasToLayers is a no-op when a framing anchor exists", () => {
		const anchored = createDocumentFromImage(
			"file:///photo.jpg",
			4000,
			3000,
			true,
		);
		assert.equal(
			fitCanvasToLayers(anchored, 10, () => unitBox),
			anchored,
		);
	});

	test("fitCanvasToLayers is a no-op with no visible layers", () => {
		const empty = createBlankDocument(500, 500, null);
		assert.equal(
			fitCanvasToLayers(empty, 10, () => unitBox),
			empty,
		);

		let hidden = blankWithTexts(2);
		for (const layer of hidden.layers) {
			hidden = setLayerFlag(hidden, layer.id, "hidden", true);
		}
		assert.equal(
			fitCanvasToLayers(hidden, 10, () => unitBox),
			hidden,
		);
	});

	test("fits the canvas around visible layers with whole-pixel padding and translates them", () => {
		const document = blankWithTexts(2, 1000, 800);
		const [a, b] = document.layers as [TextLayer, TextLayer];
		const placed = placeAt(document, {
			[a.id]: [100, 200],
			[b.id]: [300, 400],
		});
		const boxOf = () => ({ halfWidth: 20, halfHeight: 10 });
		const next = fitCanvasToLayers(placed, 10.5, boxOf);
		assert.equal(next.width, 262);
		assert.equal(next.height, 242);
		assert.deepEqual(positionOf(next, a.id), [31, 21]);
		assert.deepEqual(positionOf(next, b.id), [231, 221]);
		assert.equal(next.layers.length, placed.layers.length);
		assert.equal(fitCanvasToLayers(next, 10.5, boxOf), next);
	});

	test("fitCanvasToLayers preserves bound arrows", () => {
		const a = createShapeLayer(
			"rectangle",
			{ x: 100, y: 100, rotation: 0, width: 100, height: 60 },
			shapeStyle,
		) as ShapeLayer;
		const b = createShapeLayer(
			"rectangle",
			{ x: 400, y: 100, rotation: 0, width: 100, height: 60 },
			shapeStyle,
		) as ShapeLayer;
		const arrow = createShapeLayer(
			"arrow",
			{ x: 250, y: 100, rotation: 0, width: 150, height: 0 },
			{
				...shapeStyle,
				startBinding: { layerId: a.id, anchor: "right" },
				endBinding: { layerId: b.id, anchor: "left" },
			},
		) as ShapeLayer;
		const start = recomputeBoundLines(
			{
				...createBlankDocument(1000, 800, "#ffffff"),
				layers: [a, b, arrow],
			},
			[a.id, b.id],
			defaultLayerBox,
		);
		const next = fitCanvasToLayers(start, 20, defaultLayerBox);
		assert.equal(next.width, 440);
		assert.equal(next.height, 100);
		const layerOf = (id: string) =>
			next.layers.find((layer) => layer.id === id) as ShapeLayer;
		const endpoints = lineEndpoints(layerOf(arrow.id) as LineShape);
		assertPoint(endpoints.start, connectorPortPoint(layerOf(a.id), "right"));
		assertPoint(endpoints.end, connectorPortPoint(layerOf(b.id), "left"));
	});
});

describe("layouts with redactions and attached lines", () => {
	const style = { color: "#FF3B30", strokeWidth: 8 };
	const tidy = { layout: "column", gap: 20, columns: null } as const;
	const box = (id: string, x: number, y: number, width = 100, height = 60) => ({
		...createShapeLayer(
			"rectangle",
			{ x, y, rotation: 0, width, height },
			style,
		),
		id,
	});
	const redaction = (
		id: string,
		x: number,
		y: number,
		width = 40,
		height = 20,
	) => ({
		...createRedactionBox(
			{ x: x - width / 2, y: y - height / 2, width, height },
			{ type: "solid", color: "#000000" },
		),
		id,
	});
	const line = (
		id: string,
		from: [number, number],
		to: [number, number],
		bindings: Pick<LineShape, "startBinding" | "endBinding">,
	): Layer => ({
		...createShapeLayer(
			"arrow",
			{
				x: (from[0] + to[0]) / 2,
				y: (from[1] + to[1]) / 2,
				rotation: Math.atan2(to[1] - from[1], to[0] - from[0]),
				width: Math.hypot(to[0] - from[0], to[1] - from[1]),
				height: 0,
			},
			style,
		),
		...bindings,
		id,
	});
	const documentOf = (layers: Layer[], grouped?: string[]): EditorDocument => ({
		...createBlankDocument(1000, 800, null),
		layers,
		groups: grouped ? [{ id: "g", name: "Group", layerIds: grouped }] : [],
	});
	const idsOf = (document: EditorDocument) =>
		document.layers.map((layer) => layer.id);
	const shifts = (before: EditorDocument, after: EditorDocument) =>
		Object.fromEntries(
			before.layers.map((layer, index) => {
				const { x, y } = after.layers[index].transform;
				return [
					layer.id,
					[
						Math.round(x - layer.transform.x),
						Math.round(y - layer.transform.y),
					],
				];
			}),
		);
	// The redaction sticks out of the photo on the left.
	const covered = () =>
		documentOf([
			box("photo", 200, 200),
			redaction("cover", 150, 200),
			box("label", 500, 400),
			box("other", 900, 420),
		]);

	test("a redaction moves with what it hides, which alone is measured", () => {
		const start = covered();
		const ids = idsOf(start);
		const tidied = tidyLayers(start, ids, tidy, defaultLayerBox);
		assert.deepEqual(shifts(start, tidied), {
			photo: [0, 0],
			cover: [0, 0],
			label: [-300, -120],
			other: [-700, -60],
		});
		assert.deepEqual(
			shifts(start, alignLayers(start, ids, "right", defaultLayerBox)),
			{ photo: [700, 0], cover: [700, 0], label: [400, 0], other: [0, 0] },
		);
		const first = {
			...start,
			layers: [box("first", 100, 300), ...start.layers],
		};
		assert.deepEqual(
			shifts(
				first,
				distributeLayers(
					first,
					["first", "photo", "cover", "other"],
					"horizontal",
					defaultLayerBox,
				),
			),
			{
				first: [0, 0],
				photo: [300, 0],
				cover: [300, 0],
				label: [0, 0],
				other: [0, 0],
			},
		);
	});

	test("redactions over shared layers keep them all together", () => {
		const start = documentOf([
			box("a", 100, 100),
			box("b", 220, 100),
			box("c", 340, 100),
			redaction("ab", 160, 100),
			redaction("bc", 280, 100),
			box("label", 500, 400),
		]);
		const next = shifts(
			start,
			alignLayers(start, idsOf(start), "bottom", defaultLayerBox),
		);
		for (const id of ["a", "b", "c", "ab", "bc"]) {
			assert.deepEqual(next[id], [0, 300], id);
		}
		assert.equal(countLayoutItems(start, idsOf(start), defaultLayerBox), 2);
	});

	test("a redaction over nothing selected is an item of its own", () => {
		const under = documentOf([
			redaction("below", 200, 200),
			box("photo", 200, 200),
			redaction("lone", 600, 200),
			redaction("over", 610, 210),
		]);
		assert.equal(countLayoutItems(under, idsOf(under), defaultLayerBox), 4);
		const start = covered();
		const pair = {
			...start,
			layers: [...start.layers, redaction("second", 220, 260)],
		};
		assert.deepEqual(
			shifts(
				pair,
				alignLayers(pair, ["cover", "second"], "left", defaultLayerBox),
			).second,
			[-70, 0],
		);
	});

	test("a redaction over only a locked layer stays with it", () => {
		const start = documentOf([
			{ ...box("photo", 200, 200), locked: true },
			redaction("cover", 200, 200),
			box("label", 500, 100),
			box("other", 900, 420),
		]);
		const whole = { ...start, groups: documentOf([], idsOf(start)).groups };
		const unlocked = ["cover", "label", "other"];
		for (const [document, ids] of [
			[start, idsOf(start)],
			[whole, unlocked],
		] as const) {
			const next = alignLayers(document, ids, "right", defaultLayerBox);
			assert.deepEqual(shifts(document, next), {
				photo: [0, 0],
				cover: [0, 0],
				label: [400, 0],
				other: [0, 0],
			});
		}
		assert.equal(countLayoutItems(start, unlocked, defaultLayerBox), 3);
		const both = {
			...whole,
			layers: [
				...whole.layers.slice(0, 1),
				box("note", 220, 200, 40, 20),
				...whole.layers.slice(1),
			],
		};
		const next = shifts(
			both,
			alignLayers(both, ["note", ...unlocked], "right", defaultLayerBox),
		);
		assert.deepEqual(next.cover, next.note);
		assert.notDeepEqual(next.cover, [0, 0]);
		assert.deepEqual(next.photo, [0, 0]);
	});

	test("a photo and its redaction alone have nothing to lay out", () => {
		const start = covered();
		const ids = ["photo", "cover"];
		assert.equal(countLayoutItems(start, ids, defaultLayerBox), 1);
		assert.equal(tidyLayers(start, ids, tidy, defaultLayerBox), start);
		assert.equal(alignLayers(start, ids, "right", defaultLayerBox), start);
	});

	test("locked and hidden redactions of the whole group go along", () => {
		for (const flag of ["locked", "hidden"] as const) {
			const flagged = setLayerFlag(covered(), "cover", flag, true);
			const whole = {
				...flagged,
				groups: documentOf([], idsOf(flagged)).groups,
			};
			// As the Layers list selects it, without the locked and hidden ones.
			const ids = ["photo", "label", "other"];
			const right = shifts(
				whole,
				alignLayers(whole, ids, "right", defaultLayerBox),
			);
			assert.deepEqual(right.cover, right.photo, flag);
			assert.deepEqual(right.cover, [700, 0], flag);
			const loose = shifts(
				flagged,
				alignLayers(flagged, ids, "right", defaultLayerBox),
			);
			assert.deepEqual(loose.cover, [0, 0], flag);
		}
	});

	test("a redaction goes with the group's hidden photo under it", () => {
		const hidden = setLayerFlag(covered(), "photo", "hidden", true);
		const start = { ...hidden, groups: documentOf([], idsOf(hidden)).groups };
		const next = shifts(
			start,
			alignLayers(start, ["cover", "label", "other"], "right", defaultLayerBox),
		);
		assert.deepEqual(next.cover, [700, 0]);
		assert.deepEqual(next.photo, [700, 0]);
	});

	test("a hidden layer of the group that no redaction is on stays", () => {
		const hidden = setLayerFlag(covered(), "other", "hidden", true);
		const start = { ...hidden, groups: documentOf([], idsOf(hidden)).groups };
		assert.deepEqual(
			shifts(
				start,
				alignLayers(
					start,
					["photo", "cover", "label"],
					"bottom",
					defaultLayerBox,
				),
			).other,
			[0, 0],
		);
	});

	test("a line follows what it's attached to and takes no place", () => {
		const start = documentOf([
			box("a", 200, 200),
			box("b", 500, 400),
			line("one", [550, 400], [700, 500], {
				startBinding: { layerId: "b", anchor: "right" },
			}),
			line("two", [250, 200], [450, 400], {
				startBinding: { layerId: "a", anchor: "right" },
				endBinding: { layerId: "b", anchor: "left" },
			}),
		]);
		const next = tidyLayers(start, idsOf(start), tidy, defaultLayerBox);
		const { a, b, one } = shifts(start, next);
		assert.deepEqual(a, [0, 0]);
		assert.deepEqual(b, [-300, -120]);
		assert.deepEqual(one, b);
		const [first, second, attached, between] = next.layers as ShapeLayer[];
		assert.equal((attached as LineShape).startBinding?.layerId, "b");
		const ends = lineEndpoints(between as LineShape);
		assertPoint(ends.start, connectorPortPoint(first, "right"));
		assertPoint(ends.end, connectorPortPoint(second, "left"));
	});

	test("a line attached only to something else is an item of its own", () => {
		const start = documentOf([
			box("a", 200, 200),
			box("b", 500, 400),
			line("one", [550, 400], [700, 500], {
				startBinding: { layerId: "b", anchor: "right" },
			}),
		]);
		assert.equal(countLayoutItems(start, ["a", "one"], defaultLayerBox), 2);
	});

	test("a redaction over a line keeps what the line is attached to with it", () => {
		const start = documentOf([
			box("a", 200, 200),
			box("b", 600, 200),
			line("two", [250, 200], [550, 200], {
				startBinding: { layerId: "a", anchor: "right" },
				endBinding: { layerId: "b", anchor: "left" },
			}),
			redaction("cover", 400, 200),
			box("label", 400, 600),
		]);
		const { a, b, two, cover } = shifts(
			start,
			alignLayers(start, idsOf(start), "bottom", defaultLayerBox),
		);
		assert.deepEqual([a, b, two, cover], Array(4).fill([0, 400]));
	});

	test("layers in line keep their document order whatever their size", () => {
		const start = documentOf([
			box("wide", 114.7, 114.7),
			box("narrow", 114.7, 114.7),
		]);
		// (114.7 − 64.9 + 114.7 + 64.9) / 2 isn't 114.7 in floating point.
		const boxOf = (layer: Layer): Box => ({
			halfWidth: layer.id === "wide" ? 64.9 : 30,
			halfHeight: 20,
		});
		const next = tidyLayers(start, idsOf(start), tidy, boxOf);
		const [wide, narrow] = next.layers;
		assert.ok(wide.transform.y < narrow.transform.y);
	});

	test("asks for each layer's box without padding", () => {
		const start = covered();
		const paddable = (layer: Layer, padding = 0): Box => {
			const { halfWidth, halfHeight } = defaultLayerBox(layer);
			return {
				halfWidth: halfWidth + padding,
				halfHeight: halfHeight + padding,
			};
		};
		assert.deepEqual(
			tidyLayers(start, idsOf(start), tidy, paddable),
			tidyLayers(start, idsOf(start), tidy, defaultLayerBox),
		);
	});
});
