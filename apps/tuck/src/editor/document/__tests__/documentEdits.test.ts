/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { createImageLayer } from "../../layers/image/image.ts";
import { type Layer, mirrorLayer } from "../../layers/layer.ts";
import {
	createRedactionBox,
	createRedactionStrokes,
} from "../../layers/redaction/redaction.ts";
import { drawingBox } from "../../layers/strokes.ts";
import { createTextLayer } from "../../layers/text/text.ts";
import {
	createBlankDocument,
	createDocumentFromImage,
	type EditorDocument,
} from "../document.ts";
import {
	flipImage,
	reframe,
	resizeCanvas,
	setBackground,
} from "../documentEdits.ts";
import { documentFraming } from "../framing.ts";

const boxOf = (layer: Layer) =>
	"strokes" in layer
		? drawingBox(layer)
		: "width" in layer
			? { halfWidth: layer.width / 2, halfHeight: layer.height / 2 }
			: { halfWidth: 50, halfHeight: 50 };

const photo = () =>
	createDocumentFromImage("file:///photo.jpg", 4000, 3000, true);

describe("reframe", () => {
	test("puts the document in the new framing", () => {
		const document = photo();
		const framing = { ...documentFraming(document), width: 2000 };
		const cropped = reframe(document, framing, false);
		assert.equal(cropped.width, 2000);
		assert.deepEqual(documentFraming(cropped), framing);
	});

	test("leaves the document be in the framing it has", () => {
		const document = photo();
		assert.equal(reframe(document, documentFraming(document), true), document);
	});
});

describe("resizeCanvas", () => {
	test("grows about the center, keeping what's on the canvas in the middle", () => {
		const resized = resizeCanvas(photo(), { width: 5000 });
		assert.equal(resized.width, 5000);
		assert.equal(resized.height, 3000);
		assert.equal(resized.layers[0].transform.x, 2500);
		assert.equal(resized.layers[0].transform.y, 1500);
	});

	test("moves the layers of a canvas without a photo", () => {
		const blank = createBlankDocument(1000, 1000, null);
		const text = createTextLayer(blank, "HI");
		const resized = resizeCanvas({ ...blank, layers: [text] }, { height: 500 });
		assert.equal(resized.layers[0].transform.y, text.transform.y - 250);
	});

	test("moves by whole pixels that don't add up over odd sizes", () => {
		const blank = createBlankDocument(1000, 1000, null);
		const text = createTextLayer(blank, "HI");
		for (const start of [photo(), { ...blank, layers: [text] }]) {
			const { x, y } = start.layers[0].transform;
			let document: EditorDocument = start;
			for (let step = 1; step <= 10; step++) {
				document = resizeCanvas(document, { width: start.width + step });
				const { transform } = document.layers[0];
				assert.equal(transform.x, x + Math.floor(step / 2));
				assert.equal(transform.y, y);
			}
			document = resizeCanvas(document, { width: start.width });
			assert.equal(document.layers[0].transform.x, x);
		}
	});

	test("rounds, and leaves the document be at the size it has", () => {
		const document = photo();
		assert.equal(resizeCanvas(document, { width: 3999.6 }), document);
		assert.equal(resizeCanvas(document, { width: 100.4 }).width, 100);
	});

	test("keeps each side and the area within the limits", () => {
		assert.equal(resizeCanvas(photo(), { width: 2 }).width, 16);
		assert.equal(resizeCanvas(photo(), { width: 99999 }).width, 8192);
		const square = createBlankDocument(5000, 5000, null);
		assert.equal(resizeCanvas(square, { width: 6000 }), square);
	});

	test("lets a canvas past the limits keep its size", () => {
		const large = createBlankDocument(8000, 6000, null);
		assert.equal(resizeCanvas(large, { width: 7900 }).width, 7900);
	});
});

describe("setBackground", () => {
	test("fills the canvas, and leaves the document be for the same fill", () => {
		const document = photo();
		const filled = setBackground(document, "#ffffff");
		assert.equal(filled.background, "#ffffff");
		assert.equal(setBackground(filled, "#ffffff"), filled);
		assert.equal(setBackground(document, null), document);
	});
});

describe("flipImage", () => {
	test("takes what's over the canvas's own photo along", () => {
		const document = photo();
		const box = createRedactionBox(
			{ x: 100, y: 200, width: 200, height: 100 },
			{ type: "solid", color: "#000000" },
		);
		const text = createTextLayer(document, "HI");
		const flipped = flipImage(
			{ ...document, layers: [...document.layers, box, text] },
			document.layers[0].id,
			boxOf,
		);
		const [image, redaction, kept] = flipped.layers;
		assert.equal(image.type === "image" && image.flipped, true);
		assert.equal(redaction.transform.x, 3800);
		assert.equal(redaction.transform.y, 250);
		assert.equal(kept.transform.rotation, text.transform.rotation);
	});

	test("mirrors another photo in its place, leaning the other way", () => {
		const document = photo();
		const added = createImageLayer(document, "file:///b.jpg", 400, 300, true);
		const turned = {
			...added,
			locked: false,
			transform: { ...added.transform, x: 900, rotation: 0.3 },
		};
		const both = { ...document, layers: [...document.layers, turned] };
		const [base, flipped] = flipImage(both, turned.id, boxOf).layers;
		assert.equal(base, document.layers[0]);
		assert.deepEqual(flipped, {
			...turned,
			flipped: true,
			transform: { ...turned.transform, rotation: -0.3 },
		});
		const locked = { ...turned, locked: true };
		const held = { ...document, layers: [...document.layers, locked] };
		assert.equal(flipImage(held, turned.id, boxOf), held);
	});

	const solid = { type: "solid", color: "#000000" } as const;
	const boxAt = (x: number, width = 100) =>
		createRedactionBox({ x, y: 900, width, height: 100 }, solid);
	// 1000 pixels square, in the middle of a 2000-pixel canvas.
	const added = (canvas = createBlankDocument(2000, 2000, null)) => ({
		...createImageLayer(canvas, "file:///b.png", 1000, 1000, true),
		locked: false,
	});
	const lefts = (document: EditorDocument) =>
		document.layers
			.filter((layer) => layer.type === "redaction")
			.map((layer) => layer.transform.x - boxOf(layer).halfWidth);

	test("takes the redactions over another photo along", () => {
		const image = added();
		const strokes = createRedactionStrokes(
			{ type: "pen", points: [600, 700, 650, 720, 800, 700], width: 10 },
			solid,
		);
		const document = {
			...createBlankDocument(2000, 2000, null),
			layers: [boxAt(700), image, boxAt(600), boxAt(450), boxAt(1600), strokes],
		};
		const flipped = flipImage(document, image.id, boxOf);
		assert.deepEqual(lefts(flipped).slice(0, 4), [700, 1300, 1450, 1600]);
		assert.deepEqual(flipped.layers[5], {
			...mirrorLayer(strokes),
			transform: { ...strokes.transform, x: 2000 - strokes.transform.x },
		});
		assert.deepEqual(flipImage(flipped, image.id, boxOf), document);
	});

	test("turns redactions with a leaning photo", () => {
		const image = added();
		image.transform = { ...image.transform, rotation: 0.3 };
		const box = boxAt(700);
		box.transform = { ...box.transform, rotation: 0.3 };
		const flipped = flipImage(
			{ ...createBlankDocument(2000, 2000, null), layers: [image, box] },
			image.id,
			boxOf,
		);
		assert.equal(flipped.layers.length, 2);
		assert.ok(Math.abs(flipped.layers[1].transform.x - 1250) < 1e-6);
		assert.ok(Math.abs(flipped.layers[1].transform.rotation + 0.3) < 1e-9);
	});

	test("keeps a redaction over what's beside or on the photo, and adds its mirror", () => {
		const base = createDocumentFromImage("file:///a.jpg", 2000, 2000, true);
		const image = added();
		const beside = boxAt(450);
		const group = { id: "group", name: "Group", layerIds: [beside.id] };
		const document = {
			...base,
			layers: [...base.layers, image, beside, boxAt(600)],
			groups: [group],
		};
		const flipped = flipImage(document, image.id, boxOf);
		assert.deepEqual(lefts(flipped), [450, 1450, 1300]);
		assert.deepEqual(flipped.groups?.[0].layerIds, [
			beside.id,
			flipped.layers[3].id,
		]);
		assert.deepEqual(
			lefts(flipImage(flipped, image.id, boxOf)),
			[450, 1450, 600],
		);

		const small = { ...added(), width: 200, height: 200 };
		const stacked = { ...base, layers: [image, small, boxAt(920)] };
		assert.deepEqual(lefts(flipImage(stacked, image.id, boxOf)), [920, 980]);
	});

	test("keeps a redaction over what shows through the photo", () => {
		const base = createDocumentFromImage("file:///a.jpg", 2000, 2000, true);
		for (const clear of [{ opaque: false }, { opacity: 0.5 }]) {
			const image = { ...added(), ...clear };
			const document = { ...base, layers: [...base.layers, image, boxAt(600)] };
			assert.deepEqual(
				lefts(flipImage(document, image.id, boxOf)),
				[600, 1300],
			);
		}
	});
});
