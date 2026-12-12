/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createImageLayer } from "../../layers/image/image.ts";
import { createRedactionBox } from "../../layers/redaction/redaction.ts";
import { createTextLayer } from "../../layers/text/text.ts";
import { createBlankDocument, createDocumentFromImage } from "../document.ts";
import {
	flipImage,
	reframe,
	resizeCanvas,
	setBackground,
} from "../documentEdits.ts";
import { documentFraming } from "../framing.ts";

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
		const [base, flipped] = flipImage(both, turned.id).layers;
		assert.equal(base, document.layers[0]);
		assert.deepEqual(flipped, {
			...turned,
			flipped: true,
			transform: { ...turned.transform, rotation: -0.3 },
		});
		const locked = { ...turned, locked: true };
		const held = { ...document, layers: [...document.layers, locked] };
		assert.equal(flipImage(held, turned.id), held);
	});
});
