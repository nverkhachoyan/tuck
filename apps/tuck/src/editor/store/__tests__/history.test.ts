/// <reference types="node" />

import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { layerBounds } from "../../canvas/selection/layerBounds";
import { createBlankDocument } from "../../document/document";
import type { DrawingLayer, Stroke } from "../../layers/drawing/drawing";
import { neutralAdjustments } from "../../layers/image/adjustments";
import { createLoupeLayer, type LoupeLayer } from "../../layers/loupe/loupe";
import {
	connectorPortPoint,
	defaultLayerBox,
} from "../../layers/shape/connectorBindings";
import { createShapeLayer, type ShapeLayer } from "../../layers/shape/shape";
import { MAX_HISTORY, stepsByMark } from "../history";
import {
	selectAppDocument,
	selectCanRedo,
	selectCanUndo,
	selectSelectedLayerId,
} from "../selectors";
import { createTestStore, photo, storeWithText, textLayers } from "./testStore";

describe("history", () => {
	test("undoing an add removes the text and restores the selection", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		actions.undo();
		assert.equal(textLayers(store).length, 0);
		assert.equal(selectSelectedLayerId(store.getState()), null);

		actions.redo();
		assert.deepEqual(textLayers(store), [text]);
		assert.equal(selectSelectedLayerId(store.getState()), text.id);
	});

	test("undoing a delete brings the layer back selected", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		actions.deleteLayer(text.id);
		actions.undo();
		assert.deepEqual(textLayers(store), [text]);
		assert.equal(selectSelectedLayerId(store.getState()), text.id);
	});

	test("undoing a hide shows the layer selected again", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		actions.setLayerHidden(text.id, true);
		actions.undo();
		assert.deepEqual(textLayers(store), [text]);
		assert.equal(selectSelectedLayerId(store.getState()), text.id);
	});

	test("one undo puts back a loupe's size and source after a resize", () => {
		const store = createTestStore();
		const actions = store.getState().actions;
		const loupe = createLoupeLayer(
			{ x: 400, y: 250, width: 200, height: 100 },
			{ source: { x: 300, y: -100 } },
		);
		const document = photo();
		actions.openDocument(
			{ ...document, layers: [...document.layers, loupe] },
			"project-1",
		);
		actions.resizeBox(
			loupe.id,
			{ ...loupe.transform, x: 530 },
			260,
			100,
			defaultLayerBox,
		);
		const resized = store.getState().document?.layers.at(-1) as LoupeLayer;
		assert.deepEqual(resized.source, { x: 270, y: -100 });
		actions.undo();
		assert.deepEqual(store.getState().document?.layers.at(-1), loupe);
		assert.equal(selectCanUndo(store.getState()), false);
	});

	test("one undo restores an aimed loupe or callout (and bound connector) after rotation or pinch", () => {
		const store = createTestStore();
		const actions = store.getState().actions;
		const loupe = createLoupeLayer(
			{ x: 500, y: 300, width: 160, height: 160 },
			{ source: { x: -180, y: 30 } },
		);
		const callout = createShapeLayer(
			"callout",
			{ x: 600, y: 500, rotation: 0, width: 180, height: 100 },
			{ color: "#FF3B30", strokeWidth: 6, tail: { x: -160, y: 70 } },
		);
		const port = connectorPortPoint(callout, "right", layerBounds);
		const arrow = createShapeLayer(
			"arrow",
			{
				x: (port.x + 900) / 2,
				y: (port.y + 500) / 2,
				rotation: 0,
				width: 900 - port.x,
				height: 0,
			},
			{
				color: "#0A84FF",
				strokeWidth: 6,
				routing: "elbow",
				startBinding: { layerId: callout.id, anchor: "right" },
			},
		);
		actions.openDocument(
			{
				...createBlankDocument(1200, 800, "#FFFFFF"),
				layers: [loupe, callout, arrow],
			},
			"project-1",
		);
		const beforeLoupe = store.getState().document;
		actions.transformLayer(
			loupe.id,
			{ ...loupe.transform, scaleX: 1.5, scaleY: 1.5, rotation: Math.PI / 2 },
			layerBounds,
			{ x: 0, y: 0 },
		);
		const afterLoupe = store.getState().document;
		assert.ok(afterLoupe);
		assert.notDeepEqual(
			(afterLoupe.layers[0] as LoupeLayer).source,
			loupe.source,
		);
		actions.undo();
		assert.equal(store.getState().document, beforeLoupe);
		actions.redo();
		assert.equal(store.getState().document, afterLoupe);

		const beforeCallout = store.getState().document;
		actions.transformLayer(
			callout.id,
			{ ...callout.transform, rotation: Math.PI / 3 },
			layerBounds,
		);
		const afterCallout = store.getState().document;
		assert.ok(afterCallout && callout.shape === "callout");
		assert.notDeepEqual(
			(afterCallout.layers[1] as ShapeLayer & { shape: "callout" }).tail,
			callout.tail,
		);
		assert.notEqual(afterCallout.layers[2], beforeCallout?.layers[2]);
		actions.undo();
		assert.equal(store.getState().document, beforeCallout);
		actions.redo();
		assert.equal(store.getState().document, afterCallout);
	});

	test("undoing a move restores the order", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		actions.addTextLayer("BOTTOM");
		const before = store.getState().document;
		actions.moveLayerEntry(text.id, null);
		assert.notEqual(store.getState().document, before);
		actions.undo();
		assert.equal(store.getState().document, before);
	});

	test("moving a group, or a layer inside it, is one undo step each", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		actions.addTextLayer("SECOND");
		const second = textLayers(store)[1];
		actions.selectLayers([text.id, second.id]);
		actions.groupSelectedLayers();
		const grouped = store.getState().document;
		const groupId = grouped?.groups?.[0].id ?? "";

		actions.moveLayerEntry(groupId, null);
		const moved = store.getState().document;
		assert.notEqual(moved, grouped);
		actions.moveLayerInGroup(text.id, second.id);
		assert.deepEqual(store.getState().document?.layers.slice(0, 2), [
			second,
			text,
		]);
		assert.deepEqual(store.getState().selectedLayerIds, [second.id, text.id]);

		actions.undo();
		assert.equal(store.getState().document, moved);
		actions.undo();
		assert.equal(store.getState().document, grouped);
	});

	test("a run of nudges to one layer is a single undo step", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		const before = store.getState().document;
		const { past } = store.getState();
		for (let i = 0; i < 5; i++)
			actions.nudgeLayer(text.id, 1, 0, defaultLayerBox);
		assert.equal(store.getState().past.length, past.length + 1);
		assert.equal(textLayers(store)[0].transform.x, text.transform.x + 5);

		actions.undo();
		assert.equal(store.getState().document, before);
	});

	test("any other change ends a run of nudges", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		actions.addTextLayer("OTHER");
		const other = textLayers(store)[1];
		const { past } = store.getState();

		actions.nudgeLayer(text.id, 1, 0, defaultLayerBox);
		actions.nudgeLayer(other.id, 1, 0, defaultLayerBox);
		actions.updateSelectedText({ color: "#FF3B30" }, defaultLayerBox);
		actions.nudgeLayer(other.id, 1, 0, defaultLayerBox);
		actions.undo();
		actions.nudgeLayer(other.id, 1, 0, defaultLayerBox);
		assert.equal(store.getState().past.length, past.length + 4);
	});

	test("a nudge that joins a run still clears the redo stack", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		actions.nudgeLayer(text.id, 1, 0, defaultLayerBox);
		actions.updateSelectedText({ color: "#FF3B30" }, defaultLayerBox);
		actions.undo();
		actions.nudgeLayer(text.id, 1, 0, defaultLayerBox);
		assert.deepEqual(store.getState().future, []);
	});

	test("undo restores the exact earlier document", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		const before = store.getState().document;
		actions.updateSelectedText({ color: "#FF3B30" }, defaultLayerBox);
		actions.transformLayer(
			text.id,
			{ ...text.transform, x: 1, rotation: 1 },
			layerBounds,
		);
		const after = store.getState().document;

		actions.undo();
		actions.undo();
		assert.equal(store.getState().document, before);

		actions.redo();
		actions.redo();
		assert.equal(store.getState().document, after);
	});

	test("a new edit after undo clears the redo stack", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		actions.updateSelectedText({ color: "#FF3B30" }, defaultLayerBox);
		actions.undo();
		actions.updateSelectedText({ color: "#34C759" }, defaultLayerBox);
		assert.deepEqual(store.getState().future, []);
	});

	test("selecting and no-op edits aren't recorded", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		const { past } = store.getState();
		actions.selectLayer(null);
		actions.selectLayer(text.id);
		actions.updateSelectedText(
			{ text: text.text, align: text.align },
			defaultLayerBox,
		);
		actions.moveLayerEntry(
			text.id,
			store.getState().document?.layers[0].id ?? null,
		);
		actions.nudgeLayer(text.id, 0, 0, defaultLayerBox);
		actions.setLayerHidden(text.id, false);
		actions.deleteLayer("missing");
		assert.equal(store.getState().past, past);
	});

	test("no-op transforms preserve history and redo", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		actions.updateSelectedText({ color: "#FF3B30" }, defaultLayerBox);
		actions.undo();
		const before = store.getState();

		actions.transformLayer(text.id, text.transform, layerBounds);
		assert.equal(store.getState(), before);

		actions.transformLayer("missing", { ...text.transform, x: 1 }, layerBounds);
		assert.equal(store.getState(), before);
	});

	test("only the most recent steps can be undone", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		const documents = [store.getState().document];
		for (let x = 1; x <= MAX_HISTORY + 5; x++) {
			actions.transformLayer(text.id, { ...text.transform, x }, layerBounds);
			documents.push(store.getState().document);
		}
		assert.equal(store.getState().past.length, MAX_HISTORY);

		while (store.getState().past.length > 0) actions.undo();
		assert.equal(store.getState().document, documents.at(-1 - MAX_HISTORY));

		while (store.getState().future.length > 0) actions.redo();
		assert.equal(store.getState().document, documents.at(-1));
		assert.equal(store.getState().past.length, MAX_HISTORY);
	});

	test("opening or closing a document clears history", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		actions.duplicateSelectedLayer();
		actions.undo();
		actions.openDocument(photo(), "project-1");
		assert.deepEqual(store.getState().past, []);
		assert.deepEqual(store.getState().future, []);

		actions.addTextLayer("x");
		actions.closeDocument();
		assert.deepEqual(store.getState().past, []);
	});

	test("undo and redo with nothing to step to change nothing", () => {
		const store = createTestStore();
		const actions = store.getState().actions;
		actions.openDocument(photo(), "project-1");
		const before = store.getState();
		actions.undo();
		actions.redo();
		assert.equal(store.getState(), before);
	});

	test("undo and redo restore a selection of several layers", () => {
		const { store, text: a } = storeWithText();
		const actions = store.getState().actions;
		actions.addTextLayer("B");
		const [, b] = textLayers(store);
		actions.selectLayers([a.id, b.id]);

		actions.setLayerHidden(a.id, true);
		assert.deepEqual(store.getState().selectedLayerIds, [b.id]);

		actions.undo();
		assert.deepEqual(store.getState().selectedLayerIds, [a.id, b.id]);

		actions.redo();
		assert.deepEqual(store.getState().selectedLayerIds, [b.id]);
	});
});
describe("tool sessions", () => {
	const pen = (points: number[]): Stroke & { type: "pen" } => ({
		type: "pen",
		color: "#FF3B30",
		width: 10,
		points,
	});

	test("committing makes a session's changes one undo step", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		const before = store.getState().document;
		const pastLength = store.getState().past.length;
		actions.beginToolSession();
		actions.drawStroke(pen([0, 0, 100, 100]));
		actions.drawStroke(pen([100, 100, 200, 0]));
		actions.commitToolSession();
		assert.equal(store.getState().toolSession, null);
		assert.equal(store.getState().past.length, pastLength + 1);

		actions.undo();
		assert.equal(store.getState().document, before);
		assert.equal(selectSelectedLayerId(store.getState()), text.id);
	});

	const drawingsIn = (store: ReturnType<typeof createTestStore>) =>
		(store.getState().document?.layers ?? []).filter(
			(layer): layer is DrawingLayer => layer.type === "drawing",
		);

	test("a Pen session keeps one undo step per mark", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		actions.selectLayer(null);
		const steps = store.getState().past.length;
		actions.beginToolSession(false, "marks");
		actions.drawStroke(pen([0, 0, 10, 0]));
		const a = selectSelectedLayerId(store.getState());
		actions.drawStroke(pen([10, 0, 20, 0]), a);
		actions.drawStroke(pen([20, 0, 30, 0]), a);
		actions.drawStroke(pen([200, 200, 210, 200]));
		const b = selectSelectedLayerId(store.getState());
		actions.drawStroke(pen([210, 200, 220, 200]), b);
		actions.commitToolSession();
		assert.equal(store.getState().past.length, steps + 2);

		actions.undo();
		assert.deepEqual(
			drawingsIn(store).map((drawing) => drawing.strokes.length),
			[3],
		);
		assert.equal(selectSelectedLayerId(store.getState()), null);
		actions.undo();
		assert.equal(drawingsIn(store).length, 0);
		actions.redo();
		assert.equal(drawingsIn(store).length, 1);
		actions.redo();
		assert.deepEqual(
			drawingsIn(store).map((drawing) => drawing.strokes.length),
			[3, 2],
		);
	});

	test("a mark's step follows the layer it changed, not a tap that moved the selection", () => {
		const style = { color: "#FF3B30", strokeWidth: 12 };
		const place = { x: 400, y: 300, rotation: 0, width: 200, height: 100 };
		const { store } = storeWithText();
		const actions = store.getState().actions;
		const steps = store.getState().past.length;
		actions.beginToolSession(false, "marks");
		actions.addShape("rectangle", place, style);
		const a = selectSelectedLayerId(store.getState()) ?? "";
		actions.setShapeStyle(a, { color: "#0A84FF" });
		// Deselecting before the next box leaves A's restyle with A.
		actions.selectLayer(null);
		actions.addShape("ellipse", { ...place, x: 100 }, style);
		// Selecting A again and restyling it is a step apart from B.
		actions.selectLayer(a);
		actions.setShapeStyle(a, { strokeWidth: 4 });
		actions.commitToolSession();
		assert.equal(store.getState().past.length, steps + 3);

		const shapesNow = () =>
			(store.getState().document?.layers ?? []).flatMap((layer) =>
				layer.type === "shape"
					? [[layer.shape, layer.color, layer.strokeWidth]]
					: [],
			);
		actions.undo();
		assert.deepEqual(shapesNow(), [
			["rectangle", "#0A84FF", 12],
			["ellipse", "#FF3B30", 12],
		]);
		actions.undo();
		assert.deepEqual(shapesNow(), [["rectangle", "#0A84FF", 12]]);
		actions.undo();
		assert.deepEqual(shapesNow(), []);
	});

	test("an Eraser session keeps one undo step per swipe", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		for (const x of [0, 200, 400]) {
			actions.drawStroke(pen([x, 0, x, 100]));
		}
		actions.selectLayer(null);
		const steps = store.getState().past.length;
		actions.beginToolSession(false, "each");
		for (const x of [0, 200, 400]) {
			actions.eraseStroke(
				{ type: "eraser", width: 40, points: [x, 0, x, 100] },
				null,
			);
		}
		assert.equal(drawingsIn(store).length, 0);
		actions.commitToolSession();
		assert.equal(store.getState().past.length, steps + 3);
		actions.undo();
		assert.equal(drawingsIn(store).length, 1);
	});

	test("undo after a kept session restores the starting selection", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		assert.equal(selectSelectedLayerId(store.getState()), text.id);
		actions.beginToolSession(false, "marks");
		actions.drawStroke(pen([0, 0, 10, 0]));
		actions.drawStroke(pen([200, 0, 210, 0]));
		actions.commitToolSession();
		actions.undo();
		assert.equal(selectSelectedLayerId(store.getState()), text.id);
	});

	test("restyling the mark it opened on joins that mark's step", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		actions.drawStroke(pen([0, 0, 10, 0]));
		const mark = selectSelectedLayerId(store.getState()) ?? "";
		const steps = store.getState().past.length;
		actions.beginToolSession(false, "marks");
		actions.restyleDrawing(mark, { color: "#0A84FF" });
		actions.drawStroke({ ...pen([10, 0, 20, 0]), color: "#0A84FF" }, mark);
		actions.commitToolSession();
		assert.equal(store.getState().past.length, steps + 1);
	});

	test("canceling a kept session still restores its start as one redo step", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		const before = store.getState().document;
		actions.beginToolSession(false, "marks");
		actions.drawStroke(pen([0, 0, 10, 0]));
		actions.drawStroke(pen([200, 0, 210, 0]));
		actions.cancelToolSession();
		assert.equal(store.getState().document, before);
		actions.redo();
		assert.equal(drawingsIn(store).length, 2);
	});

	test("a kept session that changed nothing leaves the history alone", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		const { past } = store.getState();
		actions.beginToolSession(false, "each");
		actions.commitToolSession();
		assert.equal(store.getState().past, past);
	});

	test("a kept session longer than the history keeps what fits", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		actions.beginToolSession(false, "marks");
		for (let i = 0; i < MAX_HISTORY + 5; i++) {
			actions.drawStroke(pen([i * 3, 0, i * 3 + 1, 0]));
		}
		actions.commitToolSession();
		assert.equal(store.getState().past.length, MAX_HISTORY);
	});

	test("undo and redo stop at the session's start while it's open", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		actions.beginToolSession(false, "each");
		actions.drawStroke(pen([0, 0, 10, 0]));
		actions.undo();
		assert.equal(selectCanUndo(store.getState()), false);
		actions.redo();
		assert.equal(selectCanRedo(store.getState()), false);
		actions.commitToolSession();
	});

	test("stepsByMark merges a mark's consecutive steps, and keeps a return to an earlier mark apart", () => {
		// Each a different canvas, so no mark ends as it began.
		let shade = 0;
		const snapshot = (selectedLayerId: string | null) => ({
			document: createBlankDocument(10, 10, `#0000${shade++}0`),
			selectedLayerIds: selectedLayerId ? [selectedLayerId] : [],
		});
		// The steps before each change; the mark after each is the next
		// snapshot's selection, and the last's is `current`'s.
		const steps = [snapshot(null), snapshot("a"), snapshot("a"), snapshot("b")];
		assert.deepEqual(stepsByMark(steps, snapshot("b")), [steps[0], steps[2]]);
		const back = [snapshot(null), snapshot("a"), snapshot("b")];
		assert.equal(stepsByMark(back, snapshot("a")).length, 3);
	});

	test("a shape drawn, restyled, and deleted in a kept session leaves no undo step", () => {
		const style = { color: "#FF3B30", strokeWidth: 12 };
		const place = { x: 400, y: 300, rotation: 0, width: 200, height: 100 };
		const { store } = storeWithText();
		const actions = store.getState().actions;
		const { past } = store.getState();
		actions.beginToolSession(false, "marks");
		actions.addShape("rectangle", place, style);
		const shape = selectSelectedLayerId(store.getState()) ?? "";
		actions.setShapeStyle(shape, { color: "#0A84FF" });
		actions.deleteLayer(shape);
		actions.commitToolSession();
		assert.deepEqual(store.getState().past, past);
	});

	test("a mark deleted in a kept session keeps the marks drawn before it", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		const steps = store.getState().past.length;
		actions.beginToolSession(false, "marks");
		actions.drawStroke(pen([0, 0, 10, 0]));
		actions.drawStroke(pen([200, 0, 210, 0]));
		actions.deleteLayer(selectSelectedLayerId(store.getState()) ?? "");
		actions.commitToolSession();
		assert.equal(store.getState().past.length, steps + 1);
		actions.undo();
		assert.equal(drawingsIn(store).length, 0);
	});

	test("a mark drawn and deleted between edits to another mark doesn't split it", () => {
		const style = { color: "#FF3B30", strokeWidth: 12 };
		const place = { x: 400, y: 300, rotation: 0, width: 200, height: 100 };
		const { store } = storeWithText();
		const actions = store.getState().actions;
		const { past } = store.getState();
		actions.beginToolSession(false, "marks");
		actions.addShape("rectangle", place, style);
		const first = selectSelectedLayerId(store.getState()) ?? "";
		actions.addShape("ellipse", place, style);
		const second = selectSelectedLayerId(store.getState()) ?? "";
		actions.deleteLayer(second);
		actions.setShapeStyle(first, { color: "#0A84FF" });
		actions.commitToolSession();
		assert.equal(store.getState().past.length, past.length + 1);
		actions.beginToolSession(false, "marks");
		actions.addShape("rectangle", place, style);
		const third = selectSelectedLayerId(store.getState()) ?? "";
		actions.addShape("ellipse", place, style);
		const fourth = selectSelectedLayerId(store.getState()) ?? "";
		actions.deleteLayer(fourth);
		actions.deleteLayer(third);
		actions.commitToolSession();
		assert.equal(store.getState().past.length, past.length + 1);
	});

	test("the app sees where a previewing session started, until it's committed", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		const before = store.getState().document;
		actions.beginToolSession(true);
		actions.drawStroke(pen([0, 0, 100, 100]));
		assert.notEqual(store.getState().document, before);
		assert.equal(selectAppDocument(store.getState()), before);
		actions.commitToolSession();
		assert.equal(
			selectAppDocument(store.getState()),
			store.getState().document,
		);
	});

	test("the app sees a session's changes as they're made, unless it previews", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		actions.beginToolSession();
		actions.drawStroke(pen([0, 0, 100, 100]));
		assert.equal(
			selectAppDocument(store.getState()),
			store.getState().document,
		);
	});

	test("canceling restores where the session started", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		const { document: before, past } = store.getState();
		actions.beginToolSession();
		actions.drawStroke(pen([0, 0, 100, 100]));
		actions.deleteLayer(text.id);
		actions.cancelToolSession();
		assert.equal(store.getState().document, before);
		assert.equal(selectSelectedLayerId(store.getState()), text.id);
		assert.deepEqual(store.getState().past, past);
		assert.equal(store.getState().toolSession, null);
	});

	test("redo brings a canceled session back as one step", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		const before = store.getState().document;
		actions.beginToolSession();
		actions.drawStroke(pen([0, 0, 100, 100]));
		actions.deleteLayer(text.id);
		const { document: canceled, selectedLayerIds } = store.getState();
		actions.cancelToolSession();
		assert.equal(selectCanRedo(store.getState()), true);

		actions.redo();
		assert.equal(store.getState().document, canceled);
		assert.deepEqual(store.getState().selectedLayerIds, selectedLayerIds);
		actions.undo();
		assert.equal(store.getState().document, before);
	});

	test("a change made as a session opens isn't one to undo", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		const { document: before, past } = store.getState();
		actions.beginToolSession(true);
		actions.setMask("photo", "file:///empty.png");
		const opened = store.getState().document;
		actions.startToolSessionHere();
		assert.equal(selectCanUndo(store.getState()), false);

		actions.setMask("photo", "file:///picked.png");
		assert.equal(selectCanUndo(store.getState()), true);
		actions.undo();
		assert.equal(store.getState().document, opened);
		assert.equal(selectCanUndo(store.getState()), false);
		actions.undo();
		assert.equal(store.getState().document, opened);

		actions.cancelToolSession();
		assert.equal(store.getState().document, before);
		assert.deepEqual(store.getState().past, past);
	});

	test("canceling a previewing session leaves nothing of it to redo", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		const { document: before, past } = store.getState();
		actions.beginToolSession(true);
		actions.drawStroke(pen([0, 0, 100, 100]));
		actions.drawStroke(pen([100, 100, 200, 0]));
		actions.undo();
		actions.cancelToolSession();
		assert.equal(store.getState().document, before);
		assert.deepEqual(store.getState().past, past);
		assert.equal(selectCanRedo(store.getState()), false);
	});

	test("a previewing session that changed nothing keeps the redo steps from before it", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		actions.deleteLayer(text.id);
		actions.undo();
		const { future } = store.getState();
		actions.beginToolSession(true);
		actions.cancelToolSession();
		assert.deepEqual(store.getState().future, future);
		actions.redo();
		assert.equal(
			store.getState().document?.layers.some(({ id }) => id === text.id),
			false,
		);
	});

	test("a previewing session that changed nothing keeps the undo steps", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		actions.drawStroke(pen([0, 0, 100, 100]));
		const { document: before, past } = store.getState();
		actions.beginToolSession(true);
		actions.cancelToolSession();
		assert.equal(store.getState().document, before);
		assert.deepEqual(store.getState().past, past);
		assert.equal(selectCanUndo(store.getState()), true);
	});

	test("a previewing session undone to its start keeps the undo steps", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		const { past } = store.getState();
		actions.beginToolSession(true);
		actions.drawStroke(pen([0, 0, 100, 100]));
		actions.undo();
		actions.cancelToolSession();
		assert.deepEqual(store.getState().past, past);
	});

	test("a canceled session keeps the steps undone within it", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		actions.beginToolSession();
		actions.drawStroke(pen([0, 0, 100, 100]));
		const oneStroke = store.getState().document;
		actions.drawStroke(pen([100, 100, 200, 0]));
		const twoStrokes = store.getState().document;
		actions.undo();
		actions.cancelToolSession();

		actions.redo();
		assert.equal(store.getState().document, oneStroke);
		actions.redo();
		assert.equal(store.getState().document, twoStrokes);
	});

	test("a session without changes leaves the history alone", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		const { document, past } = store.getState();
		actions.beginToolSession();
		actions.commitToolSession();
		assert.equal(store.getState().document, document);
		assert.equal(store.getState().past, past);
	});

	test("undo stops at the session's start", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		actions.beginToolSession();
		assert.equal(selectCanUndo(store.getState()), false);
		actions.undo();
		assert.equal(textLayers(store).length, 1);

		actions.drawStroke(pen([0, 0, 100, 100]));
		assert.equal(selectCanUndo(store.getState()), true);
		actions.undo();
		actions.undo();
		assert.equal(textLayers(store).length, 1);
	});

	test("redo stops at the session's start, as undo does", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		actions.drawStroke(pen([0, 0, 100, 100]));
		actions.undo();
		const before = store.getState().document;
		actions.beginToolSession();
		assert.equal(selectCanRedo(store.getState()), false);
		actions.redo();
		assert.equal(store.getState().document, before);

		actions.drawStroke(pen([100, 100, 200, 0]));
		actions.undo();
		assert.equal(selectCanRedo(store.getState()), true);
		actions.redo();
		assert.notEqual(store.getState().document, before);
	});

	test("a session without changes leaves the redo steps from before it", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		actions.drawStroke(pen([0, 0, 100, 100]));
		const drawn = store.getState().document;
		actions.undo();
		actions.beginToolSession();
		actions.commitToolSession();
		assert.equal(selectCanRedo(store.getState()), true);
		actions.redo();
		assert.equal(store.getState().document, drawn);
	});

	test("undoing within a session, then drawing again, still commits one step", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		const before = store.getState().document;
		const pastLength = store.getState().past.length;
		actions.beginToolSession();
		actions.drawStroke(pen([0, 0, 100, 100]));
		actions.undo();
		actions.drawStroke(pen([100, 100, 200, 0]));
		actions.commitToolSession();
		assert.equal(store.getState().past.length, pastLength + 1);
		actions.undo();
		assert.equal(store.getState().document, before);
	});

	test("a session longer than the history keeps only its own step", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		const before = store.getState().document;
		actions.beginToolSession();
		for (let i = 0; i <= MAX_HISTORY; i++) {
			actions.drawStroke(pen([i, 0, i + 10, 10]));
		}
		actions.commitToolSession();
		assert.equal(store.getState().past.length, 1);
		actions.undo();
		assert.equal(store.getState().document, before);
	});

	test("opening or closing a document ends a previewing tool session", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		const next = photo();
		const another = photo();

		actions.beginToolSession(true);
		actions.drawStroke(pen([0, 0, 100, 100]));
		actions.closeDocument();
		assert.equal(store.getState().toolSession, null);
		assert.equal(selectAppDocument(store.getState()), null);

		actions.openDocument(next, "project-2");
		actions.beginToolSession(true);
		actions.drawStroke(pen([0, 0, 40, 40]));
		const previewed = store.getState().toolSession?.document;
		actions.openDocument(another, "project-3");
		assert.equal(store.getState().toolSession, null);
		assert.equal(selectAppDocument(store.getState()), another);
		// The previewing tool cancels as its screen unmounts, after the open.
		actions.cancelToolSession();
		assert.equal(store.getState().document, another);
		assert.notEqual(store.getState().document, previewed);

		actions.beginToolSession();
		assert.equal(store.getState().toolSession?.document, another);
		actions.drawStroke(pen([0, 0, 10, 10]));
		actions.commitToolSession();
		assert.equal(store.getState().past.length, 1);
		assert.equal(store.getState().past[0]?.document, another);
		assert.notEqual(store.getState().past[0]?.document, next);
	});

	test("opening or closing a document ends a tool session that commits", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		const next = photo();

		actions.beginToolSession();
		actions.drawStroke(pen([0, 0, 100, 100]));
		const previous = store.getState().toolSession?.document;
		actions.closeDocument();
		assert.equal(store.getState().toolSession, null);
		assert.equal(selectAppDocument(store.getState()), null);

		actions.openDocument(next, "project-2");
		assert.equal(store.getState().toolSession, null);
		assert.equal(selectAppDocument(store.getState()), next);
		// The tool commits as its screen unmounts, after the next document is open.
		actions.commitToolSession();
		assert.deepEqual(store.getState().past, []);
		assert.equal(store.getState().document, next);

		actions.beginToolSession();
		assert.equal(store.getState().toolSession?.document, next);
		actions.drawStroke(pen([0, 0, 20, 20]));
		actions.commitToolSession();
		assert.equal(store.getState().past.length, 1);
		assert.equal(store.getState().past[0]?.document, next);
		assert.notEqual(store.getState().past[0]?.document, previous);
	});
});

describe("a session that absorbs the step before it", () => {
	// Cut's copy, then Adjust opened on it, taking the copy into its session.
	function copyThenAdjust() {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		const before = store.getState().document;
		const pastLength = store.getState().past.length;
		actions.addCutCopy("photo", { mask: "file:///mask.png" });
		const withCopy = store.getState().document;
		const copyId = selectSelectedLayerId(store.getState()) ?? "";
		actions.beginToolSession(false, "one", true);
		const brighter = { ...neutralAdjustments, brightness: 0.3 };
		const adjust = () => actions.setAdjustments(copyId, brighter);
		return { store, actions, before, withCopy, pastLength, adjust };
	}

	test("commits the step and its own changes as one undo step", () => {
		const { store, actions, before, pastLength, adjust } = copyThenAdjust();
		adjust();
		actions.commitToolSession();
		assert.equal(store.getState().past.length, pastLength + 1);
		actions.undo();
		assert.equal(store.getState().document, before);
	});

	test("undo inside the session stops at the step it absorbed", () => {
		const { store, actions, withCopy, adjust } = copyThenAdjust();
		assert.equal(selectCanUndo(store.getState()), false);
		adjust();
		actions.undo();
		assert.equal(store.getState().document, withCopy);
		assert.equal(selectCanUndo(store.getState()), false);
	});

	test("canceling takes the step back too, and redo brings both back", () => {
		const { store, actions, before, pastLength, adjust } = copyThenAdjust();
		adjust();
		const adjusted = store.getState().document;
		actions.cancelToolSession();
		assert.equal(store.getState().document, before);
		assert.equal(store.getState().past.length, pastLength);
		actions.redo();
		assert.equal(store.getState().document, adjusted);
		actions.undo();
		assert.equal(store.getState().document, before);
	});

	test("committing with nothing changed takes the step back", () => {
		const { store, actions, before, pastLength } = copyThenAdjust();
		actions.commitToolSession();
		assert.equal(store.getState().document, before);
		assert.equal(store.getState().past.length, pastLength);
		assert.equal(store.getState().toolSession, null);
	});
});
