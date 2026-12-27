/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	createBlankDocument,
	createDocumentFromImage,
} from "../../../document/document";
import { identityTransform } from "../../base";
import type { MaskStroke } from "../../strokes";
import type { RedactionEffect, RedactionLayer } from "../redaction";
import {
	addMaskedRedaction,
	addRedactionBox,
	addRedactionBoxes,
	paintRedaction,
	setRedactionEffect,
} from "../redactionEdits";

const black: RedactionEffect = { type: "solid", color: "#000000" };
const blur: RedactionEffect = { type: "blur", radius: 12 };
const blank = () => createBlankDocument(400, 300, "#ffffff");
const rect = { x: 10, y: 20, width: 100, height: 50 };
const pen: MaskStroke = { type: "pen", width: 20, points: [0, 0, 50, 50] };
const eraser: MaskStroke = { ...pen, type: "eraser" };

const top = (document: { layers: unknown[] }) =>
	document.layers.at(-1) as RedactionLayer;

describe("addRedactionBox", () => {
	test("puts a box over the rect on top", () => {
		const added = top(addRedactionBox(blank(), rect, black));
		assert.equal(added.shape, "box");
		assert.deepEqual(added.effect, black);
		assert.equal(added.transform.x, 60);
		assert.equal(added.transform.y, 45);
	});

	test("adds nothing for a box with no area", () => {
		const document = blank();
		assert.equal(
			addRedactionBox(document, { ...rect, height: 0 }, black),
			document,
		);
	});
});

describe("addRedactionBoxes", () => {
	const placement = { width: 40, height: 20, transform: identityTransform };

	test("adds the boxes on top in one named group", () => {
		const next = addRedactionBoxes(
			blank(),
			[placement, { ...placement, width: 0 }, placement],
			blur,
			"Faces",
		);
		assert.equal(next.layers.length, 2);
		assert.equal(next.groups?.length, 1);
		assert.equal(next.groups?.[0].name, "Faces");
		assert.equal(next.groups?.[0].from, "find");
		assert.deepEqual(
			next.groups?.[0].layerIds,
			next.layers.map((layer) => layer.id),
		);
	});

	test("names the group for Find unless told otherwise", () => {
		const next = addRedactionBoxes(blank(), [placement], blur);
		assert.equal(next.groups?.[0].name, "Find results");
	});

	test("lets a callback size each box's own effect independently", () => {
		const small = { width: 100, height: 20, transform: identityTransform };
		const tall = { width: 400, height: 120, transform: identityTransform };
		const blurred = addRedactionBoxes(blank(), [small, tall], ({ height }) => ({
			type: "blur",
			radius: Math.max(16, height * 0.64),
		}));
		const [firstBlur, secondBlur] = blurred.layers as RedactionLayer[];
		assert.deepEqual(firstBlur.effect, { type: "blur", radius: 16 });
		assert.deepEqual(secondBlur.effect, { type: "blur", radius: 76.8 });

		const pixelated = addRedactionBoxes(
			blank(),
			[small, tall],
			({ height }) => ({
				type: "pixelate",
				size: Math.max(35, height * 1.4),
			}),
		);
		const [firstPx, secondPx] = pixelated.layers as RedactionLayer[];
		assert.deepEqual(firstPx.effect, { type: "pixelate", size: 35 });
		assert.deepEqual(secondPx.effect, { type: "pixelate", size: 168 });
	});

	test("adds nothing when no box has an area", () => {
		const document = blank();
		assert.equal(
			addRedactionBoxes(document, [{ ...placement, height: 0 }], blur),
			document,
		);
	});
});

describe("addMaskedRedaction", () => {
	test("covers the selection on the image, on top", () => {
		const document = createDocumentFromImage("file:///p.jpg", 400, 300, true);
		const added = top(
			addMaskedRedaction(document, "photo", "file:///m.png", rect, blur),
		);
		assert.equal(added.shape, "mask");
		assert.equal(added.transform.x, 60);
	});

	test("adds nothing over a missing image or an empty rect", () => {
		const document = createDocumentFromImage("file:///p.jpg", 400, 300, true);
		assert.equal(
			addMaskedRedaction(document, "gone", "file:///m.png", rect, blur),
			document,
		);
		assert.equal(
			addMaskedRedaction(
				document,
				"photo",
				"file:///m.png",
				{ ...rect, width: 0 },
				blur,
			),
			document,
		);
	});
});

describe("paintRedaction", () => {
	test("starts a brushed redaction with a pen", () => {
		const added = top(paintRedaction(blank(), null, pen, blur));
		assert.equal(added.shape, "strokes");
		assert.deepEqual(added.effect, blur);
	});

	test("joins the selected brushed redaction, strengthening blur for a wider pen", () => {
		const first = paintRedaction(blank(), null, pen, blur);
		const id = top(first).id;
		const afterErase = paintRedaction(first, id, eraser, black);
		assert.equal(afterErase.layers.length, 1);
		const joined = top(afterErase);
		assert.equal(joined.id, id);
		assert.equal(joined.shape === "strokes" && joined.strokes.length, 2);
		assert.deepEqual(joined.effect, blur);

		const wider = paintRedaction(
			afterErase,
			id,
			{ ...pen, width: 100 },
			{ type: "blur", radius: 64 },
		);
		assert.equal(wider.layers.length, 1);
		assert.deepEqual(top(wider).effect, { type: "blur", radius: 64 });

		const narrower = paintRedaction(wider, id, pen, {
			type: "blur",
			radius: 8,
		});
		assert.deepEqual(top(narrower).effect, { type: "blur", radius: 64 });
	});

	test("joins the selected brushed pixelation, strengthening pixels for a wider pen", () => {
		const start = paintRedaction(blank(), null, pen, {
			type: "pixelate",
			size: 35,
		});
		const id = top(start).id;
		const afterErase = paintRedaction(start, id, eraser, black);
		assert.deepEqual(top(afterErase).effect, { type: "pixelate", size: 35 });

		const wider = paintRedaction(
			afterErase,
			id,
			{ ...pen, width: 100 },
			{ type: "pixelate", size: 140 },
		);
		assert.equal(wider.layers.length, 1);
		assert.deepEqual(top(wider).effect, { type: "pixelate", size: 140 });

		const narrower = paintRedaction(wider, id, pen, {
			type: "pixelate",
			size: 35,
		});
		assert.deepEqual(top(narrower).effect, { type: "pixelate", size: 140 });
	});

	test("starts a new one over a locked selection", () => {
		const first = paintRedaction(blank(), null, pen, blur);
		const locked = {
			...first,
			layers: [{ ...top(first), locked: true }],
		};
		const next = paintRedaction(locked, top(first).id, pen, blur);
		assert.equal(next.layers.length, 2);
	});

	test("leaves the document be for an eraser with nothing to join", () => {
		const document = blank();
		assert.equal(paintRedaction(document, null, eraser, blur), document);
	});

	test("leaves the document be for a stroke with no points", () => {
		const document = blank();
		assert.equal(
			paintRedaction(document, null, { ...pen, points: [] }, blur),
			document,
		);
	});
});

describe("setRedactionEffect", () => {
	test("restyles the redaction", () => {
		const document = addRedactionBox(blank(), rect, black);
		const next = setRedactionEffect(document, top(document).id, blur);
		assert.deepEqual(top(next).effect, blur);
	});

	test("leaves the document be for the same effect or another layer", () => {
		const document = addRedactionBox(blank(), rect, black);
		assert.equal(
			setRedactionEffect(document, top(document).id, {
				type: "solid",
				color: "#000000",
			}),
			document,
		);
		assert.equal(setRedactionEffect(document, "gone", blur), document);
	});
});
