/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	createBlankDocument,
	type EditorDocument,
} from "../../../document/document";
import type { TextLayer } from "../text";
import { addTextLayer, updateTextLayer } from "../textEdits";

const blank = () => createBlankDocument(400, 300, "#ffffff");
const top = (document: EditorDocument) => document.layers.at(-1) as TextLayer;

describe("addTextLayer", () => {
	test("puts the text on top, in its style", () => {
		const document = addTextLayer(
			addTextLayer(blank(), "First"),
			"Second",
			{ color: "#ff0000" },
			{ x: 0, y: 0, width: 200, height: 100 },
		);
		assert.equal(document.layers.length, 2);
		const text = top(document);
		assert.equal(text.text, "Second");
		assert.equal(text.color, "#ff0000");
		assert.equal(text.transform.x, 100);
		assert.equal(text.transform.y, 50);
	});
});

describe("updateTextLayer", () => {
	test("edits the text layer", () => {
		const document = addTextLayer(blank(), "Hello");
		const next = updateTextLayer(document, top(document).id, {
			text: "Bye",
			align: "left",
		});
		assert.equal(top(next).text, "Bye");
		assert.equal(top(next).align, "left");
	});

	test("updates and clears optional fontWeight on markup fonts", () => {
		const document = addTextLayer(blank(), "Callout", {
			font: "sans",
			fontWeight: "bold",
		});
		const initial = top(document);
		assert.equal(initial.font, "sans");
		assert.equal(initial.fontWeight, "bold");
		assert.equal(
			updateTextLayer(document, initial.id, { fontWeight: "bold" }),
			document,
		);

		const regular = updateTextLayer(document, initial.id, {
			fontWeight: "regular",
		});
		assert.equal(top(regular).fontWeight, "regular");

		const cleared = updateTextLayer(regular, initial.id, {
			fontWeight: undefined,
		});
		assert.equal(top(cleared).fontWeight, undefined);
		assert.equal("fontWeight" in top(cleared), false);
		assert.equal(
			updateTextLayer(cleared, initial.id, { fontWeight: undefined }),
			cleared,
		);

		const switchedToClassic = updateTextLayer(document, initial.id, {
			font: "classic",
		});
		assert.equal(top(switchedToClassic).font, "classic");
		assert.equal("fontWeight" in top(switchedToClassic), false);

		const switchedToRounded = updateTextLayer(document, initial.id, {
			font: "rounded",
		});
		assert.equal(top(switchedToRounded).font, "rounded");
		assert.equal(top(switchedToRounded).fontWeight, "bold");
	});

	test("leaves the document be when nothing would change", () => {
		const document = addTextLayer(blank(), "Hello");
		const { id, text, color } = top(document);
		assert.equal(updateTextLayer(document, id, { text, color }), document);
		assert.equal(updateTextLayer(document, id, {}), document);
		assert.equal(updateTextLayer(document, "gone", { text: "Bye" }), document);
	});
});
