/// <reference types="node" />
import assert from "node:assert/strict";
import { afterEach, describe, test } from "@jest/globals";
import { createBlankDocument } from "../document/document";
import { crispShadow } from "../layers/shadow";
import { type BoxShape, createShapeLayer } from "../layers/shape/shape";
import { createTextLayer, type TextLayer } from "../layers/text/text";
import { useStore } from "../store";
import {
	clearStyleClipboard,
	copySelectedStyle,
	getStyleClipboard,
	pasteSelectedStyle,
} from "../styleClipboard";

const CANVAS = { width: 1000, height: 800 };

afterEach(() => {
	clearStyleClipboard();
	useStore.getState().actions.closeDocument();
});

describe("styleClipboard", () => {
	test("copies from a single selected layer, pastes across multi-selection in one undo step, and works across projects", () => {
		const notices: string[] = [];
		const notify = (message: string) => notices.push(message);

		const source = createTextLayer(CANVAS, "Source", {
			font: "serif",
			color: "#FF3B30",
			shadow: crispShadow(),
		});
		const targetA = createTextLayer(CANVAS, "Target A", {
			font: "classic",
			color: "#FFFFFF",
			shadow: null,
		});
		const targetB = createShapeLayer(
			"rectangle",
			{ x: 200, y: 200, rotation: 0, width: 120, height: 80 },
			{ color: "#000000", strokeWidth: 4 },
		);

		const docA = {
			...createBlankDocument(CANVAS.width, CANVAS.height, null),
			layers: [source, targetA, targetB],
		};
		const { actions } = useStore.getState();
		actions.openDocument(docA, "project-a");

		// Multi-selection cannot copy style.
		actions.selectLayers([source.id, targetA.id]);
		assert.equal(copySelectedStyle(notify), false);
		assert.equal(getStyleClipboard(), null);

		// Single selection copies style and fires notice.
		actions.selectLayer(source.id);
		assert.equal(copySelectedStyle(notify), true);
		assert.equal(getStyleClipboard()?.type, "text");
		assert.deepEqual(notices, ["Style copied"]);

		// Multi-selection paste commits in one undo step.
		actions.selectLayers([targetA.id, targetB.id]);
		assert.equal(pasteSelectedStyle(notify), true);
		assert.deepEqual(notices, ["Style copied", "Style pasted"]);
		assert.equal(useStore.getState().past.length, 1);

		const afterPaste = useStore.getState().document;
		assert.ok(afterPaste);
		assert.equal((afterPaste.layers[1] as TextLayer).font, "serif");
		assert.equal((afterPaste.layers[1] as TextLayer).color, "#FF3B30");
		assert.equal((afterPaste.layers[1] as TextLayer).text, "Target A");
		assert.equal((afterPaste.layers[2] as BoxShape).color, "#FF3B30");
		assert.deepEqual((afterPaste.layers[2] as BoxShape).shadow, crispShadow());

		// One undo restores both layers.
		actions.undo();
		const afterUndo = useStore.getState().document;
		assert.ok(afterUndo);
		assert.equal((afterUndo.layers[1] as TextLayer).font, "classic");
		assert.equal((afterUndo.layers[2] as BoxShape).color, "#000000");

		// Opening another project preserves the session style clipboard.
		const targetOtherProject = createTextLayer(CANVAS, "Other project", {
			font: "classic",
			color: "#FFFFFF",
		});
		actions.openDocument(
			{
				...createBlankDocument(CANVAS.width, CANVAS.height, null),
				layers: [targetOtherProject],
			},
			"project-b",
		);
		actions.selectLayer(targetOtherProject.id);
		assert.equal(pasteSelectedStyle(notify), true);
		const docB = useStore.getState().document;
		assert.ok(docB);
		assert.equal((docB.layers[0] as TextLayer).font, "serif");
		assert.equal((docB.layers[0] as TextLayer).color, "#FF3B30");

		// Re-pasting identical style is a no-op (no extra notice or undo step).
		const pastBeforeNoop = useStore.getState().past.length;
		const noticesBeforeNoop = notices.length;
		assert.equal(pasteSelectedStyle(notify), false);
		assert.equal(useStore.getState().past.length, pastBeforeNoop);
		assert.equal(notices.length, noticesBeforeNoop);
	});
});
