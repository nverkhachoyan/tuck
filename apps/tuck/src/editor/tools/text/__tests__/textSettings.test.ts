/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import type { EditorDocument } from "../../../document/document";
import {
	editorModeReducer,
	initialEditorMode,
	takesKeys,
} from "../../../editorMode";
import { addShape, setShapeStyle } from "../../../layers/shape/shapeEdits";
import { defaultTextStyle } from "../../../layers/text/text";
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
			defaultTextStyle,
		);
	});

	test("persists valid fontWeight on dual-weight fonts and strips it on legacy or single-weight saves", () => {
		const legacy = parseTextStyle({
			font: "classic",
			color: "#FFFFFF",
			outlineColor: "#000000",
			backgroundColor: null,
			align: "center",
		});
		assert.deepEqual(legacy, defaultTextStyle);
		assert.equal("fontWeight" in legacy, false);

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
});

describe("withTextEdit and fontEdit", () => {
	test("takes the style an edit changed, but not its text", () => {
		const style = withTextEdit(defaultTextStyle, {
			text: "hello",
			font: "marker",
			outlineColor: null,
		});
		assert.deepEqual(style, {
			...defaultTextStyle,
			font: "marker",
			outlineColor: null,
		});
		assert.equal("text" in style, false);
	});

	test("adds fontWeight starting from defaultTextStyle, preserves across markup fonts, and clears on single-weight switch", () => {
		const sans = withTextEdit(defaultTextStyle, fontEdit("sans"));
		assert.equal(sans.font, "sans");
		assert.equal("fontWeight" in sans, false);

		const boldSans = withTextEdit(sans, { fontWeight: "bold" });
		assert.equal(boldSans.font, "sans");
		assert.equal(boldSans.fontWeight, "bold");

		const boldRounded = withTextEdit(boldSans, fontEdit("rounded"));
		assert.equal(boldRounded.font, "rounded");
		assert.equal(boldRounded.fontWeight, "bold");

		const backToClassic = withTextEdit(boldRounded, { font: "classic" });
		assert.equal(backToClassic.font, "classic");
		assert.equal("fontWeight" in backToClassic, false);
		assert.deepEqual(fontEdit("classic"), {
			font: "classic",
			fontWeight: undefined,
		});

		const unbolded = withTextEdit(boldSans, { fontWeight: undefined });
		assert.equal(unbolded.font, "sans");
		assert.equal("fontWeight" in unbolded, false);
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
