/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import type { MenuEntry } from "@/ui/controls/Menu";
import { createBlankDocument } from "../../document/document";
import { createDrawingLayer } from "../../layers/drawing/drawing";
import { createImageLayer } from "../../layers/image/image";
import type { Layer } from "../../layers/layer";
import { createLoupeLayer } from "../../layers/loupe/loupe";
import { createRedactionBox } from "../../layers/redaction/redaction";
import { createShapeLayer, type ShapeStyle } from "../../layers/shape/shape";
import { createSpotlightLayer } from "../../layers/spotlight/spotlight";
import { createTextLayer } from "../../layers/text/text";
import {
	buildCanvasContextMenuEntries,
	type CanvasContextMenuActions,
} from "../canvasContextMenuActions";

const noop = () => {};

const SHAPE_STYLE: ShapeStyle = {
	color: "#FF3B30",
	strokeWidth: 4,
	fill: "solid",
};

function makeActions(
	overrides: Partial<CanvasContextMenuActions> = {},
): CanvasContextMenuActions {
	return {
		onEditText: noop,
		onEditShapeLabel: noop,
		onEditDrawing: noop,
		onCopy: noop,
		onCut: noop,
		onPaste: null,
		onDuplicate: noop,
		onCopyStyle: noop,
		onPasteStyle: null,
		onArrange: noop,
		onFlip: noop,
		onGroup: noop,
		onUngroup: noop,
		addToStickers: null,
		saveToKit: null,
		onLock: noop,
		onHide: noop,
		onDelete: noop,
		onSelectAll: noop,
		onZoom: noop,
		onToggleRulers: noop,
		onToggleZen: noop,
		...overrides,
	};
}

function labelsOf(entries: readonly MenuEntry[]): string[] {
	return entries.flatMap((entry) =>
		entry.type === "divider" ? [] : [entry.label],
	);
}

describe("buildCanvasContextMenuEntries", () => {
	test("builds empty canvas menu with paste, zoom, rulers, and zen on wide", () => {
		const doc = createBlankDocument(400, 300, null);
		const shape = createShapeLayer(
			"rectangle",
			{ x: 160, y: 120, width: 80, height: 60, rotation: 0 },
			SHAPE_STYLE,
		);
		const withLayer = { ...doc, layers: [shape] };

		const entries = buildCanvasContextMenuEntries({
			target: "canvas",
			document: withLayer,
			selectedLayers: [],
			wide: true,
			rulersShown: true,
			zen: false,
			actions: makeActions({ onPaste: noop }),
		});

		assert.deepEqual(labelsOf(entries), [
			"Paste",
			"Select all",
			"Zoom to fit",
			"Zoom to 100%",
			"Rulers",
			"Zen mode",
		]);
		const rulers = entries.find(
			(e) => e.type !== "divider" && e.label === "Rulers",
		);
		assert.ok(rulers && rulers.type !== "divider" && rulers.type !== "submenu");
		assert.equal(rulers.checked, true);
		assert.equal(rulers.shortcut, "shift+R");
	});

	test("omits paste when clipboard is empty, omits wide items on narrow, disables Select all when no unlocked layers", () => {
		const doc = createBlankDocument(400, 300, null);
		const entries = buildCanvasContextMenuEntries({
			target: "canvas",
			document: doc,
			selectedLayers: [],
			wide: false,
			rulersShown: false,
			zen: false,
			actions: makeActions({ onPaste: null }),
		});
		assert.deepEqual(labelsOf(entries), [
			"Select all",
			"Zoom to fit",
			"Zoom to 100%",
		]);
		const selectAll = entries[0];
		assert.ok(
			selectAll && selectAll.type !== "divider" && selectAll.type !== "submenu",
		);
		assert.equal(selectAll.disabled, true);
	});

	test("resolves Edit and Flip eligibility across all 7 layer types", () => {
		const base = createBlankDocument(400, 300, null);
		const text = createTextLayer(base, "Hello");
		const rectShape = createShapeLayer(
			"rectangle",
			{ x: 150, y: 120, width: 100, height: 60, rotation: 0 },
			SHAPE_STYLE,
		);
		const badgeShape = createShapeLayer(
			"badge",
			{ x: 200, y: 150, width: 48, height: 48, rotation: 0 },
			SHAPE_STYLE,
		);
		const drawing = createDrawingLayer({
			type: "pen",
			color: "#000000",
			width: 4,
			points: [0, 0, 20, 20],
		});
		const image = createImageLayer(base, "file://photo.jpg", 200, 150, true);
		const redaction = createRedactionBox(
			{ x: 160, y: 130, width: 80, height: 40 },
			{ type: "blur", radius: 10 },
		);
		const spotlight = createSpotlightLayer(
			{ x: 140, y: 110, width: 120, height: 80 },
			{ shape: "rect" },
		);
		const loupe = createLoupeLayer(
			{ x: 150, y: 100, width: 100, height: 100 },
			{ shape: "circle" },
		);

		const menuFor = (layer: Layer) =>
			labelsOf(
				buildCanvasContextMenuEntries({
					target: "layer",
					document: { ...base, layers: [layer] },
					selectedLayers: [layer],
					wide: true,
					rulersShown: false,
					zen: false,
					actions: makeActions({
						onPaste: noop,
						onPasteStyle: noop,
						addToStickers: { label: "Add to stickers", onPress: noop },
					}),
				}),
			);

		assert.ok(menuFor(text).includes("Edit text"));
		assert.ok(!menuFor(text).includes("Flip horizontal"));

		assert.ok(menuFor(rectShape).includes("Edit label"));
		assert.ok(menuFor(rectShape).includes("Flip horizontal"));
		assert.ok(menuFor(rectShape).includes("Flip vertical"));

		assert.ok(!menuFor(badgeShape).includes("Edit label"));
		assert.ok(menuFor(badgeShape).includes("Flip horizontal"));

		assert.ok(menuFor(drawing).includes("Edit drawing"));
		assert.ok(menuFor(drawing).includes("Flip horizontal"));

		assert.ok(!menuFor(image).some((l) => l.startsWith("Edit ")));
		assert.ok(menuFor(image).includes("Flip horizontal"));

		assert.ok(!menuFor(redaction).some((l) => l.startsWith("Edit ")));
		assert.ok(menuFor(redaction).includes("Flip horizontal"));

		assert.ok(!menuFor(spotlight).some((l) => l.startsWith("Edit ")));
		assert.ok(!menuFor(spotlight).includes("Flip horizontal"));

		assert.ok(!menuFor(loupe).some((l) => l.startsWith("Edit ")));
		assert.ok(!menuFor(loupe).includes("Flip horizontal"));
	});

	test("offers Group for ungrouped multi-selection and Ungroup for grouped selection", () => {
		const base = createBlankDocument(400, 300, null);
		const a = createShapeLayer(
			"rectangle",
			{ x: 70, y: 70, width: 60, height: 60, rotation: 0 },
			SHAPE_STYLE,
		);
		const b = createShapeLayer(
			"ellipse",
			{ x: 190, y: 70, width: 60, height: 60, rotation: 0 },
			SHAPE_STYLE,
		);
		const ungroupedDoc = { ...base, layers: [a, b] };
		const ungroupedLabels = labelsOf(
			buildCanvasContextMenuEntries({
				target: "layer",
				document: ungroupedDoc,
				selectedLayers: [a, b],
				wide: true,
				rulersShown: false,
				zen: false,
				actions: makeActions(),
			}),
		);
		assert.ok(ungroupedLabels.includes("Group"));
		assert.ok(!ungroupedLabels.includes("Ungroup"));
		assert.ok(!ungroupedLabels.includes("Copy style"));

		const groupedDoc = {
			...base,
			layers: [a, b],
			groups: [{ id: "g1", name: "Group 1", layerIds: [a.id, b.id] }],
		};
		const groupedLabels = labelsOf(
			buildCanvasContextMenuEntries({
				target: "layer",
				document: groupedDoc,
				selectedLayers: groupedDoc.layers,
				wide: true,
				rulersShown: false,
				zen: false,
				actions: makeActions(),
			}),
		);
		assert.ok(groupedLabels.includes("Ungroup"));
		assert.ok(!groupedLabels.includes("Group"));
	});

	test("offers Crop image as the primary action for a croppable unlocked image", () => {
		const base = createBlankDocument(400, 300, null);
		const image = createImageLayer(base, "file://photo.jpg", 200, 150, true);
		const entriesFor = (layer: Layer, onCropImage?: () => void) =>
			buildCanvasContextMenuEntries({
				target: "layer",
				document: { ...base, layers: [layer] },
				selectedLayers: [layer],
				wide: false,
				rulersShown: false,
				zen: false,
				actions: makeActions(onCropImage ? { onCropImage } : {}),
			});
		let crops = 0;
		const entries = entriesFor(image, () => {
			crops += 1;
		});
		assert.equal(labelsOf(entries)[0], "Crop image");
		const crop = entries[0];
		assert.ok(crop && crop.type !== "divider" && crop.type !== "submenu");
		assert.equal(crop.icon, "crop-outline");
		crop.onPress();
		assert.equal(crops, 1);

		assert.equal(labelsOf(entriesFor(image)).includes("Crop image"), false);
		assert.equal(
			labelsOf(entriesFor({ ...image, locked: true }, noop)).includes(
				"Crop image",
			),
			false,
		);
		assert.equal(
			labelsOf(entriesFor({ ...image, sticker: true }, noop)).includes(
				"Crop image",
			),
			false,
		);
		assert.equal(
			labelsOf(
				entriesFor({ ...image, mask: "file://mask.png" }, noop),
			).includes("Crop image"),
			false,
		);
		assert.equal(
			labelsOf(
				entriesFor(
					{
						...image,
						maskStrokes: [{ type: "pen", width: 4, points: [0, 0, 10, 10] }],
					},
					noop,
				),
			).includes("Crop image"),
			false,
		);
	});

	test("marks Delete as danger and wires Arrange submenu with enabled/disabled bounds", () => {
		const base = createBlankDocument(400, 300, null);
		const bottom = createShapeLayer(
			"rectangle",
			{ x: 70, y: 70, width: 60, height: 60, rotation: 0 },
			SHAPE_STYLE,
		);
		const top = createShapeLayer(
			"ellipse",
			{ x: 170, y: 70, width: 60, height: 60, rotation: 0 },
			SHAPE_STYLE,
		);
		const doc = { ...base, layers: [bottom, top] };
		const entries = buildCanvasContextMenuEntries({
			target: "layer",
			document: doc,
			selectedLayers: [top],
			wide: true,
			rulersShown: false,
			zen: false,
			actions: makeActions(),
		});

		const arrange = entries.find(
			(entry) => entry.type === "submenu" && entry.label === "Arrange",
		);
		assert.ok(arrange && arrange.type === "submenu");
		const [toFront, forward, backward, toBack] = arrange.items;
		assert.ok(
			toFront && toFront.type !== "divider" && toFront.type !== "submenu",
		);
		assert.ok(
			forward && forward.type !== "divider" && forward.type !== "submenu",
		);
		assert.ok(
			backward && backward.type !== "divider" && backward.type !== "submenu",
		);
		assert.ok(toBack && toBack.type !== "divider" && toBack.type !== "submenu");
		assert.equal(toFront.disabled, true);
		assert.equal(forward.disabled, true);
		assert.equal(backward.disabled, false);
		assert.equal(toBack.disabled, false);

		const del = entries.find(
			(entry) => entry.type !== "divider" && entry.label === "Delete",
		);
		assert.ok(del && del.type !== "divider" && del.type !== "submenu");
		assert.equal(del.danger, true);
		assert.equal(del.shortcut, "Delete");
	});
});
