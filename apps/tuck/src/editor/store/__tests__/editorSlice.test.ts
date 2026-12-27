/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { layerBounds } from "../../canvas/selection/layerBounds";
import {
	DEFAULT_FRAME_BACKGROUND,
	GRADIENT_PRESETS,
} from "../../document/background";
import { createBlankDocument, withLayers } from "../../document/document";
import { canvasPaddingForPreset } from "../../document/documentEdits";
import { documentFraming } from "../../document/framing";
import { type Box, boundingBox } from "../../document/geometry";
import {
	createDrawingLayer,
	type DrawingLayer,
	PEN_SIZES,
	type Stroke,
} from "../../layers/drawing/drawing";
import { neutralAdjustments } from "../../layers/image/adjustments";
import {
	createImageLayer,
	type ImageLayer,
	imageFrameBounds,
} from "../../layers/image/image";
import type { Layer } from "../../layers/layer";
import { createLoupeLayer, type LoupeLayer } from "../../layers/loupe/loupe";
import {
	createRedactionBox,
	type RedactionLayer,
} from "../../layers/redaction/redaction";
import {
	connectorPortPoint,
	defaultLayerBox,
	lineEndpoints,
} from "../../layers/shape/connectorBindings";
import {
	type BoxShape,
	createShapeLayer,
	isLine,
	SHAPE_SIZES,
	type ShapeLayer,
	shapeBadgeText,
} from "../../layers/shape/shape";
import type { MaskStroke } from "../../layers/strokes";
import {
	selectSelectedLayer,
	selectSelectedLayerId,
	selectSelectedLayers,
	selectSelectedRedaction,
	selectSelectedShape,
	selectSelectedTextLayer,
} from "../selectors";
import { createTestStore, photo, storeWithText, textLayers } from "./testStore";

const firstImage = (store: ReturnType<typeof createTestStore>) =>
	store.getState().document?.layers[0] as ImageLayer;

const imageBoundsOf = (layer: ImageLayer) => {
	const { width, height } = imageFrameBounds(layer);
	const { halfWidth, halfHeight } = boundingBox(layer.transform, {
		halfWidth: width / 2,
		halfHeight: height / 2,
	});
	return {
		minX: layer.transform.x - halfWidth,
		maxX: layer.transform.x + halfWidth,
		minY: layer.transform.y - halfHeight,
		maxY: layer.transform.y + halfHeight,
	};
};

const groupBoundsOf = (layers: readonly ImageLayer[]) => {
	const bounds = layers.map(imageBoundsOf);
	return {
		minX: Math.min(...bounds.map((b) => b.minX)),
		maxX: Math.max(...bounds.map((b) => b.maxX)),
		minY: Math.min(...bounds.map((b) => b.minY)),
		maxY: Math.max(...bounds.map((b) => b.maxY)),
	};
};

describe("editorSlice", () => {
	test("opening a document replaces the previous one and clears selection", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		const next = photo();
		actions.openDocument(next, "project-2");
		assert.equal(store.getState().document, next);
		assert.equal(store.getState().key, "project-2");
		assert.equal(selectSelectedLayerId(store.getState()), null);
	});

	test("closing clears the document, its key, and selection", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		actions.closeDocument();
		assert.equal(store.getState().document, null);
		assert.equal(store.getState().key, null);
		assert.equal(selectSelectedLayerId(store.getState()), null);
	});

	test("adding text puts it on top and selects it", () => {
		const { store, text } = storeWithText();
		assert.equal(text.type, "text");
		assert.equal(text.text, "TOP TEXT");
		assert.equal(selectSelectedLayerId(store.getState()), text.id);
		assert.equal(selectSelectedTextLayer(store.getState()), text);
	});

	test("adding a photo puts it on top, fitted and unlocked, and selects it", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		actions.addImageLayer("file:///added.jpg", 8000, 6000, true);
		const added = store.getState().document?.layers.at(-1);
		assert.ok(added?.type === "image");
		assert.equal(added.uri, "file:///added.jpg");
		assert.equal(added.locked, false);
		assert.equal(added.transform.scaleX, (4000 * 0.8) / 8000);
		assert.equal(selectSelectedLayerId(store.getState()), added.id);

		actions.undo();
		assert.equal(store.getState().document?.layers.length, 2);
		assert.equal(selectSelectedLayerId(store.getState()), text.id);
		actions.redo();
		assert.equal(store.getState().document?.layers.at(-1), added);
	});

	test("adding 2 photos lands them as a centered row in one undo step and selects them in order", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		const steps = store.getState().past.length;
		actions.addImageLayers([
			{ uri: "file:///a.jpg", width: 800, height: 600, opaque: true },
			{ uri: "file:///b.png", width: 400, height: 400, opaque: false },
		]);
		const layers = store.getState().document?.layers ?? [];
		assert.equal(layers.length, 4);
		const [a, b] = layers.slice(-2) as ImageLayer[];
		assert.equal(a?.type, "image");
		assert.equal(a?.uri, "file:///a.jpg");
		assert.equal(b?.type, "image");
		assert.equal(b?.uri, "file:///b.png");
		assert.deepEqual(store.getState().selectedLayerIds, [a?.id, b?.id]);
		assert.equal(store.getState().past.length, steps + 1);
		assert.equal(a.transform.y, b.transform.y);
		assert.notEqual(a.transform.x, b.transform.x);
		const bounds = groupBoundsOf([a, b]);
		assert.ok(Math.abs((bounds.minX + bounds.maxX) / 2 - 2000) < 1e-6);
		assert.ok(Math.abs((bounds.minY + bounds.maxY) / 2 - 1500) < 1e-6);
		assert.ok(
			bounds.minX >= 0 &&
				bounds.maxX <= 4000 &&
				bounds.minY >= 0 &&
				bounds.maxY <= 3000,
		);

		actions.undo();
		assert.equal(store.getState().document?.layers.length, 2);
		assert.equal(store.getState().document?.layers.at(-1), text);

		actions.redo();
		assert.deepEqual(store.getState().selectedLayerIds, [a?.id, b?.id]);
	});

	test("adding 3 photos lands them as a row sized to fit the canvas", () => {
		const store = createTestStore();
		const actions = store.getState().actions;
		actions.openDocument(createBlankDocument(1000, 1000, null), "project-1");
		actions.addImageLayers([
			{ uri: "file:///a.jpg", width: 800, height: 600, opaque: true },
			{ uri: "file:///b.jpg", width: 600, height: 800, opaque: true },
			{ uri: "file:///c.jpg", width: 400, height: 400, opaque: true },
		]);
		const layers = store.getState().document?.layers ?? [];
		assert.equal(layers.length, 3);
		const images = layers as ImageLayer[];
		const ys = new Set(images.map((layer) => layer.transform.y));
		const xs = new Set(images.map((layer) => layer.transform.x));
		assert.equal(ys.size, 1);
		assert.equal(xs.size, 3);
		assert.deepEqual(
			store.getState().selectedLayerIds,
			images.map((layer) => layer.id),
		);
		assert.equal(store.getState().past.length, 1);
		const bounds = groupBoundsOf(images);
		assert.ok(Math.abs((bounds.minX + bounds.maxX) / 2 - 500) < 1e-6);
		assert.ok(Math.abs((bounds.minY + bounds.maxY) / 2 - 500) < 1e-6);
		assert.ok(
			bounds.minX >= 0 &&
				bounds.maxX <= 1000 &&
				bounds.minY >= 0 &&
				bounds.maxY <= 1000,
		);
	});

	test("adding 5 photos lands them as a centered grid within the canvas", () => {
		const store = createTestStore();
		const actions = store.getState().actions;
		actions.openDocument(createBlankDocument(1080, 1080, null), "project-1");
		actions.addImageLayers(
			Array.from({ length: 5 }, (_, i) => ({
				uri: `file:///${i}.jpg`,
				width: 800,
				height: 600,
				opaque: true,
			})),
		);
		const images = (store.getState().document?.layers ?? []) as ImageLayer[];
		assert.equal(images.length, 5);
		const xs = new Set(images.map((layer) => layer.transform.x));
		const ys = new Set(images.map((layer) => layer.transform.y));
		assert.equal(xs.size, 3);
		assert.equal(ys.size, 2);
		assert.deepEqual(
			store.getState().selectedLayerIds,
			images.map((layer) => layer.id),
		);
		assert.equal(store.getState().past.length, 1);
		const bounds = groupBoundsOf(images);
		assert.ok(Math.abs((bounds.minX + bounds.maxX) / 2 - 540) < 1e-6);
		assert.ok(Math.abs((bounds.minY + bounds.maxY) / 2 - 540) < 1e-6);
		assert.ok(
			bounds.minX >= 0 &&
				bounds.maxX <= 1080 &&
				bounds.minY >= 0 &&
				bounds.maxY <= 1080,
		);
		actions.undo();
		assert.equal(store.getState().document?.layers.length, 0);
	});

	test("adding no photos or without a document is ignored", () => {
		const store = createTestStore();
		const actions = store.getState().actions;
		actions.addImageLayers([
			{ uri: "file:///a.jpg", width: 1, height: 1, opaque: true },
		]);
		assert.equal(store.getState().document, null);

		actions.openDocument(photo(), "project-1");
		const before = store.getState();
		actions.addImageLayers([]);
		assert.equal(store.getState(), before);
	});

	test("adding a sticker puts it on top, marked, and selects it", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		actions.addStickerLayer("file:///sticker.png", 512, 512, false);
		const added = store.getState().document?.layers.at(-1);
		assert.ok(added?.type === "image");
		assert.equal(added.sticker, true);
		assert.equal(added.opaque, false);
		assert.equal(selectSelectedLayerId(store.getState()), added.id);

		actions.undo();
		assert.equal(store.getState().document?.layers.length, 2);
	});

	test("a blank canvas takes photos, and they move", () => {
		const store = createTestStore();
		const actions = store.getState().actions;
		actions.openDocument(createBlankDocument(1080, 1080, null), "project-1");
		actions.addImageLayer("file:///a.jpg", 400, 300, true);
		actions.addImageLayer("file:///b.jpg", 400, 300, true);
		const [first, second] = store.getState().document?.layers ?? [];
		assert.equal(selectSelectedLayerId(store.getState()), second.id);
		actions.nudgeLayer(first.id, 10, 0, defaultLayerBox);
		assert.equal(store.getState().document?.layers[0].transform.x, 550);
	});

	test("flipping a photo that leaves a redaction's copy on top keeps it selected", () => {
		const store = createTestStore();
		const actions = store.getState().actions;
		const image = createImageLayer(photo(), "b", 1000, 1000, true);
		const box = createRedactionBox(
			{ x: 1400, y: 1400, width: 400, height: 100 },
			{ type: "solid", color: "#000000" },
		);
		actions.openDocument(
			{ ...photo(), layers: [...photo().layers, image, box] },
			"project-1",
		);
		actions.selectLayer(image.id);
		actions.flipImage(image.id, () => ({ halfWidth: 500, halfHeight: 500 }));
		assert.equal(store.getState().document?.layers.length, 4);
		assert.equal(selectSelectedLayerId(store.getState()), image.id);
		assert.equal(store.getState().past.length, 1);
	});

	test("selecting a layer updates the selected text layer", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		actions.selectLayer(null);
		assert.equal(selectSelectedLayerId(store.getState()), null);
		assert.equal(selectSelectedTextLayer(store.getState()), undefined);

		actions.selectLayer(text.id);
		assert.equal(selectSelectedLayerId(store.getState()), text.id);
		assert.equal(selectSelectedTextLayer(store.getState()), text);
	});

	test("duplicating copies the selected text on top and selects the copy", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		actions.duplicateSelectedLayer();
		const [original, copy] = textLayers(store);
		assert.equal(original, text);
		assert.notEqual(copy.id, text.id);
		assert.equal(copy.text, text.text);
		assert.equal(selectSelectedLayerId(store.getState()), copy.id);
	});

	test("duplicating a step badge gives the copy the next number", () => {
		const store = createTestStore();
		const actions = store.getState().actions;
		actions.openDocument(createBlankDocument(400, 300, null), "project-1");
		actions.addShape(
			"badge",
			{ x: 50, y: 50, rotation: 0, width: 40, height: 40 },
			{ color: "#ff0000", strokeWidth: 4 },
		);
		const [badge] = store.getState().document?.layers ?? [];
		actions.selectLayer(badge.id);
		actions.duplicateSelectedLayer();
		const [original, copy] = store.getState().document?.layers ?? [];
		assert.equal(original, badge);
		assert.equal(shapeBadgeText(copy as BoxShape), "2");
		assert.equal(selectSelectedLayerId(store.getState()), copy.id);
		actions.undo();
		assert.deepEqual(store.getState().document?.layers, [badge]);
	});

	test("any layer type can be selected and duplicated", () => {
		const store = createTestStore();
		const actions = store.getState().actions;
		const document = photo();
		const sticker: ImageLayer = {
			...(document.layers[0] as ImageLayer),
			id: "sticker",
			width: 400,
			height: 400,
			locked: false,
		};
		actions.openDocument(
			{ ...document, layers: [...document.layers, sticker] },
			"project-1",
		);

		actions.selectLayer(sticker.id);
		assert.equal(selectSelectedLayer(store.getState()), sticker);
		assert.equal(selectSelectedTextLayer(store.getState()), undefined);

		actions.duplicateSelectedLayer();
		const copy = store.getState().document?.layers.at(-1);
		assert.equal(copy?.type, "image");
		assert.notEqual(copy?.id, sticker.id);
		assert.equal(selectSelectedLayerId(store.getState()), copy?.id);
	});

	test("updating text patches only the selected text layer", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		actions.addTextLayer("BOTTOM", { align: "left" });
		actions.updateSelectedText({ color: "#FF3B30" }, defaultLayerBox);

		const [first, last] = textLayers(store);
		assert.equal(first, text, "unselected layer is untouched");
		assert.equal(last.color, "#FF3B30");
		assert.equal(last.text, "BOTTOM");
	});

	test("new text takes the style it's given", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		actions.addTextLayer("BOTTOM", {
			font: "serif",
			outlineColor: null,
		});
		const last = textLayers(store).at(-1);
		assert.equal(last?.font, "serif");
		assert.equal(last?.outlineColor, null);
		assert.equal(last?.color, "#FFFFFF");
	});

	test("text updates by id, whatever is selected now", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		actions.addTextLayer("BOTTOM");
		actions.updateTextLayer(
			text.id,
			{ text: "TOP", font: "serif" },
			defaultLayerBox,
		);

		const [first, last] = textLayers(store);
		assert.equal(first.text, "TOP");
		assert.equal(first.font, "serif");
		assert.equal(last.text, "BOTTOM");
		assert.equal(selectSelectedLayerId(store.getState()), last.id);

		actions.undo();
		assert.equal(textLayers(store)[0], text, "one undo step");
	});

	test("font and background box are edited like the other styles", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		actions.updateSelectedText({ font: "marker" }, defaultLayerBox);
		actions.updateSelectedText({ backgroundColor: "#000000" }, defaultLayerBox);
		assert.equal(textLayers(store)[0].font, "marker");
		assert.equal(textLayers(store)[0].backgroundColor, "#000000");

		actions.undo();
		actions.undo();
		assert.deepEqual(textLayers(store), [text]);
	});

	test("transforms apply by id, not to whatever is selected now", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		actions.selectLayer(null);
		const transform = { x: 10, y: 20, scaleX: 2, scaleY: 2, rotation: 0.5 };

		actions.transformLayer(text.id, transform, layerBounds);

		assert.deepEqual(textLayers(store)[0].transform, transform);
		assert.equal(selectSelectedLayerId(store.getState()), null);
	});

	test("enables free resize for text and image layers only", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		actions.setLayerResizable(text.id, true);
		assert.equal(textLayers(store)[0].resizable, true);

		actions.addImageLayer("file:///added.jpg", 400, 300, true);
		const image = store.getState().document?.layers.at(-1);
		assert.equal(image?.type, "image");
		if (image?.type !== "image") return;
		actions.setLayerResizable(image.id, true);
		assert.equal(store.getState().document?.layers.at(-1)?.resizable, true);

		actions.setLayerResizable("missing", true);
		actions.setLayerResizable(text.id, true);
		assert.equal(store.getState().past.length, 4, "no-ops do not add history");
	});

	test("deleting the selected layer removes it and clears selection", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		actions.deleteLayer(text.id);
		const { document, selectedLayerIds } = store.getState();
		assert.ok(!document?.layers.some((layer) => layer.id === text.id));
		assert.equal(document?.layers.length, 1, "the photo stays");
		assert.deepEqual(selectedLayerIds, []);
	});

	test("deleting another layer keeps the selection", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		actions.addTextLayer("BOTTOM");
		const selectedLayerId = selectSelectedLayerId(store.getState());
		actions.deleteLayer(text.id);
		assert.equal(textLayers(store).length, 1);
		assert.equal(selectSelectedLayerId(store.getState()), selectedLayerId);
	});

	test("moving a layer reorders the stack and keeps the selection", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		actions.addTextLayer("BOTTOM");
		const selectedLayerId = selectSelectedLayerId(store.getState());
		actions.moveLayerEntry(text.id, selectedLayerId);
		assert.equal(textLayers(store).at(-1)?.id, text.id);
		assert.equal(selectSelectedLayerId(store.getState()), selectedLayerId);
	});

	test("hiding the selected layer clears selection; showing doesn't select", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		actions.setLayerHidden(text.id, true);
		assert.equal(textLayers(store)[0].hidden, true);
		assert.equal(selectSelectedLayerId(store.getState()), null);

		actions.setLayerHidden(text.id, false);
		assert.equal(textLayers(store)[0].hidden, false);
		assert.equal(selectSelectedLayerId(store.getState()), null);
	});

	test("hiding another layer keeps the selection", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		actions.addTextLayer("BOTTOM");
		const selectedLayerId = selectSelectedLayerId(store.getState());
		actions.setLayerHidden(text.id, true);
		assert.equal(selectSelectedLayerId(store.getState()), selectedLayerId);
	});

	test("nudging moves a layer by a document-space offset", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		actions.nudgeLayer(text.id, 5, -3, defaultLayerBox);
		const { x, y } = textLayers(store)[0].transform;
		assert.equal(x, text.transform.x + 5);
		assert.equal(y, text.transform.y - 3);
	});

	test("a locked photo can't be moved on the canvas", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		const before = store.getState();
		const photoId = before.document?.layers[0].id ?? "";
		actions.nudgeLayer(photoId, 1, 0, defaultLayerBox);
		actions.transformLayer(
			photoId,
			{
				x: 0,
				y: 0,
				scaleX: 1,
				scaleY: 1,
				rotation: 0,
			},
			layerBounds,
		);
		assert.equal(store.getState(), before);
	});

	test("the photo reorders, hides, and deletes like any layer", () => {
		const { store, text } = storeWithText();
		const actions = store.getState().actions;
		const photoId = store.getState().document?.layers[0].id ?? "";
		const ids = () =>
			store.getState().document?.layers.map((layer) => layer.id);

		actions.moveLayerEntry(photoId, text.id);
		assert.deepEqual(ids(), [text.id, photoId]);
		actions.setLayerHidden(photoId, true);
		assert.equal(store.getState().document?.layers[1].hidden, true);
		actions.deleteLayer(photoId);
		assert.deepEqual(ids(), [text.id]);
		actions.deleteLayer(text.id);
		assert.deepEqual(ids(), []);

		actions.undo();
		actions.undo();
		assert.deepEqual(ids(), [text.id, photoId]);
	});

	test("an unlocked photo moves; locking it again clears its selection", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		const photoId = store.getState().document?.layers[0].id ?? "";
		actions.setLayerLocked(photoId, false);
		actions.selectLayer(photoId);
		actions.nudgeLayer(photoId, 10, 0, defaultLayerBox);
		const moved = store.getState().document?.layers[0];
		assert.equal(moved?.transform.x, 2010);

		actions.setLayerLocked(photoId, true);
		assert.equal(store.getState().document?.layers[0].locked, true);
		assert.equal(selectSelectedLayerId(store.getState()), null);
		actions.undo();
		assert.equal(selectSelectedLayerId(store.getState()), photoId);
	});

	test("reframing is one undo step, and an unchanged framing isn't one", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		const before = store.getState();
		const framing = documentFraming(before.document ?? photo());
		actions.reframe(framing, false, defaultLayerBox);
		assert.equal(store.getState(), before);

		actions.reframe(
			{ ...framing, width: 2000, height: 1000 },
			false,
			defaultLayerBox,
		);
		assert.equal(store.getState().document?.width, 2000);
		assert.equal(store.getState().document?.height, 1000);
		actions.undo();
		assert.equal(store.getState().document, before.document);
	});

	test("the background can be set and undone", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		const before = store.getState();
		actions.setBackground(null);
		assert.equal(store.getState(), before);
		actions.setBackground("#FFFFFF");
		assert.equal(store.getState().document?.background, "#FFFFFF");
		actions.setBackground(GRADIENT_PRESETS[3].background);
		assert.deepEqual(
			store.getState().document?.background,
			GRADIENT_PRESETS[3].background,
		);
		actions.undo();
		assert.equal(store.getState().document?.background, "#FFFFFF");
		actions.undo();
		assert.equal(store.getState().document?.background, null);
	});

	test("padCanvas and applyCanvasFrame each commit and undo in a single atomic step", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		const start = store.getState().document;
		const beforePast = store.getState().past.length;
		assert.ok(start);
		const padS = canvasPaddingForPreset(start, "s");
		actions.padCanvas(padS);
		assert.equal(store.getState().document?.width, start.width + padS * 2);
		assert.equal(store.getState().past.length, beforePast + 1);
		actions.undo();
		assert.equal(store.getState().document, start);

		actions.applyCanvasFrame();
		const framed = store.getState().document;
		assert.ok(framed);
		assert.equal(store.getState().past.length, beforePast + 1);
		assert.deepEqual(framed.background, DEFAULT_FRAME_BACKGROUND);
		assert.ok(framed.width > start.width);
		actions.undo();
		assert.equal(store.getState().document, start);
	});

	test("padding or framing a canvas-cropped photo undoes in one step", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		const start = store.getState().document;
		assert.ok(start);
		const [base] = start.layers;
		const cropped = {
			...start,
			height: start.height - 100,
			layers: start.layers.map((layer) => ({
				...layer,
				transform: { ...layer.transform, y: layer.transform.y - 100 },
			})),
		};
		actions.openDocument(cropped, "cropped");
		const beforePast = store.getState().past.length;
		for (const edit of [
			() => actions.padCanvas(0),
			() => actions.padCanvas(canvasPaddingForPreset(cropped, "l")),
			() => actions.applyCanvasFrame(),
		]) {
			edit();
			assert.ok(firstImage(store).crop);
			assert.equal(firstImage(store).id, base.id);
			assert.equal(store.getState().past.length, beforePast + 1);
			actions.undo();
			assert.equal(store.getState().document, cropped);
		}
	});

	test("edits without a document are ignored", () => {
		const store = createTestStore();
		const actions = store.getState().actions;
		const before = store.getState();
		actions.addTextLayer("x");
		actions.addImageLayer("x", 1, 1, true);
		actions.updateSelectedText({ text: "y" }, defaultLayerBox);
		actions.duplicateSelectedLayer();
		actions.moveLayerEntry("x", null);
		actions.moveLayerInGroup("x", null);
		actions.nudgeLayer("x", 1, 0, defaultLayerBox);
		actions.setLayerHidden("x", true);
		actions.deleteLayer("x");
		actions.undo();
		actions.redo();
		assert.equal(store.getState(), before);
	});

	test("never mutates the previous document", () => {
		const { store } = storeWithText();
		const actions = store.getState().actions;
		const document = store.getState().document;
		const snapshot = structuredClone(document);
		const id = selectSelectedLayerId(store.getState()) ?? "";
		actions.updateSelectedText({ text: "changed" }, defaultLayerBox);
		actions.addTextLayer("more");
		actions.moveLayerEntry(id, null);
		actions.setLayerHidden(id, true);
		actions.deleteLayer(id);
		assert.deepEqual(document, snapshot);
	});

	describe("drawing", () => {
		const pen = (points: number[]): Stroke & { type: "pen" } => ({
			type: "pen",
			color: "#FF3B30",
			width: 10,
			points,
		});

		function drawings(store: ReturnType<typeof createTestStore>) {
			return (store.getState().document?.layers ?? []).filter(
				(layer): layer is DrawingLayer => layer.type === "drawing",
			);
		}

		test("a stroke starts a selected drawing on top, and the next joins it", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.drawStroke(pen([0, 0, 100, 100]));
			const [drawing] = drawings(store);
			assert.equal(store.getState().document?.layers.at(-1), drawing);
			assert.equal(selectSelectedLayerId(store.getState()), drawing.id);

			actions.drawStroke(pen([100, 100, 200, 0]), drawing.id);
			assert.equal(drawings(store).length, 1);
			assert.equal(drawings(store)[0].strokes.length, 2);
			assert.equal(selectSelectedLayerId(store.getState()), drawing.id);
		});

		test("a stroke with no mark to join starts a new drawing", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.drawStroke(pen([0, 0, 100, 100]));
			actions.drawStroke(pen([0, 0, 100, 100]));
			assert.equal(drawings(store).length, 2);
		});

		const eraser = (
			points: number[],
			width = 30,
		): Stroke & { type: "eraser" } => ({
			type: "eraser",
			width,
			points,
		});

		test("separating is one undo step, and selects the first piece", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.drawStroke(pen([0, 0, 50, 0]));
			const id = selectSelectedLayerId(store.getState());
			actions.drawStroke(pen([300, 300, 350, 300]), id);
			const steps = store.getState().past.length;
			actions.separateSelectedDrawing();
			assert.equal(drawings(store).length, 2);
			assert.equal(selectSelectedLayerId(store.getState()), id);
			assert.equal(store.getState().past.length, steps + 1);
			actions.undo();
			assert.equal(drawings(store).length, 1);
			assert.equal(selectSelectedLayerId(store.getState()), id);
		});

		test("an eraser erases every drawing it crosses, with nothing selected", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.selectLayer(null);
			const before = store.getState().document;
			actions.eraseStroke(eraser([0, 0]), null);
			assert.equal(store.getState().document, before, "nothing to erase");

			actions.drawStroke(pen([0, 0, 100, 100]));
			actions.selectLayer(null);
			actions.drawStroke(pen([0, 100, 100, 0]));
			actions.selectLayer(null);
			const steps = store.getState().past.length;
			actions.eraseStroke(eraser([0, 50, 100, 50], 20), null);
			assert.deepEqual(
				drawings(store).map((drawing) =>
					drawing.strokes.map((stroke) => stroke.type),
				),
				[
					["pen", "eraser"],
					["pen", "eraser"],
				],
			);
			assert.equal(store.getState().past.length, steps + 1, "one step a swipe");
			assert.equal(selectSelectedLayerId(store.getState()), null);
		});

		test("an eraser leaves locked and hidden drawings", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.drawStroke(pen([0, 0, 100, 100]));
			actions.selectLayer(null);
			actions.drawStroke(pen([0, 100, 100, 0]));
			const [locked, hidden] = drawings(store);
			actions.setLayerLocked(locked.id, true);
			actions.setLayerHidden(hidden.id, true);
			const before = store.getState().document;
			actions.eraseStroke(eraser([0, 50, 100, 50]), null);
			assert.equal(store.getState().document, before);
		});

		test("erasing a selected drawing away clears the selection", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.drawStroke(pen([0, 0, 100, 100]));
			const [drawing] = drawings(store);
			assert.equal(selectSelectedLayerId(store.getState()), drawing.id);
			actions.eraseStroke(eraser([0, 0, 100, 100], 40), null);
			assert.equal(drawings(store).length, 0);
			assert.equal(selectSelectedLayerId(store.getState()), null);
			actions.undo();
			assert.equal(drawings(store)[0], drawing);
		});

		test("erasing a selected drawing leaves others, and it stays selected", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.drawStroke(pen([0, 100, 100, 0]));
			actions.selectLayer(null);
			actions.drawStroke(pen([0, 0, 100, 100]));
			const [other, selected] = drawings(store);
			assert.equal(selectSelectedLayerId(store.getState()), selected.id);
			actions.eraseStroke(eraser([0, 50, 100, 50], 20), selected.id);
			const [otherAfter, selectedAfter] = drawings(store);
			assert.equal(otherAfter, other);
			assert.deepEqual(
				selectedAfter.strokes.map((stroke) => stroke.type),
				["pen", "eraser"],
			);
			assert.equal(selectSelectedLayerId(store.getState()), selected.id);

			actions.eraseStroke(eraser([0, 0, 100, 100], 40), selected.id);
			assert.deepEqual(drawings(store), [other], "erased away");
			assert.equal(selectSelectedLayerId(store.getState()), null);
		});

		test("a stroke eraser swipe is one undo step", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.drawStroke(pen([0, 0, 100, 100]));
			actions.selectLayer(null);
			actions.drawStroke(pen([0, 100, 100, 0]));
			actions.selectLayer(null);
			const steps = store.getState().past.length;
			actions.eraseWholeStrokes([0, 50, 100, 50], 4, null);
			assert.equal(drawings(store).length, 0);
			assert.equal(store.getState().past.length, steps + 1);
			actions.undo();
			assert.equal(drawings(store).length, 2);
		});

		test("a stroke eraser never reaches a brushed redaction", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.paintRedaction(
				{ type: "pen", width: 20, points: [0, 50, 100, 50] },
				{ type: "solid", color: "#000000" },
			);
			const before = store.getState().document;
			actions.eraseWholeStrokes([50, 0, 50, 100], 10, null);
			assert.equal(store.getState().document, before);
		});

		test("an eraser never reaches a brushed redaction", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.paintRedaction(
				{ type: "pen", width: 20, points: [0, 50, 100, 50] },
				{ type: "solid", color: "#000000" },
			);
			const redaction = store.getState().document?.layers.at(-1);
			assert.equal(
				redaction?.type === "redaction" && redaction.shape,
				"strokes",
			);
			const before = store.getState().document;
			actions.eraseStroke(eraser([0, 50, 100, 50], 40), null);
			assert.equal(store.getState().document, before);
			if (redaction)
				actions.eraseStroke(eraser([0, 50, 100, 50], 40), redaction.id);
			assert.equal(store.getState().document, before);
		});

		test("each stroke is an undo step, back to no drawing at all", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.selectLayer(null);
			actions.drawStroke(pen([0, 0, 100, 100]));
			actions.drawStroke(pen([100, 100, 200, 0]));
			actions.undo();
			assert.equal(drawings(store)[0].strokes.length, 1);
			actions.undo();
			assert.equal(drawings(store).length, 0);
			assert.equal(selectSelectedLayerId(store.getState()), null);
		});
	});

	describe("redaction", () => {
		const black = { type: "solid", color: "#000000" } as const;
		const blur = { type: "blur", radius: 24 } as const;
		const pixels = { type: "pixelate", size: 16 } as const;
		const box = { x: 100, y: 200, width: 300, height: 50 };
		const mask = (
			points: number[],
			type: MaskStroke["type"] = "pen",
		): MaskStroke => ({ type, width: 40, points });

		function redactions(store: ReturnType<typeof createTestStore>) {
			return (store.getState().document?.layers ?? []).filter(
				(layer): layer is RedactionLayer => layer.type === "redaction",
			);
		}

		function storeWithGroup() {
			const { store, text } = storeWithText();
			const actions = store.getState().actions;
			const found = (x: number) => ({
				width: 60,
				height: 40,
				transform: { x, y: 300, scaleX: 1, scaleY: 1, rotation: 0 },
			});
			actions.addRedactionBoxes([found(200), found(500)], blur);
			const group = store.getState().document?.groups?.[0];
			assert.ok(group);
			return { store, text, group, boxes: redactions(store) };
		}

		test("a box goes on top, centered on what it covers, and is selected", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.addRedactionBox(box, black);
			const [redaction] = redactions(store);
			assert.equal(store.getState().document?.layers.at(-1), redaction);
			assert.equal(selectSelectedRedaction(store.getState()), redaction);
			assert.equal(redaction.shape === "box" && redaction.width, 300);
			assert.deepEqual(
				[redaction.transform.x, redaction.transform.y],
				[250, 225],
			);
		});

		test("a selection's redaction goes on top, over the image, and is selected", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			const image = firstImage(store);
			actions.addMaskedRedaction(
				image.id,
				"file:///selection.png",
				{ x: 0, y: 0, width: 4000, height: 3000 },
				blur,
			);
			const [redaction] = redactions(store);
			assert.equal(selectSelectedRedaction(store.getState()), redaction);
			assert.equal(redaction.shape, "mask");
			assert.deepEqual(redaction.transform, image.transform);
		});

		test("detected boxes are added unselected and undone together", () => {
			const { store, text } = storeWithText();
			const actions = store.getState().actions;
			const before = store.getState().document;
			actions.addRedactionBoxes(
				[
					{
						width: 120,
						height: 80,
						transform: {
							x: 200,
							y: 300,
							scaleX: 1,
							scaleY: 1,
							rotation: 0.2,
						},
					},
					{
						width: 60,
						height: 40,
						transform: {
							x: 500,
							y: 600,
							scaleX: 1,
							scaleY: 1,
							rotation: -0.1,
						},
					},
				],
				blur,
			);
			const added = redactions(store);
			assert.equal(added.length, 2);
			const [group] = store.getState().document?.groups ?? [];
			assert.equal(group?.name, "Find results");
			assert.deepEqual(
				group?.layerIds,
				added.map((layer) => layer.id),
			);
			assert.deepEqual(
				added.map(({ effect, transform }) => ({ effect, transform })),
				[
					{
						effect: blur,
						transform: {
							x: 200,
							y: 300,
							scaleX: 1,
							scaleY: 1,
							rotation: 0.2,
						},
					},
					{
						effect: blur,
						transform: {
							x: 500,
							y: 600,
							scaleX: 1,
							scaleY: 1,
							rotation: -0.1,
						},
					},
				],
			);
			assert.equal(selectSelectedLayerId(store.getState()), null);
			assert.equal(store.getState().past.length, 2, "one new history step");

			actions.setLayerGroupHidden(group?.id ?? "", true);
			assert.ok(
				added.every((layer) => {
					const current = store
						.getState()
						.document?.layers.find(({ id }) => id === layer.id);
					return current?.hidden;
				}),
			);
			actions.undo();
			assert.equal(store.getState().document?.groups?.length, 1);

			actions.undo();
			assert.equal(store.getState().document, before);
			assert.equal(selectSelectedLayerId(store.getState()), text.id);
		});

		test("a change to several layers at once is a mark of its own", () => {
			const { store, group } = storeWithGroup();
			const actions = store.getState().actions;
			const steps = store.getState().past.length;
			const first = redactions(store)[0];
			actions.beginToolSession(false, "marks");
			actions.setLayerGroupHidden(group.id, true);
			// Locking the group's first box doesn't join the hiding.
			actions.setLayerLocked(first.id, true);
			actions.commitToolSession();
			assert.equal(store.getState().past.length, steps + 2);

			actions.undo();
			assert.ok(redactions(store).every((layer) => layer.hidden));
			assert.ok(redactions(store).every((layer) => !layer.locked));
		});

		test("a group's boxes lock and hide together, clearing a selection among them", () => {
			const { store, text, group, boxes } = storeWithGroup();
			const actions = store.getState().actions;
			actions.selectLayer(text.id);
			actions.setLayerGroupLocked(group.id, true);
			assert.ok(redactions(store).every((layer) => layer.locked));
			assert.equal(selectSelectedLayerId(store.getState()), text.id);

			actions.setLayerGroupLocked(group.id, false);
			actions.selectLayer(boxes[1].id);
			actions.setLayerGroupHidden(group.id, true);
			assert.ok(redactions(store).every((layer) => layer.hidden));
			assert.equal(selectSelectedLayerId(store.getState()), null);

			actions.undo();
			assert.deepEqual(redactions(store), boxes);
			assert.equal(selectSelectedLayerId(store.getState()), boxes[1].id);
			actions.setLayerGroupLocked(group.id, true);
			assert.equal(selectSelectedLayerId(store.getState()), null);
		});

		test("a group's flags change nothing when its boxes already have them", () => {
			const { store, group } = storeWithGroup();
			const actions = store.getState().actions;
			const before = store.getState();
			actions.setLayerGroupHidden(group.id, false);
			actions.setLayerGroupLocked(group.id, false);
			actions.setLayerGroupLocked("missing", true);
			actions.deleteLayerGroup("missing");
			assert.equal(store.getState(), before);
		});

		test("deleting a group removes its boxes, and a selection among them", () => {
			const { store, text, group, boxes } = storeWithGroup();
			const actions = store.getState().actions;
			actions.selectLayer(boxes[0].id);
			actions.deleteLayerGroup(group.id);
			assert.deepEqual(redactions(store), []);
			assert.deepEqual(store.getState().document?.groups, []);
			assert.equal(selectSelectedLayerId(store.getState()), null);

			actions.undo();
			actions.selectLayer(text.id);
			actions.deleteLayerGroup(group.id);
			assert.equal(selectSelectedLayerId(store.getState()), text.id);
		});

		test("renaming a group is one undo step that keeps the selection", () => {
			const { store, group, boxes } = storeWithGroup();
			const actions = store.getState().actions;
			actions.selectLayer(boxes[0].id);
			const steps = store.getState().past.length;
			actions.renameLayerGroup(group.id, " Faces ");
			assert.equal(store.getState().document?.groups?.[0].name, "Faces");
			assert.equal(selectSelectedLayerId(store.getState()), boxes[0].id);
			assert.equal(store.getState().past.length, steps + 1);

			const before = store.getState();
			actions.renameLayerGroup(group.id, "Faces");
			actions.renameLayerGroup(group.id, "");
			assert.equal(store.getState(), before);

			actions.undo();
			assert.equal(store.getState().document?.groups?.[0].name, group.name);
		});

		test("resizing a box is one undo step, by id", () => {
			const { store, text } = storeWithText();
			const actions = store.getState().actions;
			actions.addRedactionBox(box, black);
			const [redaction] = redactions(store);
			actions.selectLayer(text.id);
			const steps = store.getState().past.length;
			const moved = { ...redaction.transform, x: 280 };
			actions.resizeBox(redaction.id, moved, 360, 80, defaultLayerBox);
			const [resized] = redactions(store);
			assert.equal(resized.shape === "box" && resized.width, 360);
			assert.equal(resized.shape === "box" && resized.height, 80);
			assert.deepEqual(resized.transform, moved);
			assert.equal(selectSelectedLayerId(store.getState()), text.id);
			assert.equal(store.getState().past.length, steps + 1);

			actions.undo();
			assert.deepEqual(redactions(store), [redaction]);
		});

		test("enlarging a blurred box strengthens its blur and undoes in one step", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.addRedactionBox(
				{ x: 100, y: 100, width: 200, height: 20 },
				{ type: "blur", radius: 16 },
			);
			const [redaction] = redactions(store);
			const steps = store.getState().past.length;
			actions.resizeBox(
				redaction.id,
				redaction.transform,
				400,
				200,
				defaultLayerBox,
			);
			const [resized] = redactions(store);
			assert.equal(resized.effect.type, "blur");
			assert.ok(resized.effect.type === "blur" && resized.effect.radius > 16);
			assert.equal(store.getState().past.length, steps + 1);

			actions.undo();
			assert.deepEqual(redactions(store), [redaction]);
		});

		test("enlarging a pixelated box strengthens its pixels and undoes in one step", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.addRedactionBox(
				{ x: 100, y: 100, width: 200, height: 20 },
				{ type: "pixelate", size: 35 },
			);
			const [redaction] = redactions(store);
			const steps = store.getState().past.length;
			actions.resizeBox(
				redaction.id,
				redaction.transform,
				400,
				200,
				defaultLayerBox,
			);
			const [resized] = redactions(store);
			assert.equal(resized.effect.type, "pixelate");
			assert.ok(resized.effect.type === "pixelate" && resized.effect.size > 35);
			assert.equal(store.getState().past.length, steps + 1);

			actions.undo();
			assert.deepEqual(redactions(store), [redaction]);
		});

		test("adding a wider stroke to a brushed pixelation strengthens it in one undo step", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.paintRedaction(
				{ type: "pen", width: 20, points: [0, 0, 100, 0] },
				{ type: "pixelate", size: 35 },
			);
			const [started] = redactions(store);
			const steps = store.getState().past.length;
			actions.paintRedaction(
				{ type: "pen", width: 110, points: [0, 40, 100, 40] },
				{ type: "pixelate", size: 154 },
			);
			const [joined] = redactions(store);
			assert.deepEqual(joined.effect, { type: "pixelate", size: 154 });
			assert.equal(store.getState().past.length, steps + 1);

			actions.undo();
			assert.deepEqual(redactions(store), [started]);
		});

		test("opening a saved document keeps an old pixelated box's saved pixel size untouched", () => {
			const store = createTestStore();
			const saved = createRedactionBox(
				{ x: 100, y: 100, width: 600, height: 200 },
				{ type: "pixelate", size: 35 },
			);
			store.getState().actions.openDocument(
				{
					...createBlankDocument(1600, 1000, "#FFFFFF"),
					layers: [saved],
				},
				"saved-pixelate",
			);
			assert.deepEqual(redactions(store)[0]?.effect, {
				type: "pixelate",
				size: 35,
			});
		});

		test("resizing to the same box, or no box, changes nothing", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.addRedactionBox(box, black);
			actions.paintRedaction(mask([0, 0, 100, 0]), black);
			const [boxed, brushed] = redactions(store);
			const before = store.getState().document;
			const resize = actions.resizeBox;
			resize(boxed.id, boxed.transform, 300, 50, defaultLayerBox);
			resize(boxed.id, boxed.transform, 0, 50, defaultLayerBox);
			resize(brushed.id, brushed.transform, 300, 50, defaultLayerBox);
			resize("missing", boxed.transform, 300, 50, defaultLayerBox);
			assert.equal(store.getState().document, before);
		});

		test("an empty box is ignored", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			const before = store.getState().document;
			actions.addRedactionBox({ ...box, height: 0 }, black);
			assert.equal(store.getState().document, before);
		});

		test("restyling is one undo step, and the same style isn't one", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.addRedactionBox(box, black);
			const [redaction] = redactions(store);
			const steps = store.getState().past.length;
			actions.setRedactionEffect(redaction.id, { ...black });
			assert.equal(store.getState().past.length, steps);

			actions.setRedactionEffect(redaction.id, blur);
			assert.deepEqual(redactions(store)[0].effect, blur);
			actions.setRedactionEffect(redaction.id, pixels);
			actions.setRedactionEffect(redaction.id, { ...pixels });
			assert.equal(store.getState().past.length, steps + 2);
			actions.undo();
			assert.deepEqual(redactions(store)[0].effect, blur);
			actions.undo();
			assert.deepEqual(redactions(store)[0].effect, black);
		});

		test("brush strokes join the selected brushed redaction", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.paintRedaction(mask([0, 0, 100, 0]), blur);
			actions.paintRedaction(mask([0, 50, 100, 50]), black);
			actions.paintRedaction(mask([50, 0], "eraser"), black);
			const [redaction] = redactions(store);
			assert.equal(redactions(store).length, 1);
			assert.deepEqual(redaction.effect, blur, "keeps its own style");
			assert.deepEqual(
				redaction.shape === "strokes" &&
					redaction.strokes.map((stroke) => stroke.type),
				["pen", "pen", "eraser"],
			);
		});

		test("a brush over a selected box starts a new redaction; an eraser doesn't", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.addRedactionBox(box, black);
			const before = store.getState().document;
			actions.paintRedaction(mask([0, 0], "eraser"), black);
			assert.equal(store.getState().document, before);

			actions.paintRedaction(mask([0, 0, 100, 0]), black);
			assert.deepEqual(
				redactions(store).map((layer) => layer.shape),
				["box", "strokes"],
			);
		});
	});

	describe("shapes", () => {
		const style = { color: "#FF3B30", strokeWidth: 12 };
		const place = { x: 400, y: 300, rotation: 0, width: 200, height: 100 };

		function shapes(store: ReturnType<typeof createTestStore>) {
			return (store.getState().document?.layers ?? []).filter(
				(layer): layer is ShapeLayer => layer.type === "shape",
			);
		}

		test("a shape goes on top, selected, as one undo step", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			const steps = store.getState().past.length;
			actions.addShape("ellipse", place, style);
			const [shape] = shapes(store);
			assert.equal(store.getState().document?.layers.at(-1), shape);
			assert.equal(selectSelectedShape(store.getState()), shape);
			assert.equal(shape.shape, "ellipse");
			assert.equal(store.getState().past.length, steps + 1);
		});

		test("a box needs both sides, and a line only its length", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			const before = store.getState().document;
			actions.addShape("rectangle", { ...place, height: 0 }, style);
			actions.addShape("arrow", { ...place, width: 0 }, style);
			assert.equal(store.getState().document, before);
			actions.addShape("arrow", { ...place, height: 0 }, style);
			assert.equal(shapes(store).length, 1);
		});

		test("restyling is one undo step, and the same style isn't one", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.addShape("rectangle", place, style);
			const [shape] = shapes(store);
			const steps = store.getState().past.length;
			actions.setShapeStyle(shape.id, { ...style });
			assert.equal(store.getState().past.length, steps);

			actions.setShapeStyle(shape.id, { shape: "line" });
			assert.equal(shapes(store)[0].shape, "line");
			assert.equal(store.getState().past.length, steps + 1);

			actions.setShapeStyle(shape.id, { color: "#FFFFFF" });
			assert.equal(shapes(store)[0].color, "#FFFFFF");
			assert.equal(store.getState().past.length, steps + 2);
		});

		test("restyling a drawing is one undo step, and the same style isn't one", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.drawStroke({
				type: "pen",
				color: "#FF3B30",
				width: 8,
				points: [0, 0, 100, 100],
			});
			const [drawing] =
				store
					.getState()
					.document?.layers.filter((layer) => layer.type === "drawing") ?? [];
			const steps = store.getState().past.length;
			actions.restyleDrawing(drawing.id, { color: "#FF3B30" });
			assert.equal(store.getState().past.length, steps);
			actions.restyleDrawing(drawing.id, { color: "#0A84FF" });
			assert.equal(store.getState().past.length, steps + 1);
			actions.undo();
			const after = store.getState().document?.layers.at(-1);
			assert.equal(
				after?.type === "drawing" && after.strokes[0].type === "pen"
					? after.strokes[0].color
					: null,
				"#FF3B30",
			);
		});

		test("an eraser removes each shape it passes over, as one undo step", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.addShape("rectangle", place, style);
			actions.addShape("arrow", { ...place, y: 900 }, style);
			const [box, arrow] = shapes(store);
			const steps = store.getState().past.length;
			// Across the rectangle's top edge, at y = 250, and nowhere near the arrow.
			actions.eraseStroke(
				{ type: "eraser", width: 20, points: [400, 200, 400, 300] },
				null,
			);
			assert.deepEqual(shapes(store), [arrow]);
			assert.equal(store.getState().past.length, steps + 1);
			// The arrow was selected, and still is.
			assert.equal(selectSelectedLayerId(store.getState()), arrow.id);

			actions.undo();
			assert.deepEqual(shapes(store), [box, arrow]);
		});

		test("erasing the selected shape clears the selection", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.addShape("line", place, style);
			actions.eraseStroke(
				{ type: "eraser", width: 20, points: [400, 300] },
				null,
			);
			assert.deepEqual(shapes(store), []);
			assert.equal(selectSelectedLayerId(store.getState()), null);
		});

		test("an eraser leaves locked and hidden shapes, and misses nothing else", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.addShape("line", place, style);
			actions.addShape("line", place, style);
			const [locked, hidden] = shapes(store);
			actions.setLayerLocked(locked.id, true);
			actions.setLayerHidden(hidden.id, true);
			const before = store.getState().document;
			actions.eraseStroke(
				{ type: "eraser", width: 20, points: [400, 300] },
				null,
			);
			assert.equal(store.getState().document, before);
		});

		test("one swipe erases a drawing and removes a shape together, unselected", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.addShape("line", place, style);
			actions.drawStroke({
				type: "pen",
				color: "#000000",
				width: 10,
				points: [0, 0, 100, 100],
			});
			actions.selectLayer(null);
			const steps = store.getState().past.length;
			actions.eraseStroke(
				{ type: "eraser", width: 20, points: [50, 50, 400, 300] },
				null,
			);
			assert.deepEqual(shapes(store), []);
			const drawing = store
				.getState()
				.document?.layers.find((layer) => layer.type === "drawing");
			assert.equal(
				drawing?.type === "drawing" && drawing.strokes.at(-1)?.type,
				"eraser",
			);
			assert.equal(store.getState().past.length, steps + 1);
		});

		test("resizing a line sets its length and angle", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.addShape("arrow", place, style);
			const [line] = shapes(store);
			const turned = { ...line.transform, rotation: 1 };
			actions.resizeBox(line.id, turned, 320, 60, defaultLayerBox);
			const [resized] = shapes(store);
			assert.equal(resized.shape === "arrow" && resized.length, 320);
			assert.deepEqual(resized.transform, turned);
		});
	});

	describe("adjustments", () => {
		const warm = { ...neutralAdjustments, temperature: 0.5 };
		test("adjusting is one undo step, and undo takes it back", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			const steps = store.getState().past.length;
			actions.setAdjustments("photo", warm);
			assert.deepEqual(firstImage(store).adjustments, warm);
			assert.equal(store.getState().past.length, steps + 1);
			actions.undo();
			assert.equal(firstImage(store).adjustments, undefined);
		});

		test("the same adjustments aren't a step, and none leaves them out", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.setAdjustments("photo", warm);
			const steps = store.getState().past.length;
			actions.setAdjustments("photo", { ...warm });
			assert.equal(store.getState().past.length, steps);
			actions.setAdjustments("photo", neutralAdjustments);
			assert.equal("adjustments" in firstImage(store), false);
			assert.equal(store.getState().past.length, steps + 1);
		});

		test("only images take adjustments", () => {
			const { store, text } = storeWithText();
			const actions = store.getState().actions;
			const before = store.getState().document;
			actions.setAdjustments(text.id, warm);
			actions.setAdjustments("missing", warm);
			assert.equal(store.getState().document, before);
		});
	});

	describe("setMask", () => {
		test("cutting out is one undo step, and undo brings the background back", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			const steps = store.getState().past.length;
			actions.setMask("photo", "file:///mask.png");
			assert.equal(firstImage(store).mask, "file:///mask.png");
			assert.equal(store.getState().past.length, steps + 1);
			actions.undo();
			assert.equal("mask" in firstImage(store), false);
		});

		test("the same mask isn't a step, and null takes it off", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.setMask("photo", "file:///mask.png");
			const steps = store.getState().past.length;
			actions.setMask("photo", "file:///mask.png");
			assert.equal(store.getState().past.length, steps);
			actions.setMask("photo", null);
			assert.equal("mask" in firstImage(store), false);
			assert.equal(store.getState().past.length, steps + 1);
		});

		test("only images take a mask", () => {
			const { store, text } = storeWithText();
			const actions = store.getState().actions;
			const before = store.getState().document;
			actions.setMask(text.id, "file:///mask.png");
			actions.setMask("missing", "file:///mask.png");
			assert.equal(store.getState().document, before);
		});
	});

	describe("addCutCopy", () => {
		test("selects the copy, in one undo step", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			const steps = store.getState().past.length;
			actions.addCutCopy("photo", { mask: "file:///mask.png" });
			const { document, selectedLayerIds, past } = store.getState();
			const copy = document?.layers[1] as ImageLayer;
			assert.equal(copy.type, "image");
			assert.equal(copy.mask, "file:///mask.png");
			assert.deepEqual(selectedLayerIds, [copy.id]);
			assert.equal(past.length, steps + 1);
			actions.undo();
			assert.equal(store.getState().document?.layers.length, 2);
		});

		test("a missing image adds nothing and keeps the selection", () => {
			const { store, text } = storeWithText();
			const actions = store.getState().actions;
			actions.selectLayer(text.id);
			const before = store.getState().document;
			actions.addCutCopy("missing", { mask: "file:///mask.png" });
			assert.equal(store.getState().document, before);
			assert.equal(selectSelectedLayerId(store.getState()), text.id);
		});
	});

	describe("invertMask", () => {
		test("inverting a cut is one undo step", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.setMask("photo", "file:///mask.png");
			const steps = store.getState().past.length;
			actions.invertMask("photo", "file:///inverse.png");
			assert.equal(firstImage(store).mask, "file:///inverse.png");
			assert.equal(store.getState().past.length, steps + 1);
			actions.undo();
			assert.equal(firstImage(store).mask, "file:///mask.png");
		});

		test("an image that isn't cut has nothing to invert", () => {
			const { store, text } = storeWithText();
			const actions = store.getState().actions;
			const before = store.getState().document;
			actions.invertMask("photo", "file:///inverse.png");
			actions.invertMask(text.id, "file:///inverse.png");
			assert.equal(store.getState().document, before);
		});
	});

	describe("paintMask", () => {
		const eraser: MaskStroke = { type: "eraser", width: 20, points: [10, 10] };
		const pen: MaskStroke = { type: "pen", width: 20, points: [10, 10] };

		test("erasing cuts a whole image by hand, a step at a time", () => {
			const { store, text } = storeWithText();
			const actions = store.getState().actions;
			const steps = store.getState().past.length;
			actions.paintMask("photo", eraser);
			actions.paintMask("photo", pen);
			assert.equal(firstImage(store).maskStrokes?.length, 2);
			assert.equal(store.getState().past.length, steps + 2);
			assert.equal(selectSelectedLayerId(store.getState()), text.id, "kept");
			actions.undo();
			actions.undo();
			assert.equal("maskStrokes" in firstImage(store), false);
		});

		test("keeping what's whole already isn't a step", () => {
			const { store, text } = storeWithText();
			const actions = store.getState().actions;
			const before = store.getState().document;
			actions.paintMask("photo", pen);
			actions.paintMask(text.id, eraser);
			actions.paintMask("missing", eraser);
			assert.equal(store.getState().document, before);
		});

		test("a new mask takes the strokes off", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.setMask("photo", "file:///mask.png");
			actions.paintMask("photo", pen);
			actions.setMask("photo", "file:///other.png");
			assert.equal("maskStrokes" in firstImage(store), false);
		});

		test("a mask grown from the old one can keep them", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.setMask("photo", "file:///mask.png");
			actions.paintMask("photo", pen);
			const steps = store.getState().past.length;
			actions.setMask("photo", "file:///grown.png", {
				keepStrokes: true,
			});
			assert.equal(firstImage(store).mask, "file:///grown.png");
			assert.equal(firstImage(store).maskStrokes?.length, 1);
			assert.equal(store.getState().past.length, steps + 1);
		});
	});

	describe("multi-layer selection", () => {
		test("selectLayers orders by document stack, deduplicates, and ignores missing ids", () => {
			const { store, text: a } = storeWithText();
			const actions = store.getState().actions;
			actions.addTextLayer("SECOND");
			actions.addTextLayer("THIRD");
			const [, b, c] = textLayers(store);

			actions.selectLayers([c.id, a.id, c.id, "missing"]);
			assert.deepEqual(store.getState().selectedLayerIds, [a.id, c.id]);
			const selectedBefore = selectSelectedLayers(store.getState());
			assert.deepEqual(selectedBefore, [a, c]);
			assert.equal(selectSelectedLayerId(store.getState()), null);
			assert.equal(selectSelectedLayer(store.getState()), undefined);
			assert.equal(selectSelectedTextLayer(store.getState()), undefined);
			assert.equal(selectSelectedLayers(store.getState()), selectedBefore);

			const stateBefore = store.getState();
			actions.selectLayers([c.id, "missing", a.id, a.id]);
			assert.equal(store.getState(), stateBefore);

			actions.nudgeLayer(a.id, 5, 0, defaultLayerBox);
			assert.notEqual(selectSelectedLayers(store.getState()), selectedBefore);

			actions.selectLayers([b.id]);
			assert.equal(selectSelectedLayerId(store.getState()), b.id);
			assert.equal(selectSelectedLayer(store.getState()), b);

			actions.selectLayers([]);
			assert.equal(
				selectSelectedLayers(store.getState()),
				selectSelectedLayers(store.getState()),
			);
		});

		test("toggleLayersSelected adds in document order, and removes once all are selected", () => {
			const { store, text: a } = storeWithText();
			const actions = store.getState().actions;
			actions.addTextLayer("SECOND");
			const [, b] = textLayers(store);

			actions.toggleLayersSelected([a.id]);
			assert.deepEqual(store.getState().selectedLayerIds, [a.id, b.id]);

			actions.toggleLayersSelected([b.id]);
			assert.deepEqual(store.getState().selectedLayerIds, [a.id]);

			actions.toggleLayersSelected([a.id, b.id]);
			assert.deepEqual(store.getState().selectedLayerIds, [a.id, b.id]);

			actions.toggleLayersSelected([b.id, a.id]);
			assert.deepEqual(store.getState().selectedLayerIds, []);
		});

		test("selectAll selects every visible, unlocked layer and leaves out locked and hidden ones", () => {
			const { store, text: a } = storeWithText();
			const actions = store.getState().actions;
			actions.addTextLayer("HIDDEN");
			actions.addTextLayer("LOCKED");
			actions.addTextLayer("VISIBLE");
			const [, hidden, locked, visible] = textLayers(store);
			actions.setLayerHidden(hidden.id, true);
			actions.setLayerLocked(locked.id, true);

			actions.selectAll();
			// Photo starts locked, so only `a` and `visible` are selected.
			assert.deepEqual(store.getState().selectedLayerIds, [a.id, visible.id]);
			assert.deepEqual(selectSelectedLayers(store.getState()), [a, visible]);
		});

		test("hiding, locking, or deleting one member drops only it", () => {
			const { store, text: a } = storeWithText();
			const actions = store.getState().actions;
			actions.addTextLayer("B");
			actions.addTextLayer("C");
			const [, b, c] = textLayers(store);
			actions.selectLayers([a.id, b.id, c.id]);

			actions.setLayerHidden(b.id, true);
			assert.deepEqual(store.getState().selectedLayerIds, [a.id, c.id]);

			actions.setLayerLocked(a.id, true);
			assert.deepEqual(store.getState().selectedLayerIds, [c.id]);

			actions.undo();
			assert.deepEqual(store.getState().selectedLayerIds, [a.id, c.id]);
			actions.undo();
			assert.deepEqual(store.getState().selectedLayerIds, [a.id, b.id, c.id]);

			actions.deleteLayer(b.id);
			assert.deepEqual(store.getState().selectedLayerIds, [a.id, c.id]);
		});

		test("reordering keeps selectedLayerIds in bottom-to-top document order", () => {
			const { store, text: a } = storeWithText();
			const actions = store.getState().actions;
			actions.addTextLayer("B");
			const [, b] = textLayers(store);
			actions.selectLayers([a.id, b.id]);

			actions.moveLayerEntry(a.id, b.id);
			assert.deepEqual(store.getState().selectedLayerIds, [b.id, a.id]);
		});

		test("deleteSelectedLayers removes all selected in one step and undo restores them selected", () => {
			const { store, text: a } = storeWithText();
			const actions = store.getState().actions;
			actions.addTextLayer("B");
			actions.addTextLayer("C");
			const [, b, c] = textLayers(store);
			actions.selectLayers([a.id, c.id]);
			const steps = store.getState().past.length;

			actions.deleteSelectedLayers();
			assert.deepEqual(
				textLayers(store).map((layer) => layer.id),
				[b.id],
			);
			assert.deepEqual(store.getState().selectedLayerIds, []);
			assert.equal(store.getState().past.length, steps + 1);

			actions.undo();
			assert.deepEqual(
				textLayers(store).map((layer) => layer.id),
				[a.id, b.id, c.id],
			);
			assert.deepEqual(store.getState().selectedLayerIds, [a.id, c.id]);
		});

		test("unlockSelectedLayers unlocks every selected layer in one step and keeps the selection", () => {
			const { store, text } = storeWithText();
			const actions = store.getState().actions;
			actions.setLayerLocked(text.id, true);
			actions.selectLayers(["photo", text.id]);
			const steps = store.getState().past.length;
			actions.unlockSelectedLayers();
			const { document, past, selectedLayerIds } = store.getState();
			assert.deepEqual(
				document?.layers.map((layer) => layer.locked),
				[false, false],
			);
			assert.deepEqual(selectedLayerIds, ["photo", text.id]);
			assert.equal(past.length, steps + 1);
		});

		test("duplicateSelectedLayers copies all selected on top in one step and selects copies", () => {
			const { store, text: a } = storeWithText();
			const actions = store.getState().actions;
			actions.addTextLayer("B");
			const [, b] = textLayers(store);
			actions.selectLayers([a.id, b.id]);
			const steps = store.getState().past.length;

			actions.duplicateSelectedLayers();
			const texts = textLayers(store);
			assert.equal(texts.length, 4);
			assert.deepEqual(store.getState().selectedLayerIds, [
				texts[2].id,
				texts[3].id,
			]);
			assert.equal(store.getState().past.length, steps + 1);

			actions.undo();
			assert.equal(textLayers(store).length, 2);
			assert.deepEqual(store.getState().selectedLayerIds, [a.id, b.id]);
		});

		test("duplicating a group adds its copy as a group, and one undo removes both", () => {
			const { store, text: a } = storeWithText();
			const actions = store.getState().actions;
			actions.addTextLayer("B");
			const [, b] = textLayers(store);
			actions.selectLayers([a.id, b.id]);
			actions.groupSelectedLayers();
			const before = store.getState().document;
			const steps = store.getState().past.length;

			actions.duplicateSelectedLayers();
			const { document, selectedLayerIds, past } = store.getState();
			assert.equal(document?.groups?.length, 2);
			assert.deepEqual(document?.groups?.[1].layerIds, selectedLayerIds);
			assert.equal(past.length, steps + 1);

			actions.undo();
			assert.equal(store.getState().document, before);
		});

		test("groupSelectedLayers and ungroupSelection each take one step and keep the selection", () => {
			const { store, text: a } = storeWithText();
			const actions = store.getState().actions;
			actions.addTextLayer("B");
			actions.addTextLayer("C");
			const [, b, c] = textLayers(store);
			actions.selectLayers([a.id, c.id]);
			const steps = store.getState().past.length;

			actions.groupSelectedLayers();
			const [group] = store.getState().document?.groups ?? [];
			assert.deepEqual(group?.layerIds, [a.id, c.id]);
			assert.deepEqual(
				textLayers(store).map((layer) => layer.id),
				[b.id, a.id, c.id],
			);
			assert.deepEqual(store.getState().selectedLayerIds, [a.id, c.id]);
			assert.equal(store.getState().past.length, steps + 1);

			actions.groupSelectedLayers();
			assert.equal(store.getState().past.length, steps + 1);

			actions.selectLayers([a.id]);
			actions.ungroupSelection();
			assert.equal(store.getState().document?.groups?.length, 1);

			actions.selectLayers([a.id, c.id, "photo"]);
			actions.ungroupSelection();
			assert.deepEqual(store.getState().document?.groups, []);
			assert.deepEqual(store.getState().selectedLayerIds, [
				"photo",
				a.id,
				c.id,
			]);
			assert.equal(store.getState().past.length, steps + 2);

			actions.undo();
			assert.equal(store.getState().document?.groups?.length, 1);
			actions.undo();
			assert.deepEqual(store.getState().document?.groups, []);
			assert.deepEqual(
				textLayers(store).map((layer) => layer.id),
				[a.id, b.id, c.id],
			);
		});

		test("arrangeSelectedLayers reorders the group in one step", () => {
			const { store, text: a } = storeWithText();
			const actions = store.getState().actions;
			actions.addTextLayer("B");
			actions.addTextLayer("C");
			const [, b, c] = textLayers(store);
			actions.selectLayers([a.id, b.id]);
			const steps = store.getState().past.length;

			actions.arrangeSelectedLayers("front");
			assert.deepEqual(
				textLayers(store).map((layer) => layer.id),
				[c.id, a.id, b.id],
			);
			assert.deepEqual(store.getState().selectedLayerIds, [a.id, b.id]);
			assert.equal(store.getState().past.length, steps + 1);
		});

		test("alignSelectedLayers and distributeSelectedLayers each take one step", () => {
			const { store, text: a } = storeWithText();
			const actions = store.getState().actions;
			actions.addTextLayer("B");
			actions.addTextLayer("C");
			const [, b, c] = textLayers(store);
			const widths: Record<string, number> = {
				[a.id]: 10,
				[b.id]: 20,
				[c.id]: 30,
			};
			const boxOf = (layer: Layer) => ({
				halfWidth: widths[layer.id] ?? 0,
				halfHeight: 5,
			});
			const xs = () => textLayers(store).map((layer) => layer.transform.x);
			const start = xs();
			actions.selectLayers([a.id, b.id, c.id]);
			const steps = store.getState().past.length;

			actions.alignSelectedLayers("left", boxOf);
			assert.deepEqual(xs(), [start[0] - 20, start[1] - 10, start[2]]);
			assert.equal(store.getState().past.length, steps + 1);
			assert.deepEqual(store.getState().selectedLayerIds, [a.id, b.id, c.id]);

			actions.distributeSelectedLayers("horizontal", boxOf);
			assert.equal(store.getState().past.length, steps + 2);
			actions.undo();
			assert.deepEqual(xs(), [start[0] - 20, start[1] - 10, start[2]]);
			actions.undo();
			assert.deepEqual(xs(), start);
		});

		test("tidySelectedLayers tidies the selection in one undo step and redo restores", () => {
			const store = createTestStore();
			const actions = store.getState().actions;
			actions.openDocument(createBlankDocument(1000, 1000, null), "project-1");
			actions.addTextLayer("A");
			actions.addTextLayer("B");
			actions.addTextLayer("C");
			const [a, b, c] = textLayers(store);
			const place = (id: string, x: number, y: number) =>
				actions.transformLayer(
					id,
					{
						x,
						y,
						scaleX: 1,
						scaleY: 1,
						rotation: 0,
					},
					layerBounds,
				);
			place(a.id, 100, 100);
			place(b.id, 300, 150);
			place(c.id, 200, 300);
			actions.selectLayers([a.id, b.id, c.id]);
			const before = store.getState().document;
			const steps = store.getState().past.length;
			const boxOf = (_layer: Layer): Box => ({
				halfWidth: 10,
				halfHeight: 5,
			});

			actions.tidySelectedLayers(
				{ layout: "row", gap: 10, columns: null },
				boxOf,
			);
			assert.equal(store.getState().past.length, steps + 1);
			const [afterA, afterB, afterC] = textLayers(store);
			assert.deepEqual([afterA.transform.x, afterA.transform.y], [100, 100]);
			assert.deepEqual([afterB.transform.x, afterB.transform.y], [130, 100]);
			assert.deepEqual([afterC.transform.x, afterC.transform.y], [160, 100]);
			assert.deepEqual(store.getState().selectedLayerIds, [a.id, b.id, c.id]);

			actions.undo();
			assert.equal(store.getState().document, before);
			actions.redo();
			const [redoneA, redoneB, redoneC] = textLayers(store);
			assert.deepEqual([redoneA.transform.x, redoneA.transform.y], [100, 100]);
			assert.deepEqual([redoneB.transform.x, redoneB.transform.y], [130, 100]);
			assert.deepEqual([redoneC.transform.x, redoneC.transform.y], [160, 100]);
		});

		test("fitCanvasToContent fits a blank canvas around content in one undo step", () => {
			const store = createTestStore();
			const actions = store.getState().actions;
			actions.openDocument(createBlankDocument(1000, 1000, null), "project-1");
			actions.addTextLayer("A");
			const [text] = textLayers(store);
			actions.transformLayer(
				text.id,
				{
					x: 100,
					y: 100,
					scaleX: 1,
					scaleY: 1,
					rotation: 0,
				},
				layerBounds,
			);
			const before = store.getState().document;
			const steps = store.getState().past.length;
			const boxOf = (_layer: Layer): Box => ({
				halfWidth: 20,
				halfHeight: 10,
			});

			actions.fitCanvasToContent(10, boxOf);
			const fitted = store.getState().document;
			assert.ok(fitted);
			assert.equal(fitted.width, 60);
			assert.equal(fitted.height, 40);
			assert.equal(store.getState().past.length, steps + 1);
			const [moved] = textLayers(store);
			assert.equal(moved.transform.x, 30);
			assert.equal(moved.transform.y, 20);

			actions.fitCanvasToContent(10, boxOf);
			assert.equal(store.getState().past.length, steps + 1);
			actions.undo();
			assert.equal(store.getState().document, before);
		});

		test("fitCanvasToContent is a no-op with a framing anchor", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			const before = store.getState();
			actions.fitCanvasToContent(10, () => ({
				halfWidth: 10,
				halfHeight: 5,
			}));
			assert.equal(store.getState(), before);
		});

		test("nudgeSelectedLayers coalesces a run of nudges into one undo step", () => {
			const { store, text: a } = storeWithText();
			const actions = store.getState().actions;
			actions.addTextLayer("B");
			const [, b] = textLayers(store);
			actions.selectLayers([a.id, b.id]);
			const before = store.getState().document;
			const steps = store.getState().past.length;

			for (let i = 0; i < 4; i++)
				actions.nudgeSelectedLayers(3, -2, defaultLayerBox);
			assert.equal(store.getState().past.length, steps + 1);
			const [afterA, afterB] = textLayers(store);
			assert.equal(afterA.transform.x, a.transform.x + 12);
			assert.equal(afterB.transform.y, b.transform.y - 8);

			actions.undo();
			assert.equal(store.getState().document, before);
			assert.deepEqual(store.getState().selectedLayerIds, [a.id, b.id]);
		});

		test("transformSelectedLayers updates all selected in one step", () => {
			const { store, text: a } = storeWithText();
			const actions = store.getState().actions;
			actions.addTextLayer("B");
			const [, b] = textLayers(store);
			actions.selectLayers([a.id, b.id]);
			const steps = store.getState().past.length;

			actions.transformSelectedLayers(
				{
					pivot: { x: a.transform.x, y: a.transform.y },
					dx: 50,
					dy: -25,
					scale: 1.5,
					rotation: 0,
				},
				layerBounds,
			);
			assert.equal(store.getState().past.length, steps + 1);
			const [afterA, afterB] = textLayers(store);
			assert.equal(afterA.transform.x, a.transform.x + 50);
			assert.equal(afterA.transform.scaleX, 1.5);
			assert.equal(afterB.transform.scaleY, 1.5);
		});
	});
	describe("restyling the selection", () => {
		function mixedSelection() {
			const { store, text } = storeWithText();
			const actions = store.getState().actions;
			actions.drawStroke({
				type: "pen",
				color: "#FF3B30",
				width: 10,
				points: [0, 0, 100, 100],
			});
			actions.addShape(
				"rectangle",
				{ x: 500, y: 500, rotation: 0, width: 200, height: 100 },
				{ color: "#FF3B30", strokeWidth: 12 },
			);
			actions.addRedactionBox(
				{ x: 800, y: 800, width: 100, height: 100 },
				{ type: "solid", color: "#000000" },
			);
			actions.selectAll();
			return { store, text };
		}

		test("color goes to marks, shapes, and text, and the effect to redactions, as one step", () => {
			const { store } = mixedSelection();
			const before = store.getState().document;
			const steps = store.getState().past.length;
			store.getState().actions.restyleSelectedLayers(
				{
					color: "#34C759",
					effect: { type: "blur", radius: 40 },
				},
				defaultLayerBox,
			);
			const layers = store.getState().document?.layers ?? [];
			const [drawing] = layers.filter((layer) => layer.type === "drawing");
			const [shape] = layers.filter((layer) => layer.type === "shape");
			const [redaction] = layers.filter((layer) => layer.type === "redaction");
			assert.equal(
				drawing.type === "drawing" && drawing.strokes[0].type === "pen"
					? drawing.strokes[0].color
					: null,
				"#34C759",
			);
			assert.equal(shape.type === "shape" && shape.color, "#34C759");
			assert.equal(textLayers(store)[0].color, "#34C759");
			assert.deepEqual(redaction.type === "redaction" && redaction.effect, {
				type: "blur",
				radius: 40,
			});
			assert.equal(store.getState().past.length, steps + 1);
			store.getState().actions.undo();
			assert.equal(store.getState().document, before);
		});

		test("locked layers keep their style", () => {
			const { store, text } = mixedSelection();
			const actions = store.getState().actions;
			actions.setLayerLocked(text.id, true);
			actions.selectLayers(
				(store.getState().document?.layers ?? []).map((layer) => layer.id),
			);
			actions.restyleSelectedLayers({ color: "#34C759" }, defaultLayerBox);
			assert.equal(textLayers(store)[0].color, text.color);
		});

		test("a restyle that changes nothing adds no undo step", () => {
			const { store } = mixedSelection();
			const actions = store.getState().actions;
			actions.restyleSelectedLayers({ color: "#FF3B30" }, defaultLayerBox);
			const steps = store.getState().past.length;
			actions.restyleSelectedLayers(
				{
					effect: { type: "solid", color: "#000000" },
				},
				defaultLayerBox,
			);
			actions.restyleSelectedLayers({}, defaultLayerBox);
			assert.equal(store.getState().past.length, steps);
		});

		test("width gives each mark's strokes and each shape its own tool's size, as one step", () => {
			const { store, text } = storeWithText();
			const actions = store.getState().actions;
			const mark = createDrawingLayer({
				type: "pen",
				color: "#FF3B30",
				width: 4,
				points: [0, 0, 100, 100],
			});
			const scaled = {
				...mark,
				strokes: [
					...mark.strokes,
					{
						type: "pen",
						color: "#FFD60A",
						width: 30,
						tip: "marker",
						points: [0, 50, 100, 50],
					},
					{ type: "eraser", width: 7, points: [50, 0, 50, 100] },
				],
				transform: { ...mark.transform, scaleX: 2, scaleY: 2 },
			} satisfies DrawingLayer;
			actions.addShape(
				"arrow",
				{ x: 500, y: 500, rotation: 0, width: 300, height: 0 },
				{ color: "#FF3B30", strokeWidth: 12 },
			);
			actions.addRedactionBox(
				{ x: 800, y: 800, width: 100, height: 100 },
				{ type: "solid", color: "#000000" },
			);
			const opened = store.getState().document;
			assert.ok(opened);
			actions.openDocument(
				withLayers(opened, [...opened.layers, scaled]),
				"project-1",
			);
			actions.selectAll();
			const before = store.getState().document;
			const steps = store.getState().past.length;
			actions.restyleSelectedLayers({ width: 3 }, defaultLayerBox);
			const layers = store.getState().document?.layers ?? [];
			const drawing = layers.find((layer) => layer.id === scaled.id);
			const shape = layers.find((layer) => layer.type === "shape");
			const redaction = layers.find((layer) => layer.type === "redaction");
			assert.deepEqual(
				drawing?.type === "drawing" &&
					drawing.strokes.map((stroke) => stroke.width),
				[(PEN_SIZES.pen[3] * 3000) / 2, (PEN_SIZES.marker[3] * 3000) / 2, 7],
			);
			assert.equal(
				shape?.type === "shape" && shape.strokeWidth,
				SHAPE_SIZES[3] * 3000,
			);
			assert.equal(textLayers(store)[0].fontSize, text.fontSize);
			assert.equal(
				redaction,
				before?.layers.find((layer) => layer.type === "redaction"),
			);
			assert.equal(store.getState().past.length, steps + 1);
			actions.undo();
			assert.equal(store.getState().document, before);
		});

		test("font and align restyle multi-selected text layers and normalize single-weight fontWeight in one undo step", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.addTextLayer("SECOND", {
				font: "mono",
				fontWeight: "bold",
				align: "right",
			});
			actions.selectAll();
			const before = store.getState().document;
			const steps = store.getState().past.length;

			actions.restyleSelectedLayers(
				{ font: "serif", align: "left" },
				defaultLayerBox,
			);
			const [first, second] = textLayers(store);
			assert.equal(first.font, "serif");
			assert.equal("fontWeight" in first, false);
			assert.equal(first.align, "left");
			assert.equal(second.font, "serif");
			assert.equal("fontWeight" in second, false);
			assert.equal(second.align, "left");
			assert.equal(store.getState().past.length, steps + 1);

			actions.undo();
			assert.equal(store.getState().document, before);
		});

		describe("a photo's blur scaled along with it", () => {
			const enlarge = {
				pivot: { x: 850, y: 850 },
				dx: 0,
				dy: 0,
				scale: 4,
				rotation: 0,
			};
			// No fonts are loaded to lay the text out.
			const boxOf = () => ({ halfWidth: 50, halfHeight: 50 });
			const effectsIn = (store: ReturnType<typeof createTestStore>) =>
				(store.getState().document?.layers ?? []).flatMap((layer) =>
					layer.type === "redaction" ? [layer.effect] : [],
				);
			function blurredText() {
				const { store } = storeWithText();
				const { actions } = store.getState();
				actions.addRedactionBox(
					{ x: 800, y: 800, width: 100, height: 100 },
					{ type: "blur", radius: 8 },
				);
				actions.selectAll();
				return { store, actions };
			}

			test("grows, and undo and redo take the growth along", () => {
				const { store, actions } = blurredText();
				actions.transformSelectedLayers(enlarge, boxOf);
				assert.deepEqual(effectsIn(store), [{ type: "blur", radius: 128 }]);
				actions.undo();
				assert.deepEqual(effectsIn(store), [{ type: "blur", radius: 8 }]);
				actions.redo();
				assert.deepEqual(effectsIn(store), [{ type: "blur", radius: 128 }]);
			});

			test("grows in the copy alone when it's duplicated larger", () => {
				const { store, actions } = blurredText();
				actions.duplicateLayersAt(
					store.getState().selectedLayerIds,
					enlarge,
					defaultLayerBox,
				);
				assert.deepEqual(effectsIn(store), [
					{ type: "blur", radius: 8 },
					{ type: "blur", radius: 32 },
				]);
			});

			test("grows as what it covers is enlarged alone, undone in one step", () => {
				const { store, actions } = blurredText();
				const [text] = textLayers(store);
				const before = store.getState().document;
				const { x, y } = text.transform;
				const scale = 4;
				actions.transformLayer(
					text.id,
					{ x, y, scaleX: scale, scaleY: scale, rotation: 0 },
					// Over the redaction, wherever the text was put.
					() => ({ halfWidth: 1000, halfHeight: 1000 }),
				);
				assert.deepEqual(effectsIn(store), [{ type: "blur", radius: 32 }]);
				actions.undo();
				assert.equal(store.getState().document, before);
			});

			test("stays as large in a plain duplicate", () => {
				const { store, actions } = blurredText();
				actions.transformSelectedLayers(enlarge, boxOf);
				actions.duplicateLayersAt(
					store.getState().selectedLayerIds,
					{
						...enlarge,
						dx: 20,
						scale: 1,
					},
					defaultLayerBox,
				);
				assert.deepEqual(effectsIn(store), [
					{ type: "blur", radius: 128 },
					{ type: "blur", radius: 128 },
				]);
			});
		});

		test("duplicateLayersAt takes a locked redaction that's selected too, in one step", () => {
			const { store, text } = storeWithText();
			const { actions } = store.getState();
			actions.addRedactionBox(
				{ x: 800, y: 800, width: 100, height: 100 },
				{ type: "blur", radius: 8 },
			);
			const redaction = store.getState().document?.layers.at(-1);
			assert.ok(redaction);
			actions.setLayerLocked(redaction.id, true);
			actions.selectLayers(["photo", text.id, redaction.id]);
			const before = store.getState().document;
			actions.duplicateLayersAt(
				[text.id],
				{ pivot: { x: 0, y: 0 }, dx: 80, dy: 0, scale: 1, rotation: 0 },
				defaultLayerBox,
			);
			const { document, selectedLayerIds } = store.getState();
			const copies = document?.layers.filter((layer) =>
				selectedLayerIds.includes(layer.id),
			);
			assert.deepEqual(
				copies?.map((layer) => [layer.type, layer.locked]),
				[
					["text", false],
					["redaction", false],
				],
			);
			actions.undo();
			assert.equal(store.getState().document, before);
		});

		test("duplicateLayersAt commits clone(s) and group in one atomic undo step and ignores no-ops", () => {
			const { store, text } = storeWithText();
			const actions = store.getState().actions;
			actions.addTextLayer("SECOND");
			const second = textLayers(store)[1];
			actions.selectLayers([text.id, second.id]);
			actions.groupSelectedLayers();

			const before = store.getState().document;
			const beforeSelection = store.getState().selectedLayerIds;
			const steps = store.getState().past.length;

			// Zero movement leaves document and history untouched.
			actions.duplicateLayersAt(
				[text.id, second.id],
				{
					pivot: { x: 0, y: 0 },
					dx: 0,
					dy: 0,
					scale: 1,
					rotation: 0,
				},
				defaultLayerBox,
			);
			assert.equal(store.getState().document, before);
			assert.equal(store.getState().past.length, steps);

			// Locked-only leaves document and history untouched.
			actions.duplicateLayersAt(
				["photo"],
				{
					pivot: { x: 0, y: 0 },
					dx: 40,
					dy: 40,
					scale: 1,
					rotation: 0,
				},
				defaultLayerBox,
			);
			assert.equal(store.getState().document, before);
			assert.equal(store.getState().past.length, steps);

			// Valid Alt-drag commit pushes one undo step, preserves group, and selects clones.
			actions.duplicateLayersAt(
				[text.id, second.id],
				{
					pivot: { x: 0, y: 0 },
					dx: 80,
					dy: -30,
					scale: 1,
					rotation: 0,
				},
				defaultLayerBox,
			);
			assert.equal(store.getState().past.length, steps + 1);
			const after = store.getState().document;
			assert.equal(after?.layers.length, (before?.layers.length ?? 0) + 2);
			assert.equal(after?.groups?.length, 2);
			const selected = store.getState().selectedLayerIds;
			assert.equal(selected.length, 2);
			assert.ok(!selected.includes(text.id) && !selected.includes(second.id));
			const copy1 = after?.layers.find((layer) => layer.id === selected[0]);
			assert.equal(copy1?.transform.x, text.transform.x + 80);
			assert.equal(copy1?.transform.y, text.transform.y - 30);

			// One Cmd+Z removes clones and cloned group completely, restoring originals' selection.
			actions.undo();
			assert.equal(store.getState().document, before);
			assert.deepEqual(store.getState().selectedLayerIds, beforeSelection);
		});
	});

	describe("photo slots", () => {
		test("fillPhotoSlots fills from the start slot, tidies overflow images, and undoes in one step", () => {
			const store = createTestStore();
			const actions = store.getState().actions;
			actions.openDocument(createBlankDocument(1200, 800, null), "project-1");
			const addSlot = (x: number, y: number) => {
				actions.addShape(
					"rectangle",
					{ x, y, rotation: 0, width: 200, height: 100 },
					{ color: "#18191A", strokeWidth: 8, photoSlot: true },
				);
				return store.getState().document?.layers.at(-1)?.id ?? "";
			};
			const left = addSlot(200, 300);
			const middle = addSlot(500, 300);
			const right = addSlot(800, 300);
			const before = store.getState().document;
			const beforeSelection = store.getState().selectedLayerIds;
			const steps = store.getState().past.length;
			const images = [
				{ uri: "file:///a.jpg", width: 600, height: 400, opaque: true },
				{ uri: "file:///b.jpg", width: 400, height: 800, opaque: true },
				{ uri: "file:///c.jpg", width: 600, height: 400, opaque: true },
				{ uri: "file:///d.jpg", width: 600, height: 400, opaque: true },
				{ uri: "file:///e.jpg", width: 600, height: 400, opaque: true },
			];

			actions.fillPhotoSlots(middle, images, defaultLayerBox);
			const document = store.getState().document;
			assert.ok(document);
			assert.equal(store.getState().past.length, steps + 1);
			const layers = document.layers;
			assert.equal(layers.length, 5);
			assert.deepEqual(
				layers.slice(0, 3).map((layer) => layer.id),
				[left, middle, right],
			);
			assert.deepEqual(
				layers
					.slice(0, 3)
					.map((layer) => (layer.type === "image" ? layer.uri : null)),
				["file:///b.jpg", "file:///a.jpg", "file:///c.jpg"],
			);
			const [addedD, addedE] = layers.slice(3) as ImageLayer[];
			assert.equal(addedD.type, "image");
			assert.equal(addedD.uri, "file:///d.jpg");
			assert.equal(addedE.type, "image");
			assert.equal(addedE.uri, "file:///e.jpg");
			assert.equal(addedD.transform.y, addedE.transform.y);
			assert.notEqual(addedD.transform.x, addedE.transform.x);
			const overflowBounds = groupBoundsOf([addedD, addedE]);
			assert.ok(
				Math.abs((overflowBounds.minX + overflowBounds.maxX) / 2 - 600) < 1e-6,
			);
			assert.ok(
				Math.abs((overflowBounds.minY + overflowBounds.maxY) / 2 - 400) < 1e-6,
			);
			assert.deepEqual(
				store.getState().selectedLayerIds,
				layers.map((layer) => layer.id),
			);

			actions.undo();
			assert.equal(store.getState().document, before);
			assert.deepEqual(store.getState().selectedLayerIds, beforeSelection);
			assert.ok(
				before?.layers.every(
					(layer) =>
						layer.type === "shape" &&
						layer.shape === "rectangle" &&
						layer.photoSlot === true,
				),
			);
			actions.redo();
			assert.equal(store.getState().document, document);
			assert.deepEqual(
				store.getState().selectedLayerIds,
				layers.map((layer) => layer.id),
			);

			const emptyState = store.getState();
			actions.fillPhotoSlots(middle, [], defaultLayerBox);
			assert.equal(store.getState(), emptyState);
			const invalidState = store.getState();
			actions.fillPhotoSlots("missing", images, defaultLayerBox);
			assert.equal(store.getState().past.length, invalidState.past.length + 1);
		});

		test("replaceImageLayer replaces in place, re-syncs bound connectors, and undoes in one step", () => {
			const { store, text } = storeWithText();
			const actions = store.getState().actions;
			actions.addImageLayer("file:///old.jpg", 1000, 800, true);
			const imageId = store.getState().document?.layers.at(-1)?.id ?? "";
			actions.addShape(
				"arrow",
				{ x: 2000, y: 1500, rotation: 0, width: 300, height: 0 },
				{ color: "#18191A", strokeWidth: 8 },
			);
			const arrowId = store.getState().document?.layers.at(-1)?.id ?? "";
			actions.setLineEndpoints(
				arrowId,
				{ x: 100, y: 100 },
				{ x: 2500, y: 1500 },
				{ endBinding: { layerId: imageId, anchor: "right" } },
			);
			const before = store.getState().document;
			const beforeLayer = before?.layers.find((layer) => layer.id === imageId);
			const beforeSelection = store.getState().selectedLayerIds;
			const steps = store.getState().past.length;

			actions.replaceImageLayer(
				imageId,
				{
					uri: "file:///new.jpg",
					width: 800,
					height: 400,
					opaque: false,
				},
				defaultLayerBox,
			);
			const after = store.getState().document;
			assert.ok(after && beforeLayer?.type === "image");
			assert.equal(store.getState().past.length, steps + 1);
			const replaced = after.layers.find((layer) => layer.id === imageId);
			assert.ok(replaced?.type === "image");
			assert.equal(replaced.uri, "file:///new.jpg");
			assert.equal(replaced.width, 800);
			assert.equal(replaced.height, 400);
			assert.equal(replaced.opaque, false);
			assert.equal(replaced.locked, false);
			assert.equal(replaced.transform.x, beforeLayer.transform.x);
			assert.equal(replaced.transform.y, beforeLayer.transform.y);
			assert.equal(replaced.transform.rotation, beforeLayer.transform.rotation);
			assert.ok(
				Math.abs(
					replaced.width *
						(replaced.crop?.width ?? 1) *
						replaced.transform.scaleX -
						1000,
				) < 1e-6,
			);
			assert.deepEqual(store.getState().selectedLayerIds, [imageId]);

			const arrow = after.layers.find((layer) => layer.id === arrowId);
			assert.ok(arrow?.type === "shape" && arrow.shape === "arrow");
			assert.equal(arrow.endBinding?.layerId, imageId);
			const expectedEnd = connectorPortPoint(
				replaced,
				"right",
				defaultLayerBox,
			);
			const endpoints = lineEndpoints(arrow);
			assert.ok(Math.abs(endpoints.end.x - expectedEnd.x) < 1e-6);
			assert.ok(Math.abs(endpoints.end.y - expectedEnd.y) < 1e-6);

			actions.undo();
			assert.equal(store.getState().document, before);
			assert.deepEqual(store.getState().selectedLayerIds, beforeSelection);
			actions.redo();
			assert.equal(store.getState().document, after);
			assert.deepEqual(store.getState().selectedLayerIds, [imageId]);

			const stable = store.getState();
			actions.replaceImageLayer(
				"missing",
				{
					uri: "file:///missing.jpg",
					width: 100,
					height: 100,
					opaque: true,
				},
				defaultLayerBox,
			);
			actions.replaceImageLayer(
				text.id,
				{
					uri: "file:///text.jpg",
					width: 100,
					height: 100,
					opaque: true,
				},
				defaultLayerBox,
			);
			assert.equal(store.getState(), stable);
		});

		test("setShapePhotoSlot toggles a slot and clears its label in one undo step", () => {
			const { store } = storeWithText();
			const actions = store.getState().actions;
			actions.addShape(
				"rectangle",
				{ x: 1000, y: 1000, rotation: 0, width: 400, height: 300 },
				{
					color: "#FF3B30",
					strokeWidth: 10,
					label: "Caption",
					labelStyle: { font: "serif", color: "#FFFFFF" },
				},
			);
			const id = store.getState().document?.layers.at(-1)?.id ?? "";
			const before = store.getState().document;
			const beforeSelection = store.getState().selectedLayerIds;
			const steps = store.getState().past.length;

			actions.setShapePhotoSlot(id, true);
			const slot = store
				.getState()
				.document?.layers.find((layer) => layer.id === id);
			assert.ok(slot?.type === "shape" && slot.shape === "rectangle");
			assert.equal(slot.photoSlot, true);
			assert.equal("label" in slot, false);
			assert.equal("labelStyle" in slot, false);
			assert.equal(store.getState().past.length, steps + 1);
			assert.deepEqual(store.getState().selectedLayerIds, beforeSelection);

			const stable = store.getState();
			actions.setShapePhotoSlot(id, true);
			assert.equal(store.getState(), stable);

			actions.undo();
			assert.equal(store.getState().document, before);
			assert.deepEqual(store.getState().selectedLayerIds, beforeSelection);
			actions.redo();
			const redone = store
				.getState()
				.document?.layers.find((layer) => layer.id === id);
			assert.ok(
				redone?.type === "shape" &&
					redone.shape === "rectangle" &&
					redone.photoSlot === true,
			);

			actions.setShapePhotoSlot(id, false);
			const off = store
				.getState()
				.document?.layers.find((layer) => layer.id === id);
			assert.ok(off?.type === "shape" && off.shape === "rectangle");
			assert.equal("photoSlot" in off, false);
		});
	});
});

test("undoing a flip puts a loupe's source back with the photo", () => {
	const store = createTestStore();
	const actions = store.getState().actions;
	const document = photo();
	const loupe = createLoupeLayer(
		{ x: 1800, y: 1300, width: 400, height: 400 },
		{ source: { x: -1200, y: -900 } },
	);
	document.layers.push(loupe);
	actions.openDocument(document, "project-1");
	const sourceNow = () =>
		(store.getState().document?.layers[1] as LoupeLayer | undefined)?.source;

	actions.flipLayer(document.layers[0].id, "horizontal", () => ({
		halfWidth: 0,
		halfHeight: 0,
	}));
	assert.deepEqual(sourceNow(), { x: 1200, y: -900 });
	actions.undo();
	assert.deepEqual(sourceNow(), { x: -1200, y: -900 });
});

test("undoing a flipped crop puts arrows and callout tails back", () => {
	const store = createTestStore();
	const actions = store.getState().actions;
	const document = photo();
	document.layers.push(
		createShapeLayer(
			"arrow",
			{ x: 1800, y: 1300, width: 400, height: 0, rotation: 0.3 },
			{ color: "#FF0000", strokeWidth: 8, routing: "curved", bend: 90 },
		),
		createShapeLayer(
			"callout",
			{ x: 900, y: 700, width: 400, height: 200, rotation: 0 },
			{ color: "#FF0000", strokeWidth: 8 },
		),
	);
	actions.openDocument(document, "project-1");
	const before = store.getState().document;
	assert.ok(before);

	actions.reframe(
		{ ...documentFraming(before), flipped: true },
		false,
		defaultLayerBox,
	);
	const [, arrow, bubble] = store.getState().document?.layers ?? [];
	assert.ok(arrow.type === "shape" && isLine(arrow));
	assert.equal(arrow.bend, -90);
	assert.ok(bubble.type === "shape" && !isLine(bubble) && bubble.tail);
	actions.undo();
	assert.equal(store.getState().document, before);
});

test("flipping the photo mirrors drawings and undoes in one step", () => {
	const store = createTestStore();
	const actions = store.getState().actions;
	const document = photo();
	const drawing = createDrawingLayer({
		type: "pen",
		color: "#FF3B30",
		width: 14,
		points: [600, 400, 900, 500, 820, 430],
	});
	document.layers.push(drawing);
	actions.openDocument(document, "project-1");
	const before = store.getState().document;
	assert.ok(before);
	const originalPoints = (before.layers[1] as DrawingLayer).strokes[0].points;

	// Flip via Crop (reframe).
	actions.reframe(
		{ ...documentFraming(before), flipped: true },
		false,
		defaultLayerBox,
	);
	const afterCrop = store.getState().document?.layers[1] as DrawingLayer;
	assert.deepEqual(
		afterCrop.strokes[0].points,
		originalPoints.map((v, i) => (i % 2 === 0 ? 0 - v : v)),
	);
	actions.undo();
	assert.equal(store.getState().document, before);

	// Flip vertically via flipLayer on the base photo.
	actions.flipLayer(before.layers[0].id, "vertical", defaultLayerBox);
	const afterV = store.getState().document?.layers[1] as DrawingLayer;
	assert.deepEqual(
		afterV.strokes[0].points,
		originalPoints.map((v, i) => (i % 2 === 1 ? 0 - v : v)),
	);
	actions.undo();
	assert.equal(store.getState().document, before);
});

describe("group transform and nudge with a locked redaction", () => {
	test("transformSelectedLayers and coalesced nudges move a locked redaction and undo in one step", () => {
		const store = createTestStore();
		const actions = store.getState().actions;
		const blank = createBlankDocument(1000, 1000, null);
		const card = createShapeLayer(
			"rectangle",
			{ x: 300, y: 300, width: 200, height: 120, rotation: 0 },
			{ color: "#0A84FF", strokeWidth: 4, fillMode: "filled" },
		);
		const redaction = {
			...createRedactionBox(
				{ x: 240, y: 280, width: 120, height: 40 },
				{ type: "blur", radius: 12 },
			),
			locked: true,
		};
		const start = {
			...blank,
			layers: [card, redaction],
			groups: [{ id: "g", name: "Group 1", layerIds: [card.id, redaction.id] }],
		};
		actions.openDocument(start, "project-797");
		actions.selectLayers([card.id]);

		const beforeTransform = store.getState().document;
		const stepsBefore = store.getState().past.length;
		actions.transformSelectedLayers(
			{
				pivot: { x: 300, y: 300 },
				dx: 80,
				dy: -40,
				scale: 1.5,
				rotation: Math.PI / 4,
			},
			layerBounds,
		);
		assert.equal(store.getState().past.length, stepsBefore + 1);
		const afterTransform = store.getState().document;
		assert.ok(afterTransform);
		assert.equal(afterTransform.layers[0].transform.x, 380);
		assert.equal(afterTransform.layers[1].transform.x, 380);
		assert.equal(afterTransform.layers[1].locked, true);

		actions.undo();
		assert.equal(store.getState().document, beforeTransform);
		assert.deepEqual(store.getState().selectedLayerIds, [card.id]);

		// Coalesced nudges move both and undo in one step.
		for (let i = 0; i < 3; i++) {
			actions.nudgeSelectedLayers(10, 5, layerBounds);
		}
		assert.equal(store.getState().past.length, stepsBefore + 1);
		const afterNudge = store.getState().document;
		assert.ok(afterNudge);
		assert.equal(afterNudge.layers[0].transform.x, 330);
		assert.equal(afterNudge.layers[1].transform.x, 330);
		assert.equal(afterNudge.layers[1].locked, true);
		actions.undo();
		assert.equal(store.getState().document, beforeTransform);

		// Selecting only the locked redaction alone blocks transforms and nudges.
		actions.selectLayer(redaction.id);
		actions.nudgeSelectedLayers(10, 10, layerBounds);
		actions.transformSelectedLayers(
			{ pivot: { x: 0, y: 0 }, dx: 20, dy: 20, scale: 1, rotation: 0 },
			layerBounds,
		);
		assert.equal(store.getState().document, beforeTransform);
	});

	test("replaceLastDocument amends a duplicate in one undo step and rejects stale documents or switched projects", () => {
		const store = createTestStore();
		const actions = store.getState().actions;
		const blank = createBlankDocument(1000, 1000, null);
		const card = createShapeLayer(
			"rectangle",
			{ x: 300, y: 300, width: 200, height: 120, rotation: 0 },
			{ color: "#0A84FF", strokeWidth: 4, fillMode: "filled" },
		);
		const cover = createRedactionBox(
			{ x: 240, y: 280, width: 120, height: 40 },
			{ type: "blur", radius: 12 },
		);
		const start = { ...blank, layers: [card, cover] };
		actions.openDocument(start, "project-795");
		actions.selectLayer(card.id);

		const before = store.getState().document;
		assert.ok(before);
		actions.duplicateSelectedLayers();
		const after = store.getState().document;
		assert.ok(after && after !== before);
		const pastBeforeInclude = store.getState().past.length;
		const amended = {
			...after,
			layers: [...after.layers, { ...cover, id: "redaction-copy" }],
		};

		// Wrong project key is rejected.
		assert.equal(
			actions.replaceLastDocument("other-project", before, after, amended, [
				...store.getState().selectedLayerIds,
				"redaction-copy",
			]),
			false,
		);
		assert.equal(store.getState().document, after);

		// Matching key/before/after amends in place without pushing another undo step.
		assert.equal(
			actions.replaceLastDocument("project-795", before, after, amended, [
				...store.getState().selectedLayerIds,
				"redaction-copy",
			]),
			true,
		);
		assert.equal(store.getState().document, amended);
		assert.equal(store.getState().past.length, pastBeforeInclude);

		// One undo reverts both the duplicated card and the included redaction.
		actions.undo();
		assert.equal(store.getState().document, before);
		assert.deepEqual(store.getState().selectedLayerIds, [card.id]);

		// Stale replace after undo is rejected.
		assert.equal(
			actions.replaceLastDocument("project-795", before, after, amended, [
				"redaction-copy",
			]),
			false,
		);
		assert.equal(store.getState().document, before);
	});
});
