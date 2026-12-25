/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	createBlankDocument,
	type EditorDocument,
} from "../../../document/document";
import { crispShadow, softShadow } from "../../shadow";
import { defaultLayerBox } from "../../shape/connectorBindings";
import { TEXT_BOX_RADIUS, TEXT_OUTLINE_WIDTH, type TextLayer } from "../text";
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
		const next = updateTextLayer(
			document,
			top(document).id,
			{
				text: "Bye",
				align: "left",
			},
			defaultLayerBox,
		);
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
			updateTextLayer(
				document,
				initial.id,
				{ fontWeight: "bold" },
				defaultLayerBox,
			),
			document,
		);

		const regular = updateTextLayer(
			document,
			initial.id,
			{
				fontWeight: "regular",
			},
			defaultLayerBox,
		);
		assert.equal(top(regular).fontWeight, "regular");

		const cleared = updateTextLayer(
			regular,
			initial.id,
			{
				fontWeight: undefined,
			},
			defaultLayerBox,
		);
		assert.equal(top(cleared).fontWeight, undefined);
		assert.equal("fontWeight" in top(cleared), false);
		assert.equal(
			updateTextLayer(
				cleared,
				initial.id,
				{ fontWeight: undefined },
				defaultLayerBox,
			),
			cleared,
		);

		const switchedToClassic = updateTextLayer(
			document,
			initial.id,
			{
				font: "classic",
			},
			defaultLayerBox,
		);
		assert.equal(top(switchedToClassic).font, "classic");
		assert.equal("fontWeight" in top(switchedToClassic), false);

		const switchedToRounded = updateTextLayer(
			document,
			initial.id,
			{
				font: "rounded",
			},
			defaultLayerBox,
		);
		assert.equal(top(switchedToRounded).font, "rounded");
		assert.equal(top(switchedToRounded).fontWeight, "bold");
	});

	test("leaves the document be when nothing would change", () => {
		const document = addTextLayer(blank(), "Hello");
		const { id, text, color } = top(document);
		assert.equal(
			updateTextLayer(document, id, { text, color }, defaultLayerBox),
			document,
		);
		assert.equal(updateTextLayer(document, id, {}, defaultLayerBox), document);
		assert.equal(
			updateTextLayer(document, "gone", { text: "Bye" }, defaultLayerBox),
			document,
		);
	});

	test("applies, clamps, normalizes defaults, and deep-compares shadow on Phase 3 fields", () => {
		const initial = addTextLayer(blank(), "straße", {
			font: "classic",
			outlineColor: "#000000",
			shadow: null,
		});
		const id = top(initial).id;

		// Setting fields already at their defaults is a strict no-op.
		assert.equal(
			updateTextLayer(
				initial,
				id,
				{
					shadow: null,
					outlineWidth: TEXT_OUTLINE_WIDTH.classic,
					backgroundStyle: "lines",
					backgroundRadius: TEXT_BOX_RADIUS,
					backgroundOpacity: 1,
					letterSpacing: 0,
					textCase: "none",
				},
				defaultLayerBox,
			),
			initial,
		);

		// Applying Phase 3 overrides stores non-default fields and preserves source text casing.
		const styled = updateTextLayer(
			initial,
			id,
			{
				shadow: softShadow(),
				outlineWidth: 0.3,
				backgroundColor: "#18191A",
				backgroundStyle: "block",
				backgroundRadius: 0.45,
				backgroundOpacity: 0.85,
				lineHeight: 1.4,
				letterSpacing: 0.1,
				textCase: "uppercase",
			},
			defaultLayerBox,
		);
		const styledLayer = top(styled);
		assert.equal(styledLayer.text, "straße");
		assert.deepEqual(styledLayer.shadow, softShadow());
		assert.equal(styledLayer.outlineWidth, 0.3);
		assert.equal(styledLayer.backgroundStyle, "block");
		assert.equal(styledLayer.backgroundRadius, 0.45);
		assert.equal(styledLayer.backgroundOpacity, 0.85);
		assert.equal(styledLayer.lineHeight, 1.4);
		assert.equal(styledLayer.letterSpacing, 0.1);
		assert.equal(styledLayer.textCase, "uppercase");

		// Passing a distinct shadow object with equal fields is a strict no-op.
		assert.equal(
			updateTextLayer(styled, id, { shadow: softShadow() }, defaultLayerBox),
			styled,
		);

		// Changing shadow preset updates the document.
		const crisp = updateTextLayer(
			styled,
			id,
			{ shadow: crispShadow() },
			defaultLayerBox,
		);
		assert.notEqual(crisp, styled);
		assert.deepEqual(top(crisp).shadow, crispShadow());

		// Resetting every Phase 3 field back to its default omits the properties.
		const reset = updateTextLayer(
			crisp,
			id,
			{
				shadow: null,
				outlineWidth: undefined,
				backgroundStyle: "lines",
				backgroundRadius: TEXT_BOX_RADIUS,
				backgroundOpacity: 1,
				lineHeight: undefined,
				letterSpacing: 0,
				textCase: "none",
			},
			defaultLayerBox,
		);
		const resetLayer = top(reset);
		assert.equal(resetLayer.text, "straße");
		for (const key of [
			"shadow",
			"outlineWidth",
			"backgroundStyle",
			"backgroundRadius",
			"backgroundOpacity",
			"lineHeight",
			"letterSpacing",
			"textCase",
		]) {
			assert.equal(key in resetLayer, false, `${key} should be omitted`);
		}
		assert.equal(
			updateTextLayer(
				reset,
				id,
				{ shadow: null, textCase: "none" },
				defaultLayerBox,
			),
			reset,
		);
	});
});
