/// <reference types="node" />
import assert from "node:assert/strict";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { describe, jest, test } from "@jest/globals";
import type { MenuEntry } from "@/ui/controls/Menu";
import {
	createBlankDocument,
	createDocumentFromImage,
} from "../../document/document";
import { createDrawingLayer } from "../../layers/drawing/drawing";
import { createImageLayer } from "../../layers/image/image";
import type { Layer } from "../../layers/layer";
import type { TidyLayout } from "../../layers/layerLayout";
import { createLoupeLayer } from "../../layers/loupe/loupe";
import { createRedactionBox } from "../../layers/redaction/redaction";
import { createShapeLayer, type ShapeStyle } from "../../layers/shape/shape";
import { createSpotlightLayer } from "../../layers/spotlight/spotlight";
import { createTextLayer } from "../../layers/text/text";
import {
	buildCanvasContextMenuEntries,
	type CanvasContextMenuActions,
} from "../canvasContextMenuActions";

// Only the web draws this menu, and these tests read the shortcuts it passes.
jest.mock("@/ui/overlays/Tooltip", () => ({
	formatShortcut: (shortcut: string) => shortcut,
}));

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
		assert.equal(crop.icon, "crop");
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

	test("offers Add photo instead of Edit label on a photo slot, keeping Edit label on rectangles", () => {
		const base = createBlankDocument(400, 300, null);
		const slot = createShapeLayer(
			"rectangle",
			{ x: 150, y: 120, width: 100, height: 60, rotation: 0 },
			{ ...SHAPE_STYLE, photoSlot: true },
		);
		const rectangle = createShapeLayer(
			"rectangle",
			{ x: 150, y: 120, width: 100, height: 60, rotation: 0 },
			SHAPE_STYLE,
		);
		const menuFor = (layer: Layer, onFillSlot?: () => void) =>
			buildCanvasContextMenuEntries({
				target: "layer",
				document: { ...base, layers: [layer] },
				selectedLayers: [layer],
				wide: false,
				rulersShown: false,
				zen: false,
				actions: makeActions(onFillSlot ? { onFillSlot } : {}),
			});

		let fills = 0;
		const slotEntries = menuFor(slot, () => {
			fills += 1;
		});
		const slotLabels = labelsOf(slotEntries);
		assert.equal(slotLabels.includes("Add photo"), true);
		assert.equal(slotLabels.includes("Edit label"), false);
		const addPhoto = slotEntries.find(
			(entry) =>
				entry.type !== "divider" &&
				entry.type !== "submenu" &&
				entry.label === "Add photo",
		);
		assert.ok(
			addPhoto && addPhoto.type !== "divider" && addPhoto.type !== "submenu",
		);
		assert.equal(addPhoto.icon, "mci:image-plus");
		addPhoto.onPress();
		assert.equal(fills, 1);

		const withoutCallback = labelsOf(menuFor(slot));
		assert.equal(withoutCallback.includes("Add photo"), false);
		assert.equal(withoutCallback.includes("Edit label"), false);

		const rectLabels = labelsOf(menuFor(rectangle, noop));
		assert.equal(rectLabels.includes("Edit label"), true);
		assert.equal(rectLabels.includes("Add photo"), false);
	});

	test("offers Crop image and Replace photo for croppable images only", () => {
		const base = createBlankDocument(400, 300, null);
		const image = createImageLayer(base, "file://photo.jpg", 200, 150, true);
		const labelsFor = (layer: Layer) =>
			labelsOf(
				buildCanvasContextMenuEntries({
					target: "layer",
					document: { ...base, layers: [layer] },
					selectedLayers: [layer],
					wide: false,
					rulersShown: false,
					zen: false,
					actions: makeActions({
						onCropImage: noop,
						onReplaceImage: noop,
					}),
				}),
			);

		const imageLabels = labelsFor(image);
		assert.equal(imageLabels[0], "Crop image");
		assert.equal(imageLabels[1], "Replace photo");

		for (const nonCroppable of [
			{ ...image, locked: true },
			{ ...image, sticker: true },
			{ ...image, mask: "file://mask.png" },
			{
				...image,
				maskStrokes: [
					{ type: "pen" as const, width: 4, points: [0, 0, 10, 10] },
				],
			},
		]) {
			const labels = labelsFor(nonCroppable);
			assert.equal(labels.includes("Crop image"), false);
			assert.equal(labels.includes("Replace photo"), false);
		}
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

	test("offers Fit canvas to content on empty canvas without a framing anchor", () => {
		const base = createBlankDocument(400, 300, null);
		let fits = 0;
		const onFitCanvas = () => {
			fits += 1;
		};

		const emptyEntries = buildCanvasContextMenuEntries({
			target: "canvas",
			document: base,
			selectedLayers: [],
			wide: false,
			rulersShown: false,
			zen: false,
			actions: makeActions({ onFitCanvas }),
		});
		assert.deepEqual(labelsOf(emptyEntries), [
			"Select all",
			"Fit canvas to content",
			"Zoom to fit",
			"Zoom to 100%",
		]);
		const disabledFit = emptyEntries.find(
			(entry) =>
				entry.type !== "divider" && entry.label === "Fit canvas to content",
		);
		assert.ok(
			disabledFit &&
				disabledFit.type !== "divider" &&
				disabledFit.type !== "submenu",
		);
		assert.equal(disabledFit.disabled, true);
		disabledFit.onPress();
		assert.equal(fits, 1);

		const shape = createShapeLayer(
			"rectangle",
			{ x: 160, y: 120, width: 80, height: 60, rotation: 0 },
			SHAPE_STYLE,
		);
		const withLayerEntries = buildCanvasContextMenuEntries({
			target: "canvas",
			document: { ...base, layers: [shape] },
			selectedLayers: [],
			wide: false,
			rulersShown: false,
			zen: false,
			actions: makeActions({ onFitCanvas }),
		});
		const enabledFit = withLayerEntries.find(
			(entry) =>
				entry.type !== "divider" && entry.label === "Fit canvas to content",
		);
		assert.ok(
			enabledFit &&
				enabledFit.type !== "divider" &&
				enabledFit.type !== "submenu",
		);
		assert.equal(enabledFit.disabled, false);
		enabledFit.onPress();
		assert.equal(fits, 2);

		const anchored = createDocumentFromImage(
			"file://photo.jpg",
			400,
			300,
			true,
		);
		const anchoredLabels = labelsOf(
			buildCanvasContextMenuEntries({
				target: "canvas",
				document: anchored,
				selectedLayers: [],
				wide: false,
				rulersShown: false,
				zen: false,
				actions: makeActions({ onFitCanvas }),
			}),
		);
		assert.equal(anchoredLabels.includes("Fit canvas to content"), false);
	});

	test("offers Tidy submenu with Row, Column, and Grid for multi-selection", () => {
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
		const document = { ...base, layers: [a, b] };
		const tidyCalls: TidyLayout[] = [];
		const entries = buildCanvasContextMenuEntries({
			target: "layer",
			document,
			selectedLayers: [a, b],
			wide: true,
			rulersShown: false,
			zen: false,
			actions: makeActions({ onTidy: (layout) => tidyCalls.push(layout) }),
		});

		const tidy = entries.find(
			(entry) => entry.type === "submenu" && entry.label === "Tidy",
		);
		assert.ok(tidy && tidy.type === "submenu");
		assert.equal(tidy.icon, "mci:view-grid-outline");
		assert.deepEqual(
			tidy.items.map((item) =>
				item.type === "divider" || item.type === "submenu" ? null : item.label,
			),
			["Row", "Column", "Grid"],
		);
		for (const [index, item] of tidy.items.entries()) {
			assert.ok(item && item.type !== "divider" && item.type !== "submenu");
			item.onPress();
			assert.equal(tidyCalls[index], ["row", "column", "grid"][index]);
		}

		const singleLabels = labelsOf(
			buildCanvasContextMenuEntries({
				target: "layer",
				document,
				selectedLayers: [a],
				wide: true,
				rulersShown: false,
				zen: false,
				actions: makeActions({ onTidy: noop }),
			}),
		);
		assert.equal(singleLabels.includes("Tidy"), false);

		const lockedLabels = labelsOf(
			buildCanvasContextMenuEntries({
				target: "layer",
				document,
				selectedLayers: [a, { ...b, locked: true }],
				wide: true,
				rulersShown: false,
				zen: false,
				actions: makeActions({ onTidy: noop }),
			}),
		);
		assert.equal(lockedLabels.includes("Tidy"), false);

		const cover = createRedactionBox(
			{ x: 80, y: 80, width: 20, height: 20 },
			{ type: "solid", color: "#000000" },
		);
		const coveredLabels = labelsOf(
			buildCanvasContextMenuEntries({
				target: "layer",
				document: { ...document, layers: [a, b, cover] },
				selectedLayers: [a, cover],
				wide: true,
				rulersShown: false,
				zen: false,
				actions: makeActions({ onTidy: noop }),
			}),
		);
		assert.equal(coveredLabels.includes("Tidy"), false);
	});
});

const ICONS: Record<string, string> = {
	"Edit text": "mci:cursor-text",
	"Edit label": "mci:cursor-text",
	"Edit drawing": "mci:draw",
	"Add photo": "mci:image-plus",
	"Crop image": "crop",
	"Replace photo": "mci:image-refresh-outline",
	Copy: "mci:content-copy",
	Cut: "mci:content-cut",
	Paste: "clipboard-outline",
	Duplicate: "mci:content-duplicate",
	"Copy style": "mci:format-paint",
	"Paste style": "mci:content-paste",
	Arrange: "mci:arrange-bring-forward",
	Tidy: "mci:view-grid-outline",
	"Flip horizontal": "mci:flip-horizontal",
	"Flip vertical": "mci:flip-vertical",
	Group: "mci:group",
	Ungroup: "mci:ungroup",
	"Add to stickers": "mci:sticker-plus-outline",
	"Save to kit": "mci:view-grid-plus-outline",
	"Select all": "mci:select-all",
	"Fit canvas to content": "resize-outline",
	"Zoom to fit": "mci:fit-to-screen-outline",
	"Zoom to 100%": "expand-outline",
	Rulers: "mci:ruler-square",
	"Zen mode": "mci:fullscreen",
	Lock: "lock-closed-outline",
	Hide: "eye-off-outline",
	Delete: "trash-outline",
};

function everyMenu(): MenuEntry[][] {
	const base = createBlankDocument(400, 300, null);
	const box = { x: 150, y: 120, width: 100, height: 60, rotation: 0 };
	const shape = createShapeLayer("rectangle", box, SHAPE_STYLE);
	const other = createShapeLayer("ellipse", box, SHAPE_STYLE);
	const slot = createShapeLayer("rectangle", box, {
		...SHAPE_STYLE,
		photoSlot: true,
	});
	const image = createImageLayer(base, "file://photo.jpg", 200, 150, true);
	const drawing = createDrawingLayer({
		type: "pen",
		color: "#000000",
		width: 4,
		points: [0, 0, 20, 20],
	});
	const actions = makeActions({
		onCropImage: noop,
		onReplaceImage: noop,
		onFillSlot: noop,
		onFitCanvas: noop,
		onTidy: noop,
		onPaste: noop,
		onPasteStyle: noop,
		addToStickers: { label: "Add to stickers", onPress: noop },
		saveToKit: { label: "Save to kit", onPress: noop },
	});
	const menu = (selectedLayers: Layer[], groups: string[] = []) =>
		buildCanvasContextMenuEntries({
			target: selectedLayers.length === 0 ? "canvas" : "layer",
			document: {
				...base,
				layers: selectedLayers.length === 0 ? [shape] : selectedLayers,
				groups: groups.map((id) => ({
					id,
					name: id,
					layerIds: selectedLayers.map((layer) => layer.id),
				})),
			},
			selectedLayers,
			wide: true,
			rulersShown: true,
			zen: false,
			actions,
		});
	const emptyWithoutAnchor = buildCanvasContextMenuEntries({
		target: "canvas",
		document: base,
		selectedLayers: [],
		wide: true,
		rulersShown: false,
		zen: false,
		actions,
	});
	return [
		menu([image]),
		menu([createTextLayer(base, "Hello")]),
		menu([shape]),
		menu([slot]),
		menu([drawing]),
		menu([shape, other], ["g1"]),
		menu([shape, other]),
		menu([]),
		emptyWithoutAnchor,
	];
}

describe("context menu icons", () => {
	test("every action shows its icon, and no two in one menu share one", () => {
		const seen = new Set<string>();
		for (const entries of everyMenu()) {
			const icons: string[] = [];
			for (const entry of entries) {
				if (entry.type === "divider") continue;
				seen.add(entry.label);
				assert.equal(entry.icon, ICONS[entry.label], entry.label);
				icons.push(String(entry.icon));
			}
			assert.deepEqual(icons, [...new Set(icons)]);
		}
		assert.deepEqual([...seen].sort(), Object.keys(ICONS).sort());
	});

	test("every mci: icon is a MaterialCommunityIcons glyph", () => {
		const names = Object.values(ICONS).flatMap((icon) =>
			icon.startsWith("mci:") ? [icon.slice("mci:".length)] : [],
		);
		assert.deepEqual(
			names.filter((name) => !(name in MaterialCommunityIcons.glyphMap)),
			[],
		);
	});
});
