/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createTextLayer } from "../../layers/text/text.ts";
import { createBlankDocument, createDocumentFromImage } from "../document.ts";
import { reframe, resizeCanvas, setBackground } from "../documentEdits.ts";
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
