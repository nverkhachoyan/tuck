/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	createBlankDocument,
	type EditorDocument,
} from "../../../document/document";
import { crispShadow, softShadow } from "../../../layers/shadow";
import { defaultLayerBox } from "../../../layers/shape/connectorBindings";
import {
	createTextLayer,
	defaultTextStyle,
	type TextLayer,
	type TextLayerStyle,
} from "../../../layers/text/text";
import { addTextLayer, updateTextLayer } from "../../../layers/text/textEdits";
import {
	matchingTextPreset,
	TEXT_PRESETS,
	type TextPreset,
	type TextPresetId,
	type TextPresetStyle,
	textPresetEdit,
	textPresetIds,
} from "../textPresets";
import { parseTextStyle, withTextEdit } from "../textSettings";

const blank = () => createBlankDocument(800, 600, "#FFFFFF");
const top = (document: EditorDocument) => document.layers.at(-1) as TextLayer;

describe("TEXT_PRESETS and first-run default", () => {
	test("orders the 5 curated presets and matches defaultTextStyle to Clean", () => {
		assert.deepEqual(
			TEXT_PRESETS.map((preset) => preset.id),
			["clean", "caption", "pill", "label", "highlight"],
		);
		assert.deepEqual(textPresetIds, [
			"clean",
			"caption",
			"pill",
			"label",
			"highlight",
		]);

		const firstPreset: TextPreset = TEXT_PRESETS[0];
		const firstId: TextPresetId = firstPreset.id;
		const firstStyle: TextPresetStyle = firstPreset.style;
		assert.equal(firstId, "clean");
		assert.equal(matchingTextPreset(firstStyle), "clean");

		const firstRunLayer = createTextLayer(blank(), "Hello");
		assert.equal(matchingTextPreset(defaultTextStyle), "clean");
		assert.equal(matchingTextPreset(firstRunLayer), "clean");
		assert.equal(firstRunLayer.font, "sans");
		assert.equal(firstRunLayer.fontWeight, "bold");
		assert.equal(firstRunLayer.color, "#FFFFFF");
		assert.equal(firstRunLayer.outlineColor, null);
		assert.equal(firstRunLayer.backgroundColor, null);
		assert.deepEqual(firstRunLayer.shadow, softShadow());
		assert.equal(firstRunLayer.align, "center");
	});

	test("each preset round-trips through updateTextLayer, matchingTextPreset, and textSettings", () => {
		let document = addTextLayer(blank(), "straße\ncaption", {
			align: "right",
			font: "rounded",
			fontWeight: "bold",
			color: "#FF3B30",
			outlineColor: "#000000",
			outlineWidth: 0.32,
			backgroundColor: "#0A84FF",
			backgroundStyle: "block",
			backgroundRadius: 0.5,
			backgroundOpacity: 0.6,
			shadow: crispShadow("#18191A"),
			lineHeight: 1.5,
			letterSpacing: 0.12,
			textCase: "uppercase",
		});
		const id = top(document).id;
		assert.equal(matchingTextPreset(top(document)), null);

		let savedStyle: TextLayerStyle = defaultTextStyle;
		for (const preset of TEXT_PRESETS) {
			const editByObject = textPresetEdit(preset);
			const editById = textPresetEdit(preset.id);
			assert.deepEqual(editByObject, editById);

			document = updateTextLayer(document, id, editById, defaultLayerBox);
			const layer = top(document);

			// Preserves text and alignment across every preset switch.
			assert.equal(layer.text, "straße\ncaption");
			assert.equal(layer.align, "right");
			assert.equal(matchingTextPreset(layer), preset.id);

			// Clears stale Phase 3 overrides that are not part of any preset.
			assert.equal("outlineWidth" in layer, false);
			assert.equal("lineHeight" in layer, false);
			assert.equal("letterSpacing" in layer, false);
			assert.equal("textCase" in layer, false);

			// Re-applying the same preset is a strict no-op.
			assert.equal(
				updateTextLayer(document, id, editByObject, defaultLayerBox),
				document,
			);

			// Preferences round-trip the preset cleanly as well.
			savedStyle = parseTextStyle(
				JSON.parse(JSON.stringify(withTextEdit(savedStyle, editById))),
			);
			assert.equal(matchingTextPreset(savedStyle), preset.id);
		}
	});

	test("matchingTextPreset ignores align/text and returns null when any style property deviates", () => {
		const canvas = blank();
		const pill = createTextLayer(canvas, "Badge", {
			...textPresetEdit("pill"),
			align: "left",
		});
		assert.equal(matchingTextPreset(pill), "pill");
		assert.equal(
			matchingTextPreset({
				...pill,
				color: "#ffffff",
				backgroundColor: "#18191a",
			}),
			"pill",
		);

		assert.equal(matchingTextPreset({ ...pill, fontWeight: undefined }), null);
		assert.equal(matchingTextPreset({ ...pill, color: "#FFD60A" }), null);
		assert.equal(
			matchingTextPreset({ ...pill, outlineColor: "#000000" }),
			null,
		);
		assert.equal(matchingTextPreset({ ...pill, backgroundRadius: 0.2 }), null);
		assert.equal(
			matchingTextPreset({ ...pill, backgroundStyle: "lines" }),
			null,
		);
		assert.equal(matchingTextPreset({ ...pill, backgroundOpacity: 0.8 }), null);
		assert.equal(matchingTextPreset({ ...pill, shadow: null }), null);
		assert.equal(matchingTextPreset({ ...pill, shadow: crispShadow() }), null);
		assert.equal(
			matchingTextPreset({ ...pill, shadow: softShadow("#FF3B30") }),
			null,
		);
		assert.equal(matchingTextPreset({ ...pill, lineHeight: 1.4 }), null);
		assert.equal(matchingTextPreset({ ...pill, letterSpacing: 0.08 }), null);
		assert.equal(matchingTextPreset({ ...pill, textCase: "uppercase" }), null);

		const caption = createTextLayer(
			canvas,
			"TOP TEXT",
			textPresetEdit("caption"),
		);
		assert.equal(matchingTextPreset(caption), "caption");
		assert.equal(matchingTextPreset({ ...caption, outlineWidth: 0.35 }), null);
	});
});
