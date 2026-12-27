/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { layerBounds } from "../../canvas/selection/layerBounds";
import { documentFromSelection } from "../../core";
import {
	createImageLayer,
	imageShadowScale,
	withImageCrop,
} from "../../layers/image/image";
import type { Layer } from "../../layers/layer";
import { createLoupeLayer } from "../../layers/loupe/loupe";
import {
	createRedactionBox,
	createRedactionStrokes,
} from "../../layers/redaction/redaction";
import type { LayerShadow } from "../../layers/shadow";
import { shadowReach } from "../../layers/shadow";
import { createShapeLayer } from "../../layers/shape/shape";
import { createSpotlightLayer } from "../../layers/spotlight/spotlight";
import { createTextLayer } from "../../layers/text/text";
import { createBlankDocument } from "../document";
import { type Box, toDocumentSpace } from "../geometry";

const boundsOf = (layer: Layer): Box => layerBounds(layer);

const directionalShadow: LayerShadow = {
	color: "#000000",
	blur: 0.5,
	offsetX: 1,
	offsetY: -0.5,
	opacity: 1,
};

const zeroTransform = {
	x: 500,
	y: 500,
	scaleX: 1,
	scaleY: 1,
	rotation: 0,
};

describe("documentFromSelection", () => {
	test("extracts one layer to a tight transparent document", () => {
		const layer = createShapeLayer(
			"rectangle",
			{ x: 100, y: 200, rotation: 0, width: 100, height: 60 },
			{ color: "#FFFFFF", strokeWidth: 10 },
		);
		const document = createBlankDocument(1000, 1000, "#FFFFFF");
		document.layers = [layer];

		const result = documentFromSelection(document, [layer.id], boundsOf);
		assert.ok(result);
		assert.equal(result.width, 112);
		assert.equal(result.height, 72);
		assert.equal(result.background, null);
		assert.deepEqual(result.groups, []);
		assert.equal(result.layers.length, 1);
		assert.equal(result.layers[0].id, layer.id);
		assert.deepEqual(result.layers[0].transform, {
			...layer.transform,
			x: 56,
			y: 36,
		});
	});

	test("preserves document z-order regardless of selection order", () => {
		const bottom = createShapeLayer(
			"rectangle",
			{ x: 100, y: 100, rotation: 0, width: 100, height: 50 },
			{ color: "#FFFFFF", strokeWidth: 10 },
		);
		const unrelated = createShapeLayer(
			"rectangle",
			{ x: 900, y: 900, rotation: 0, width: 50, height: 50 },
			{ color: "#FFFFFF", strokeWidth: 10 },
		);
		const top = createShapeLayer(
			"rectangle",
			{ x: 300, y: 250, rotation: 0, width: 100, height: 50 },
			{ color: "#FFFFFF", strokeWidth: 10 },
		);
		const document = createBlankDocument(1000, 1000, "#FFFFFF");
		document.layers = [bottom, unrelated, top];

		const result = documentFromSelection(
			document,
			[top.id, "missing", bottom.id],
			boundsOf,
		);
		assert.ok(result);
		assert.equal(result.width, 312);
		assert.equal(result.height, 212);
		assert.deepEqual(
			result.layers.map((layer) => layer.id),
			[bottom.id, top.id],
		);
		assert.equal(result.layers[0].transform.x, 56);
		assert.equal(result.layers[0].transform.y, 31);
		assert.equal(result.layers[1].transform.x, 256);
		assert.equal(result.layers[1].transform.y, 181);
	});

	test("returns null for empty, unknown, hidden, or locked selections", () => {
		const hidden = {
			...createShapeLayer(
				"rectangle",
				{ x: 100, y: 100, rotation: 0, width: 100, height: 50 },
				{ color: "#FFFFFF", strokeWidth: 10 },
			),
			hidden: true,
		};
		const locked = {
			...createShapeLayer(
				"rectangle",
				{ x: 200, y: 200, rotation: 0, width: 100, height: 50 },
				{ color: "#FFFFFF", strokeWidth: 10 },
			),
			locked: true,
		};
		const visible = createShapeLayer(
			"rectangle",
			{ x: 300, y: 300, rotation: 0, width: 100, height: 50 },
			{ color: "#FFFFFF", strokeWidth: 10 },
		);
		const document = createBlankDocument(1000, 1000, "#FFFFFF");
		document.layers = [hidden, locked, visible];

		assert.equal(documentFromSelection(document, [], boundsOf), null);
		assert.equal(documentFromSelection(document, ["unknown"], boundsOf), null);
		assert.equal(
			documentFromSelection(document, [hidden.id, locked.id], boundsOf),
			null,
		);

		const filtered = documentFromSelection(
			document,
			[hidden.id, visible.id, locked.id],
			boundsOf,
		);
		assert.ok(filtered);
		assert.deepEqual(
			filtered.layers.map((layer) => layer.id),
			[visible.id],
		);
	});

	test("keeps a copied group's locked redaction, unless it's hidden", () => {
		const photo = createImageLayer(
			{ width: 1000, height: 1000 },
			"file:///photo.png",
			400,
			200,
			true,
		);
		const redaction = {
			...createRedactionBox(
				{ x: 450, y: 480, width: 100, height: 40 },
				{ type: "blur", radius: 16 },
			),
			locked: true,
		};
		const drawn = (hidden: boolean) => {
			const document = {
				...createBlankDocument(1000, 1000, "#FFFFFF"),
				layers: [photo, { ...redaction, hidden }],
				groups: [
					{ id: "g", name: "Group 1", layerIds: [photo.id, redaction.id] },
				],
			};
			return documentFromSelection(document, [photo.id], boundsOf)?.layers.map(
				(layer) => layer.id,
			);
		};
		assert.deepEqual(drawn(false), [photo.id, redaction.id]);
		assert.deepEqual(drawn(true), [photo.id]);
	});

	test("does not mutate the input document or layers", () => {
		const layer = createShapeLayer(
			"rectangle",
			{ x: 100, y: 200, rotation: 0, width: 100, height: 60 },
			{ color: "#FFFFFF", strokeWidth: 10 },
		);
		const document = createBlankDocument(1000, 1000, "#FFFFFF");
		document.layers = [layer];
		const originalTransform = layer.transform;

		const result = documentFromSelection(document, [layer.id], boundsOf);
		assert.ok(result);
		assert.notEqual(result, document);
		assert.notEqual(result.layers[0], layer);
		assert.notEqual(result.layers[0].transform, originalTransform);
		assert.equal(document.width, 1000);
		assert.equal(document.height, 1000);
		assert.equal(document.background, "#FFFFFF");
		assert.equal(document.layers.length, 1);
		assert.equal(document.layers[0], layer);
		assert.equal(layer.transform, originalTransform);
		assert.deepEqual(originalTransform, {
			x: 100,
			y: 200,
			scaleX: 1,
			scaleY: 1,
			rotation: 0,
		});
	});

	test("includes rotated layer corners without clipping", () => {
		const layer = {
			...createImageLayer(
				{ width: 1000, height: 1000 },
				"file:///photo.png",
				100,
				40,
				false,
			),
			transform: {
				x: 300,
				y: 200,
				scaleX: 1,
				scaleY: 1,
				rotation: Math.PI / 4,
			},
		};
		const document = createBlankDocument(1000, 1000, null);
		document.layers = [layer];

		const result = documentFromSelection(document, [layer.id], boundsOf);
		assert.ok(result);
		assert.equal(result.width, 100);
		assert.equal(result.height, 100);
		assert.equal(result.layers[0].transform.x, 50);
		assert.equal(result.layers[0].transform.y, 50);
	});

	test("pads directional text shadow reach and anti-aliasing", () => {
		const layer = {
			...createTextLayer({ width: 1000, height: 1000 }, "Hi", {
				shadow: directionalShadow,
			}),
			fontSize: 40,
			transform: { ...zeroTransform },
		};
		const document = createBlankDocument(1000, 1000, null);
		document.layers = [layer];

		const result = documentFromSelection(document, [layer.id], () => ({
			halfWidth: 100,
			halfHeight: 50,
		}));
		assert.ok(result);
		assert.equal(result.width, 322);
		assert.equal(result.height, 222);
		assert.equal(result.layers[0].transform.x, 121);
		assert.equal(result.layers[0].transform.y, 131);
	});

	test("pads shape shadow reach plus solid stroke padding", () => {
		const layer = {
			...createShapeLayer(
				"rectangle",
				{ x: 500, y: 500, rotation: 0, width: 400, height: 200 },
				{ color: "#FFFFFF", strokeWidth: 4, shadow: directionalShadow },
			),
			transform: { ...zeroTransform },
		};
		const document = createBlankDocument(1000, 1000, null);
		document.layers = [layer];

		const result = documentFromSelection(document, [layer.id], () => ({
			halfWidth: 200,
			halfHeight: 100,
		}));
		assert.ok(result);
		assert.equal(result.width, 558);
		assert.equal(result.height, 358);
		assert.equal(result.layers[0].transform.x, 229);
		assert.equal(result.layers[0].transform.y, 204);
	});

	test("pads image shadow reach with anti-aliasing", () => {
		const layer = {
			...createImageLayer(
				{ width: 1000, height: 1000 },
				"file:///photo.png",
				800,
				600,
				false,
			),
			transform: { ...zeroTransform },
			shadow: directionalShadow,
		};
		const document = createBlankDocument(1000, 1000, null);
		document.layers = [layer];

		const result = documentFromSelection(document, [layer.id], () => ({
			halfWidth: 400,
			halfHeight: 300,
		}));
		assert.ok(result);
		assert.equal(result.width, 1162);
		assert.equal(result.height, 962);
		assert.equal(result.layers[0].transform.x, 461);
		assert.equal(result.layers[0].transform.y, 541);
	});

	test("sizes cropped image shadow margins from the visible frame", () => {
		const base = {
			...createImageLayer(
				{ width: 1000, height: 1000 },
				"file:///photo.png",
				4000,
				3000,
				false,
			),
			transform: { ...zeroTransform },
			shadow: directionalShadow,
		};
		const cropped = withImageCrop(
			base,
			{ x: 0.25, y: 0.25, width: 0.25, height: 0.25 },
			"frame",
		);
		const boundsOf = () => ({ halfWidth: 500, halfHeight: 375 });
		const uncroppedDocument = createBlankDocument(1000, 1000, null);
		uncroppedDocument.layers = [base];
		const croppedDocument = createBlankDocument(1000, 1000, null);
		croppedDocument.layers = [cropped];

		const uncroppedResult = documentFromSelection(
			uncroppedDocument,
			[base.id],
			boundsOf,
		);
		const croppedResult = documentFromSelection(
			croppedDocument,
			[cropped.id],
			boundsOf,
		);
		assert.ok(uncroppedResult);
		assert.ok(croppedResult);
		const uncroppedReach = shadowReach(
			directionalShadow,
			imageShadowScale(base),
		);
		const croppedReach = shadowReach(
			directionalShadow,
			imageShadowScale(cropped),
		);
		assert.equal(
			uncroppedResult.width,
			1000 + uncroppedReach.left + uncroppedReach.right + 2,
		);
		assert.equal(
			croppedResult.width,
			1000 + croppedReach.left + croppedReach.right + 2,
		);
		assert.ok(croppedResult.width < uncroppedResult.width);
	});

	test("pads loupe shadow reach with anti-aliasing", () => {
		const layer = {
			...createLoupeLayer(
				{ x: 0, y: 0, width: 200, height: 200 },
				{ shadow: directionalShadow },
			),
			transform: { ...zeroTransform },
		};
		const document = createBlankDocument(1000, 1000, null);
		document.layers = [layer];

		const result = documentFromSelection(document, [layer.id], () => ({
			halfWidth: 100,
			halfHeight: 100,
		}));
		assert.ok(result);
		assert.equal(result.width, 352);
		assert.equal(result.height, 352);
		assert.equal(result.layers[0].transform.x, 126);
		assert.equal(result.layers[0].transform.y, 201);
	});

	test("pads rough shape strokes more conservatively than solid strokes", () => {
		const rough = createShapeLayer(
			"rectangle",
			{ x: 200, y: 200, rotation: 0, width: 100, height: 60 },
			{ color: "#FFFFFF", strokeWidth: 8, strokeStyle: "rough" },
		);
		const document = createBlankDocument(1000, 1000, null);
		document.layers = [rough];

		const result = documentFromSelection(document, [rough.id], boundsOf);
		assert.ok(result);
		assert.equal(result.width, 132);
		assert.equal(result.height, 92);
		assert.equal(result.layers[0].transform.x, 66);
		assert.equal(result.layers[0].transform.y, 46);
	});

	test("pads spotlight borders", () => {
		const bordered = {
			...createSpotlightLayer(
				{ x: 0, y: 0, width: 200, height: 100 },
				{ borderColor: "#FFFFFF", borderWidth: 5 },
			),
			transform: { x: 300, y: 300, scaleX: 1, scaleY: 1, rotation: 0 },
		};
		const plain = {
			...createSpotlightLayer(
				{ x: 0, y: 0, width: 200, height: 100 },
				{ borderColor: null },
			),
			transform: { x: 300, y: 300, scaleX: 1, scaleY: 1, rotation: 0 },
		};
		const document = createBlankDocument(1000, 1000, null);
		document.layers = [bordered];

		const result = documentFromSelection(document, [bordered.id], boundsOf);
		assert.ok(result);
		assert.equal(result.width, 206);
		assert.equal(result.height, 106);
		assert.equal(result.layers[0].transform.x, 103);
		assert.equal(result.layers[0].transform.y, 53);

		document.layers = [plain];
		const plainResult = documentFromSelection(document, [plain.id], boundsOf);
		assert.ok(plainResult);
		assert.equal(plainResult.width, 200);
		assert.equal(plainResult.height, 100);
		assert.equal(plainResult.layers[0].transform.x, 100);
		assert.equal(plainResult.layers[0].transform.y, 50);
	});

	test("floors and ceils fractional negative bounds to integer dimensions", () => {
		const layer = {
			...createImageLayer(
				{ width: 1000, height: 1000 },
				"file:///photo.png",
				100,
				100,
				false,
			),
			transform: {
				x: -10.4,
				y: 5.6,
				scaleX: 1,
				scaleY: 1,
				rotation: 0,
			},
		};
		const document = createBlankDocument(1000, 1000, null);
		document.layers = [layer];

		const result = documentFromSelection(document, [layer.id], () => ({
			halfWidth: 10,
			halfHeight: 5,
		}));
		assert.ok(result);
		assert.equal(result.width, 21);
		assert.equal(result.height, 11);
		assert.equal(Number.isInteger(result.width), true);
		assert.equal(Number.isInteger(result.height), true);
		assert.equal(result.layers[0].transform.x, 10.6);
		assert.equal(result.layers[0].transform.y, 5.6);
	});

	test("drops groups while preserving document z-order", () => {
		const makeBox = (x: number) =>
			createShapeLayer(
				"rectangle",
				{ x, y: 100, rotation: 0, width: 80, height: 40 },
				{ color: "#FFFFFF", strokeWidth: 8 },
			);
		const bottom = makeBox(100);
		const middle = makeBox(300);
		const top = makeBox(500);
		const document = createBlankDocument(1000, 1000, null);
		document.layers = [bottom, middle, top];
		document.groups = [
			{
				id: "group-1",
				name: "Group",
				layerIds: [bottom.id, middle.id, top.id],
			},
		];

		const result = documentFromSelection(
			document,
			[top.id, middle.id],
			boundsOf,
		);
		assert.ok(result);
		assert.deepEqual(result.groups, []);
		assert.deepEqual(
			result.layers.map((layer) => layer.id),
			[middle.id, top.id],
		);
	});

	test("bounds all four corners under rotation and non-uniform scale", () => {
		const layer = {
			...createImageLayer(
				{ width: 1000, height: 1000 },
				"file:///photo.png",
				100,
				100,
				false,
			),
			transform: {
				x: 100,
				y: 200,
				scaleX: 2,
				scaleY: 0.5,
				rotation: Math.PI / 4,
			},
		};
		const document = createBlankDocument(1000, 1000, null);
		document.layers = [layer];

		const result = documentFromSelection(document, [layer.id], () => ({
			halfWidth: 10,
			halfHeight: 5,
		}));
		assert.ok(result);
		assert.equal(result.width, 32);
		assert.equal(result.height, 32);
		assert.equal(result.layers[0].transform.x, 16);
		assert.equal(result.layers[0].transform.y, 16);
		const corners = [
			{ x: -10, y: -5 },
			{ x: 10, y: -5 },
			{ x: 10, y: 5 },
			{ x: -10, y: 5 },
		];
		for (const corner of corners) {
			const point = toDocumentSpace(result.layers[0].transform, corner);
			assert.ok(point.x >= 0, `corner x ${point.x}`);
			assert.ok(point.x <= result.width, `corner x ${point.x}`);
			assert.ok(point.y >= 0, `corner y ${point.y}`);
			assert.ok(point.y <= result.height, `corner y ${point.y}`);
		}
	});

	test("keeps at least a 1x1 pixel document for empty bounds", () => {
		const layer = {
			...createTextLayer({ width: 1000, height: 1000 }, "Hi", { shadow: null }),
			transform: { x: 100, y: 100, scaleX: 1, scaleY: 1, rotation: 0 },
		};
		const document = createBlankDocument(1000, 1000, null);
		document.layers = [layer];

		const result = documentFromSelection(document, [layer.id], () => ({
			halfWidth: 0,
			halfHeight: 0,
		}));
		assert.ok(result);
		assert.equal(result.width, 1);
		assert.equal(result.height, 1);
		assert.equal(result.layers[0].transform.x, 0);
		assert.equal(result.layers[0].transform.y, 0);
	});

	test("includes overlapping visible redactions above the selection without growing output size", () => {
		const photo = {
			...createImageLayer(
				{ width: 1000, height: 1000 },
				"file:///photo.png",
				400,
				200,
				true,
			),
			transform: { x: 500, y: 500, scaleX: 1, scaleY: 1, rotation: 0 },
		};
		const intermediate = createShapeLayer(
			"rectangle",
			{ x: 500, y: 500, width: 100, height: 100, rotation: 0 },
			{ color: "#0A84FF", strokeWidth: 4 },
		);
		const overhangingUnlocked = createRedactionBox(
			{ x: 550, y: 350, width: 300, height: 300 },
			{ type: "blur", radius: 18 },
		);
		const overhangingLocked = {
			...createRedactionStrokes(
				{ type: "pen", points: [250, 500, 450, 500], width: 40 },
				{ type: "pixelate", size: 20 },
			),
			locked: true,
		};
		const hidden = {
			...createRedactionBox(
				{ x: 400, y: 450, width: 100, height: 100 },
				{ type: "solid", color: "#000000" },
			),
			hidden: true,
		};
		const below = createRedactionBox(
			{ x: 400, y: 450, width: 100, height: 100 },
			{ type: "solid", color: "#000000" },
		);
		const unrelated = createRedactionBox(
			{ x: 50, y: 50, width: 80, height: 80 },
			{ type: "solid", color: "#000000" },
		);
		const document = {
			...createBlankDocument(1000, 1000, "#FFFFFF"),
			layers: [
				below,
				photo,
				intermediate,
				overhangingUnlocked,
				hidden,
				overhangingLocked,
				unrelated,
			],
		};

		const result = documentFromSelection(document, [photo.id], boundsOf);
		assert.ok(result);
		// Bounds stay strictly photo's 400x200 even though both redactions overhang.
		assert.equal(result.width, 400);
		assert.equal(result.height, 200);
		assert.deepEqual(
			result.layers.map((layer) => layer.id),
			[photo.id, overhangingUnlocked.id, overhangingLocked.id],
		);
		assert.equal(result.layers[0].transform.x, 200);
		assert.equal(result.layers[0].transform.y, 100);
		assert.equal(
			result.layers[1].transform.x,
			overhangingUnlocked.transform.x - 300,
		);
		assert.equal(
			result.layers[1].transform.y,
			overhangingUnlocked.transform.y - 400,
		);
	});
});
