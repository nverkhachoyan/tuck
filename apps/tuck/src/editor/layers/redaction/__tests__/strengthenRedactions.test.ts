/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { layerBounds } from "../../../canvas/selection/layerBounds";
import {
	createBlankDocument,
	type EditorDocument,
	findLayer,
} from "../../../document/document";
import type { GroupTransformChange } from "../../../document/geometry";
import { identityTransform } from "../../base";
import { createDrawingLayer } from "../../drawing/drawing";
import { createImageLayer, type ImageLayer } from "../../image/image";
import { cropImage } from "../../image/imageEdits";
import type { Layer } from "../../layer";
import { resizeBox, transformLayer, transformLayers } from "../../layerEdits";
import { createShapeLayer } from "../../shape/shape";
import {
	BLUR_FLOOR_CAPS,
	BLUR_FLOOR_FACTORS,
	createRedactionBox,
	createRedactionStrokes,
	effectSize,
	PIXEL_FLOOR_CAPS,
	PIXEL_FLOOR_FACTORS,
	type RedactionEffect,
	type RedactionLayer,
} from "../redaction";
import { strengthenRedactions } from "../redactionEdits";

const blur: RedactionEffect = { type: "blur", radius: 8 };
const pixels: RedactionEffect = { type: "pixelate", size: 20 };
const blank = createBlankDocument(1000, 1000, "#ffffff");
// 400 × 400 drawn at 0.25, so 100 × 100 in the middle of the canvas.
const photo: ImageLayer = {
	...createImageLayer(blank, "file:///p.png", 400, 400, true),
	id: "photo",
	transform: {
		...identityTransform,
		x: 500,
		y: 500,
		scaleX: 0.25,
		scaleY: 0.25,
	},
};
const boxAt = (
	x: number,
	y: number,
	effect: RedactionEffect = blur,
): RedactionLayer => ({
	...createRedactionBox({ x, y, width: 100, height: 100 }, effect),
	id: "redaction",
});
const box = boxAt(450, 450);
const documentOf = (...layers: Layer[]): EditorDocument => ({
	...blank,
	layers,
});
const scaled = (layer: Layer, x: number, y = x) => ({
	...layer.transform,
	scaleX: layer.transform.scaleX * x,
	scaleY: layer.transform.scaleY * y,
});
const enlarge = (document: EditorDocument, x: number, y = x) =>
	transformLayer(document, photo.id, scaled(photo, x, y), layerBounds);
const change = (scale: number): GroupTransformChange => ({
	pivot: { x: 500, y: 500 },
	dx: 0,
	dy: 0,
	scale,
	rotation: 0,
});
const redactionIn = (document: EditorDocument, id = "redaction") => {
	const layer = findLayer(document, id);
	assert.ok(layer?.type === "redaction");
	return layer;
};
const sizeIn = (document: EditorDocument, id?: string) =>
	effectSize(redactionIn(document, id).effect);

describe("a layer enlarged without the redaction over it", () => {
	test.each<[string, RedactionLayer, number]>([
		["a blurred box", box, 32],
		["a pixelated box", boxAt(450, 450, pixels), 80],
		[
			"a brushed redaction",
			{
				...createRedactionStrokes(
					{ type: "pen", width: 40, points: [470, 500, 530, 500] },
					blur,
				),
				id: "redaction",
			},
			32,
		],
		[
			"a selection's redaction",
			{ ...box, shape: "mask", mask: "mask.png" } as RedactionLayer,
			32,
		],
		["a locked one", { ...box, locked: true }, 32],
		["a hidden one", { ...box, hidden: true }, 32],
	])("makes %s as much stronger, where it is", (_, redaction, size) => {
		const next = enlarge(documentOf(photo, redaction), 4);
		const grown = redactionIn(next);
		assert.equal(effectSize(grown.effect), size);
		assert.deepEqual({ ...grown, effect: redaction.effect }, redaction);
	});

	test("takes the axis that stretched most", () => {
		assert.equal(sizeIn(enlarge(documentOf(photo, box), 3, 1)), 24);
		assert.equal(sizeIn(enlarge(documentOf(photo, box), 0.5, 2)), 16);
	});

	test.each<[string, EditorDocument, number]>([
		["shrunk", documentOf(photo, box), 0.5],
		["under no part of it", documentOf(photo, boxAt(700, 700)), 4],
		// It reaches the redaction only once it's larger.
		["not yet under it", documentOf(photo, boxAt(560, 450)), 4],
		["above it", documentOf(box, photo), 4],
		[
			"under a solid one",
			documentOf(photo, boxAt(450, 450, { type: "solid", color: "#000000" })),
			4,
		],
	])("leaves the redaction alone when it's %s", (_, document, scale) => {
		assert.equal(redactionIn(enlarge(document, scale)), redactionIn(document));
	});

	test("goes by what was covered before it moved away", () => {
		const next = transformLayer(
			documentOf(photo, box),
			photo.id,
			{ ...scaled(photo, 4), x: 900, y: 900 },
			layerBounds,
		);
		assert.equal(sizeIn(next), 32);
	});

	test.each([
		["left out of the selection", box, [photo.id]],
		[
			"selected with it",
			{ ...box, effect: { type: "blur" as const, radius: 32 } },
			[photo.id, "redaction"],
		],
		[
			"locked in the selection",
			{ ...box, locked: true, effect: { type: "blur" as const, radius: 32 } },
			[photo.id, "redaction"],
		],
	])("strengthens a redaction %s once", (_, redaction, ids) => {
		const next = transformLayers(
			documentOf(photo, redaction),
			ids,
			change(4),
			layerBounds,
		);
		assert.equal(sizeIn(next), effectSize(redaction.effect) * 4);
	});

	test("keeps the size a selected redaction was scaled to", () => {
		const skewed: ImageLayer = {
			...photo,
			transform: { ...photo.transform, scaleX: 0.3, scaleY: 0.3 },
		};
		const floored = {
			...box,
			effect: { type: "blur" as const, radius: 32 },
		};
		const next = transformLayers(
			documentOf(skewed, floored),
			[skewed.id, floored.id],
			change(1.1),
			layerBounds,
		);
		assert.equal(sizeIn(next), 32 * 1.1);
	});

	test("takes the most any one layer under it grew, not the product", () => {
		const under = (id: string): Layer => ({ ...photo, id });
		const before = documentOf(under("a"), under("b"), box);
		const after = documentOf(
			{ ...under("a"), transform: scaled(photo, 2) },
			{ ...under("b"), transform: scaled(photo, 3) },
			box,
		);
		assert.equal(sizeIn(strengthenRedactions(before, after, layerBounds)), 24);
	});

	test("doesn't count a redaction as something that grew", () => {
		const marked = {
			...createRedactionStrokes(
				{ type: "pen", width: 40, points: [470, 500, 530, 500] },
				blur,
			),
			id: "under",
		};
		const next = transformLayers(
			documentOf(marked, box),
			[marked.id],
			change(4),
			layerBounds,
		);
		assert.equal(sizeIn(next), 8);
	});

	test("counts a drawing, and not a shape that takes the scale into its box", () => {
		const drawing = createDrawingLayer({
			type: "pen",
			color: "#000000",
			width: 4,
			points: [470, 500, 530, 500],
		});
		const shape = createShapeLayer(
			"rectangle",
			{ x: 500, y: 500, width: 80, height: 80, rotation: 0 },
			{ color: "#000000", strokeWidth: 4 },
		);
		const over = (under: Layer) =>
			sizeIn(
				transformLayers(
					documentOf(under, box),
					[under.id],
					change(4),
					layerBounds,
				),
			);
		assert.equal(over(drawing), 32);
		assert.equal(over(shape), 8);
	});

	test("counts a photo zoomed inside its own crop", () => {
		const crop = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 };
		const next = cropImage(
			documentOf(photo, box),
			photo.id,
			crop,
			{ x: 500, y: 500, scaleX: 0.5, scaleY: 0.5 },
			layerBounds,
		);
		assert.equal(sizeIn(next), 16);
	});

	test("stays stronger through shrinking and enlarging again", () => {
		let document = enlarge(documentOf(photo, box), 2);
		for (const [scale, size] of [
			[0.25, 16],
			[0.5, 32],
		]) {
			document = transformLayer(
				document,
				photo.id,
				{ ...photo.transform, scaleX: scale, scaleY: scale },
				layerBounds,
			);
			assert.equal(sizeIn(document), size);
		}
	});
});

describe("a blurred redaction resized larger on its own", () => {
	const screen = createBlankDocument(1600, 1000, "#ffffff");
	const docWith = (...layers: Layer[]): EditorDocument => ({
		...screen,
		layers,
	});
	const makeBox = (
		width: number,
		height: number,
		radius: number,
		transform = { ...identityTransform, x: 500, y: 500 },
	): RedactionLayer => ({
		...createRedactionBox(
			{ x: 0, y: 0, width, height },
			{ type: "blur", radius },
		),
		id: "redaction",
		transform,
	});

	test("strengthens Light, Medium, and Strong distinctly as a box grows", () => {
		for (const [strength, startRadius] of [
			[0, 8],
			[1, 16],
			[2, 30],
		] as const) {
			const start = makeBox(200, 20, startRadius);
			const stretched = resizeBox(
				docWith(start),
				start.id,
				start.transform,
				400,
				200,
				layerBounds,
			);
			assert.equal(
				sizeIn(stretched),
				Math.min(BLUR_FLOOR_CAPS[strength], BLUR_FLOOR_FACTORS[strength] * 200),
			);
		}
	});

	test("caps each strength separately when stretched very large", () => {
		for (const [strength, startRadius] of [
			[0, 8],
			[1, 16],
			[2, 30],
		] as const) {
			const start = makeBox(200, 20, startRadius);
			const huge = resizeBox(
				docWith(start),
				start.id,
				start.transform,
				1200,
				900,
				layerBounds,
			);
			assert.equal(sizeIn(huge), BLUR_FLOOR_CAPS[strength]);
		}
	});

	test("leaves an old saved radius untouched on move, rotate, shrink, or widening only the long side", () => {
		const saved = makeBox(300, 80, 16);
		const moved = transformLayer(
			docWith(saved),
			saved.id,
			{ ...saved.transform, x: 700, y: 600, rotation: Math.PI / 4 },
			layerBounds,
		);
		assert.equal(sizeIn(moved), 16);

		const shrunk = resizeBox(
			docWith(saved),
			saved.id,
			saved.transform,
			300,
			50,
			layerBounds,
		);
		assert.equal(sizeIn(shrunk), 16);

		const widened = resizeBox(
			docWith(saved),
			saved.id,
			saved.transform,
			600,
			80,
			layerBounds,
		);
		assert.equal(sizeIn(widened), 16);
	});

	test("strengthens an old saved box when explicitly enlarged, alone or in a group", () => {
		const saved = makeBox(300, 80, 16);
		const enlarged = resizeBox(
			docWith(saved),
			saved.id,
			saved.transform,
			300,
			160,
			layerBounds,
		);
		assert.equal(sizeIn(enlarged), BLUR_FLOOR_FACTORS[0] * 160);

		const grouped = transformLayers(
			docWith(saved),
			[saved.id],
			{ pivot: { x: 500, y: 500 }, dx: 0, dy: 0, scale: 2, rotation: 0 },
			layerBounds,
		);
		assert.equal(sizeIn(grouped), BLUR_FLOOR_FACTORS[0] * 160);
	});

	test("never weakens a blur when shrunk after enlarging", () => {
		const start = makeBox(200, 20, 16);
		const grown = resizeBox(
			docWith(start),
			start.id,
			start.transform,
			300,
			150,
			layerBounds,
		);
		const peak = sizeIn(grown);
		assert.equal(peak, BLUR_FLOOR_FACTORS[1] * 150);
		const shrunk = resizeBox(
			grown,
			start.id,
			start.transform,
			200,
			30,
			layerBounds,
		);
		assert.equal(sizeIn(shrunk), peak);
	});

	test("accounts for transform scaleX/scaleY and ignores rotation", () => {
		const tilted = makeBox(200, 40, 25.6, {
			x: 500,
			y: 500,
			scaleX: 1,
			scaleY: 1,
			rotation: Math.PI / 4,
		});
		const scaled = transformLayer(
			docWith(tilted),
			tilted.id,
			{ ...tilted.transform, scaleX: 1, scaleY: 3 },
			layerBounds,
		);
		// Short side grew from min(200, 40)=40 to min(200, 120)=120 (Medium).
		assert.equal(sizeIn(scaled), BLUR_FLOOR_FACTORS[1] * 120);
	});

	test("leaves solid boxes untouched when resized alone", () => {
		const solidBox: RedactionLayer = {
			...createRedactionBox(
				{ x: 400, y: 490, width: 200, height: 20 },
				{ type: "solid", color: "#000000" },
			),
			id: "redaction",
		};
		const resized = resizeBox(
			docWith(solidBox),
			solidBox.id,
			solidBox.transform,
			400,
			200,
			layerBounds,
		);
		assert.deepEqual(redactionIn(resized).effect, solidBox.effect);
	});
});

describe("a pixelated redaction resized larger on its own", () => {
	const screen = createBlankDocument(1600, 1000, "#ffffff");
	const docWith = (...layers: Layer[]): EditorDocument => ({
		...screen,
		layers,
	});
	const makeBox = (
		width: number,
		height: number,
		size: number,
		transform = { ...identityTransform, x: 500, y: 500 },
	): RedactionLayer => ({
		...createRedactionBox(
			{ x: 0, y: 0, width, height },
			{ type: "pixelate", size },
		),
		id: "redaction",
		transform,
	});

	test("strengthens Light, Medium, and Strong distinctly as a box grows", () => {
		for (const [strength, startSize] of [
			[0, 20],
			[1, 35],
			[2, 55],
		] as const) {
			const start = makeBox(200, 20, startSize);
			const stretched = resizeBox(
				docWith(start),
				start.id,
				start.transform,
				400,
				200,
				layerBounds,
			);
			assert.equal(
				sizeIn(stretched),
				Math.min(
					PIXEL_FLOOR_CAPS[strength],
					PIXEL_FLOOR_FACTORS[strength] * 200,
				),
			);
		}
	});

	test("caps each strength separately when stretched very large", () => {
		for (const [strength, startSize] of [
			[0, 20],
			[1, 35],
			[2, 55],
		] as const) {
			const start = makeBox(200, 20, startSize);
			const huge = resizeBox(
				docWith(start),
				start.id,
				start.transform,
				1200,
				900,
				layerBounds,
			);
			assert.equal(sizeIn(huge), PIXEL_FLOOR_CAPS[strength]);
		}
	});

	test("leaves an old saved pixel size untouched on move, rotate, shrink, or widening only the long side", () => {
		const saved = makeBox(300, 80, 35);
		const moved = transformLayer(
			docWith(saved),
			saved.id,
			{ ...saved.transform, x: 700, y: 600, rotation: Math.PI / 4 },
			layerBounds,
		);
		assert.equal(sizeIn(moved), 35);

		const shrunk = resizeBox(
			docWith(saved),
			saved.id,
			saved.transform,
			300,
			50,
			layerBounds,
		);
		assert.equal(sizeIn(shrunk), 35);

		const widened = resizeBox(
			docWith(saved),
			saved.id,
			saved.transform,
			600,
			80,
			layerBounds,
		);
		assert.equal(sizeIn(widened), 35);
	});

	test("strengthens an old saved box when explicitly enlarged, alone or in a group", () => {
		const saved = makeBox(300, 80, 35);
		const enlarged = resizeBox(
			docWith(saved),
			saved.id,
			saved.transform,
			300,
			160,
			layerBounds,
		);
		assert.equal(sizeIn(enlarged), PIXEL_FLOOR_FACTORS[0] * 160);

		const grouped = transformLayers(
			docWith(saved),
			[saved.id],
			{ pivot: { x: 500, y: 500 }, dx: 0, dy: 0, scale: 2, rotation: 0 },
			layerBounds,
		);
		assert.equal(sizeIn(grouped), PIXEL_FLOOR_FACTORS[0] * 160);
	});

	test("never weakens pixelation when shrunk after enlarging", () => {
		const start = makeBox(200, 20, 35);
		const grown = resizeBox(
			docWith(start),
			start.id,
			start.transform,
			300,
			150,
			layerBounds,
		);
		const peak = sizeIn(grown);
		assert.equal(peak, PIXEL_FLOOR_FACTORS[1] * 150);
		const shrunk = resizeBox(
			grown,
			start.id,
			start.transform,
			200,
			30,
			layerBounds,
		);
		assert.equal(sizeIn(shrunk), peak);
	});

	test("accounts for transform scaleX/scaleY on boxes and brushed layers", () => {
		const tilted = makeBox(200, 40, PIXEL_FLOOR_FACTORS[1] * 40, {
			x: 500,
			y: 500,
			scaleX: 1,
			scaleY: 1,
			rotation: Math.PI / 4,
		});
		const scaled = transformLayer(
			docWith(tilted),
			tilted.id,
			{ ...tilted.transform, scaleX: 1, scaleY: 3 },
			layerBounds,
		);
		assert.equal(sizeIn(scaled), PIXEL_FLOOR_FACTORS[1] * 120);

		const brushed: RedactionLayer = {
			...createRedactionStrokes(
				{ type: "pen", width: 20, points: [450, 500, 550, 500] },
				{ type: "pixelate", size: 35 },
			),
			id: "redaction",
		};
		const scaledBrush = transformLayer(
			docWith(brushed),
			brushed.id,
			{ ...brushed.transform, scaleX: 4, scaleY: 4 },
			layerBounds,
		);
		assert.equal(sizeIn(scaledBrush), PIXEL_FLOOR_FACTORS[1] * 80);
	});
});
