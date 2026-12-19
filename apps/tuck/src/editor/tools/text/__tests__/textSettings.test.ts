/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import type { EditorDocument } from "../../../document/document";
import {
	editorModeReducer,
	initialEditorMode,
	takesKeys,
} from "../../../editorMode";
import { crispShadow } from "../../../layers/shadow";
import { addShape, setShapeStyle } from "../../../layers/shape/shapeEdits";
import {
	createTextLayer,
	defaultTextStyle,
	TEXT_BG_OPACITY_RANGE,
	TEXT_BG_RADIUS_RANGE,
	TEXT_BOX_RADIUS,
	TEXT_LETTER_SPACING_RANGE,
	TEXT_LINE_HEIGHT_RANGE,
	TEXT_OUTLINE_WIDTH,
	TEXT_OUTLINE_WIDTH_RANGE,
	textLayerStylePatch,
} from "../../../layers/text/text";
import { textPresetEdit } from "../textPresets";
import {
	applyShapeLabelStyleDraft,
	fontEdit,
	NEXT_ALIGN,
	parseTextStyle,
	shapeLabelCommitEdit,
	withTextEdit,
} from "../textSettings";

describe("NEXT_ALIGN", () => {
	test("cycles left to center to right to left", () => {
		assert.equal(NEXT_ALIGN.left, "center");
		assert.equal(NEXT_ALIGN.center, "right");
		assert.equal(NEXT_ALIGN.right, "left");
	});
});

describe("parseTextStyle", () => {
	test("starts from the default with nothing saved", () => {
		assert.deepEqual(parseTextStyle(undefined), defaultTextStyle);
		assert.deepEqual(parseTextStyle("serif"), defaultTextStyle);
	});

	test("keeps a valid saved style, outline and box off included", () => {
		const style = {
			font: "typewriter",
			color: "#FF3B30",
			outlineColor: null,
			backgroundColor: "#000000",
			align: "left",
		};
		assert.deepEqual(parseTextStyle(style), style);
	});

	test("replaces each invalid part with the default's", () => {
		assert.deepEqual(
			parseTextStyle({
				font: "comic",
				color: "red",
				outlineColor: 3,
				align: "justify",
			}),
			{
				font: defaultTextStyle.font,
				color: defaultTextStyle.color,
				outlineColor: defaultTextStyle.outlineColor,
				backgroundColor: defaultTextStyle.backgroundColor,
				align: defaultTextStyle.align,
			},
		);
	});

	test("persists valid fontWeight on dual-weight fonts and preserves legacy classic+outline saves without injecting shadow", () => {
		const legacySave = {
			font: "classic" as const,
			color: "#FFFFFF",
			outlineColor: "#000000",
			backgroundColor: null,
			align: "center" as const,
		};
		const legacy = parseTextStyle(legacySave);
		assert.deepEqual(legacy, legacySave);
		assert.equal("fontWeight" in legacy, false);
		assert.equal("shadow" in legacy, false);

		// Creating a new text layer from a legacy saved preference keeps classic+outline with no shadow.
		const createdFromLegacy = createTextLayer(
			{ width: 1000, height: 800 },
			"Legacy caption",
			textLayerStylePatch(legacy),
		);
		assert.equal(createdFromLegacy.font, "classic");
		assert.equal(createdFromLegacy.outlineColor, "#000000");
		assert.equal("fontWeight" in createdFromLegacy, false);
		assert.equal("shadow" in createdFromLegacy, false);

		const boldSans = parseTextStyle({
			font: "sans",
			fontWeight: "bold",
			color: "#18191A",
			outlineColor: null,
			backgroundColor: "#FFFFFF",
			align: "left",
		});
		assert.equal(boldSans.font, "sans");
		assert.equal(boldSans.fontWeight, "bold");

		const regularMono = parseTextStyle({
			font: "mono",
			fontWeight: "regular",
			color: "#FFFFFF",
			outlineColor: null,
			backgroundColor: null,
			align: "right",
		});
		assert.equal(regularMono.font, "mono");
		assert.equal(regularMono.fontWeight, "regular");

		const invalidWeight = parseTextStyle({
			font: "rounded",
			fontWeight: "semibold",
			color: "#FFFFFF",
			outlineColor: null,
			backgroundColor: null,
			align: "center",
		});
		assert.equal(invalidWeight.font, "rounded");
		assert.equal("fontWeight" in invalidWeight, false);

		const singleWeightStale = parseTextStyle({
			font: "marker",
			fontWeight: "bold",
			color: "#FFFFFF",
			outlineColor: null,
			backgroundColor: null,
			align: "center",
		});
		assert.equal(singleWeightStale.font, "marker");
		assert.equal("fontWeight" in singleWeightStale, false);
	});

	test("parses, clamps, and normalizes all Phase 3 optional style fields while rejecting invalid values", () => {
		const full = parseTextStyle({
			font: "sans",
			fontWeight: "bold",
			color: "#FFFFFF",
			outlineColor: "#000000",
			outlineWidth: 0.95,
			backgroundColor: "#18191A",
			backgroundStyle: "block",
			backgroundRadius: 1.2,
			backgroundOpacity: 0.01,
			shadow: {
				color: "#18191A",
				blur: 5,
				offsetX: -5,
				offsetY: 0.1,
				opacity: 0.7,
			},
			align: "left",
			lineHeight: 0.2,
			letterSpacing: 0.9,
			textCase: "uppercase",
		});
		assert.deepEqual(full, {
			font: "sans",
			fontWeight: "bold",
			color: "#FFFFFF",
			outlineColor: "#000000",
			outlineWidth: TEXT_OUTLINE_WIDTH_RANGE.max,
			backgroundColor: "#18191A",
			backgroundStyle: "block",
			backgroundRadius: TEXT_BG_RADIUS_RANGE.max,
			backgroundOpacity: TEXT_BG_OPACITY_RANGE.min,
			shadow: {
				color: "#18191A",
				blur: 2,
				offsetX: -2,
				offsetY: 0.1,
				opacity: 0.7,
			},
			align: "left",
			lineHeight: TEXT_LINE_HEIGHT_RANGE.min,
			letterSpacing: TEXT_LETTER_SPACING_RANGE.max,
			textCase: "uppercase",
		});

		const defaultsAndGarbage = parseTextStyle({
			font: "sans",
			color: "#FFFFFF",
			outlineColor: "#000000",
			outlineWidth: TEXT_OUTLINE_WIDTH.sans,
			backgroundColor: "#18191A",
			backgroundStyle: "lines",
			backgroundRadius: TEXT_BOX_RADIUS,
			backgroundOpacity: 1,
			shadow: { color: "not-hex", blur: 0.1, offsetX: 0, offsetY: 0 },
			align: "center",
			lineHeight: Number.NaN,
			letterSpacing: 0,
			textCase: "none",
		});
		for (const key of [
			"fontWeight",
			"outlineWidth",
			"backgroundStyle",
			"backgroundRadius",
			"backgroundOpacity",
			"shadow",
			"lineHeight",
			"letterSpacing",
			"textCase",
		]) {
			assert.equal(
				key in defaultsAndGarbage,
				false,
				`${key} should be omitted`,
			);
		}
	});
});

describe("withTextEdit and fontEdit", () => {
	test("takes the style an edit changed, but not its text", () => {
		const style = withTextEdit(defaultTextStyle, {
			text: "hello",
			font: "marker",
			outlineColor: "#000000",
		});
		assert.deepEqual(style, {
			font: "marker",
			color: defaultTextStyle.color,
			outlineColor: "#000000",
			backgroundColor: defaultTextStyle.backgroundColor,
			shadow: defaultTextStyle.shadow,
			align: defaultTextStyle.align,
		});
		assert.equal("text" in style, false);
		assert.equal("fontWeight" in style, false);
	});

	test("preserves, updates, and clears fontWeight and all Phase 3 style fields across edits", () => {
		const unbolded = withTextEdit(defaultTextStyle, { fontWeight: undefined });
		assert.equal(unbolded.font, "sans");
		assert.equal("fontWeight" in unbolded, false);

		const boldSans = withTextEdit(unbolded, { fontWeight: "bold" });
		assert.equal(boldSans.font, "sans");
		assert.equal(boldSans.fontWeight, "bold");

		const boldRounded = withTextEdit(boldSans, fontEdit("rounded"));
		assert.equal(boldRounded.font, "rounded");
		assert.equal(boldRounded.fontWeight, "bold");

		const backToClassic = withTextEdit(boldRounded, fontEdit("classic"));
		assert.equal(backToClassic.font, "classic");
		assert.equal("fontWeight" in backToClassic, false);
		assert.deepEqual(fontEdit("classic"), {
			font: "classic",
			fontWeight: undefined,
		});

		const styled = withTextEdit(defaultTextStyle, {
			outlineColor: "#000000",
			outlineWidth: 0.28,
			backgroundColor: "#18191A",
			backgroundStyle: "block",
			backgroundRadius: 0.45,
			backgroundOpacity: 0.85,
			shadow: crispShadow(),
			lineHeight: 1.35,
			letterSpacing: 0.08,
			textCase: "uppercase",
			align: "right",
		});
		assert.equal(styled.outlineWidth, 0.28);
		assert.equal(styled.backgroundStyle, "block");
		assert.equal(styled.backgroundRadius, 0.45);
		assert.equal(styled.backgroundOpacity, 0.85);
		assert.deepEqual(styled.shadow, crispShadow());
		assert.equal(styled.lineHeight, 1.35);
		assert.equal(styled.letterSpacing, 0.08);
		assert.equal(styled.textCase, "uppercase");

		// Preset edit resets all non-align style fields while keeping align.
		const resetToClean = withTextEdit(styled, textPresetEdit("clean"));
		assert.deepEqual(resetToClean, {
			...defaultTextStyle,
			align: "right",
		});
	});
});

describe("shape label draft commit and mode contract", () => {
	test("applyShapeLabelStyleDraft preserves overrides and clears defaults cleanly", () => {
		const styled = applyShapeLabelStyleDraft(undefined, {
			font: "mono",
			color: "#FFFFFF",
			fontSize: 28,
			align: "left",
		});
		assert.deepEqual(styled, {
			font: "mono",
			color: "#FFFFFF",
			fontSize: 28,
			align: "left",
		});

		const reset = applyShapeLabelStyleDraft(styled, {
			font: "modern",
			align: "center",
			color: null,
			fontSize: null,
		});
		assert.equal(reset, undefined);
	});

	test("shapeLabelCommitEdit commits in one edit, clears without deleting, and no-ops empty-to-empty", () => {
		const empty: EditorDocument = {
			width: 1000,
			height: 1000,
			background: "#FFFFFF",
			layers: [],
		};
		const baseDoc = addShape(
			empty,
			"rectangle",
			{ x: 500, y: 500, rotation: 0, width: 260, height: 140 },
			{ color: "#FF3B30", strokeWidth: 8, fillMode: "filled" },
		);
		const shape = baseDoc.layers[0];
		assert.ok(shape && shape.type === "shape");

		// Canceling / committing empty draft on unlabeled shape is a strict no-op.
		const untouched = setShapeStyle(
			baseDoc,
			shape.id,
			shapeLabelCommitEdit("   ", undefined),
		);
		assert.equal(untouched, baseDoc);

		// Committing typed label + style applies atomically in one document update.
		const labeledDoc = setShapeStyle(
			baseDoc,
			shape.id,
			shapeLabelCommitEdit("  Hello\nworld  ", {
				font: "typewriter",
				align: "left",
				fontSize: 24,
				color: "#FFD60A",
			}),
		);
		const labeled = labeledDoc.layers[0];
		assert.ok(labeled && labeled.type === "shape");
		assert.equal(labeled.label, "Hello\nworld");
		assert.deepEqual(labeled.labelStyle, {
			font: "typewriter",
			align: "left",
			fontSize: 24,
			color: "#FFD60A",
		});

		// Clearing label removes text/style while preserving the shape itself.
		const clearedDoc = setShapeStyle(
			labeledDoc,
			shape.id,
			shapeLabelCommitEdit("", labeled.labelStyle),
		);
		assert.equal(clearedDoc.layers.length, 1);
		const cleared = clearedDoc.layers[0];
		assert.ok(cleared && cleared.type === "shape");
		assert.equal(cleared.label, undefined);
		assert.equal(cleared.labelStyle, undefined);
	});

	test("entering text mode for a shape satisfies takesKeys(mode)", () => {
		const editing = editorModeReducer(initialEditorMode, {
			type: "startTool",
			start: {
				tool: "text",
				layerId: null,
				initialTextEdit: { layerId: "shape-1", cursorIndex: 0 },
			},
		});
		assert.equal(takesKeys(editing.mode), true);
		const ended = editorModeReducer(editing, { type: "endTool" });
		assert.equal(takesKeys(ended.mode), false);
	});
});
