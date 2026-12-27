/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { Platform } from "react-native";
import { createBlankDocument } from "../document/document";
import { createShapeLayer, type ShapeStyle } from "../layers/shape/shape";
import { createTextLayer } from "../layers/text/text";
import type { EditorStoreActions } from "../store/editorSlice";
import type { EditorTools } from "../tools/useEditorTools";
import {
	buildWorkspaceContextMenu,
	isContextMenuEligible,
} from "../workspaceContextMenu";

const SHAPE_STYLE: ShapeStyle = {
	color: "#FF3B30",
	strokeWidth: 4,
	fill: "solid",
};

const NOOP_CLIPBOARD = {
	canPaste: false,
	copiedCount: 0,
	clear: () => {},
	copy: () => {},
	cut: () => {},
	paste: null,
};
const NOOP_STYLE_CLIPBOARD = {
	copyStyle: () => true,
	canPasteStyle: false,
	pasteStyle: () => false,
};

function withPlatformOs<T>(os: typeof Platform.OS, run: () => T): T {
	const previous = Platform.OS;
	Platform.OS = os;
	try {
		return run();
	} finally {
		Platform.OS = previous;
	}
}

describe("workspaceContextMenu", () => {
	test("eligibility rejects drafts, original compare, eyedropper, and modal tools", () => {
		const base = {
			draftOpen: false,
			showingOriginal: false,
			eyedropperOpen: false,
			tool: null,
		} as const;
		assert.equal(isContextMenuEligible(base), true);
		assert.equal(isContextMenuEligible({ ...base, tool: "shape" }), true);
		assert.equal(isContextMenuEligible({ ...base, tool: "pen" }), true);
		assert.equal(isContextMenuEligible({ ...base, draftOpen: true }), false);
		assert.equal(
			isContextMenuEligible({ ...base, showingOriginal: true }),
			false,
		);
		assert.equal(
			isContextMenuEligible({ ...base, eyedropperOpen: true }),
			false,
		);
		for (const tool of ["cut", "fill", "crop", "find"] as const) {
			assert.equal(isContextMenuEligible({ ...base, tool }), false);
		}
	});

	test("returns undefined off web", () => {
		const document = createBlankDocument(400, 300, null);
		const result = withPlatformOs("ios", () =>
			buildWorkspaceContextMenu({
				document,
				selectedLayer: undefined,
				selectedLayers: [],
				selectedLayerIds: [],
				editableText: null,
				editableShape: null,
				draftOpen: false,
				showingOriginal: false,
				eyedropperOpen: false,
				tool: null,
				wide: true,
				rulersShown: false,
				zen: false,
				actions: {} as EditorStoreActions,
				tools: {
					addToStickers: () => null,
					saveToKit: () => null,
					layerStarters: {},
				} as unknown as EditorTools,
				clipboard: NOOP_CLIPBOARD,
				styleClipboard: NOOP_STYLE_CLIPBOARD,
				canvasRef: { current: null },
				flipSelected: () => {},
				deleteSelected: () => {},
				toggleRulers: () => {},
				toggleZen: () => {},
			}),
		);
		assert.equal(result, undefined);
	});

	test("routes lock and hide for single layer, group, and multi-selection on web", () => {
		const baseDocument = createBlankDocument(400, 300, null);
		const text = createTextLayer(baseDocument, "Hello");
		const shape = createShapeLayer(
			"rectangle",
			{ x: 200, y: 120, width: 80, height: 60, rotation: 0 },
			SHAPE_STYLE,
		);
		const document = {
			...baseDocument,
			layers: [text, shape],
			groups: [{ id: "g1", name: "Group", layerIds: [text.id, shape.id] }],
		};

		const spy = () => {
			const calls: unknown[][] = [];
			const fn = (...args: unknown[]) => {
				calls.push(args);
			};
			return Object.assign(fn, { calls });
		};
		const setLayerLocked = spy();
		const setLayerGroupLocked = spy();
		const lockSelectedLayers = spy();
		const setLayerHidden = spy();
		const setLayerGroupHidden = spy();
		const hideSelectedLayers = spy();
		const editTextLayer = spy();
		const zoom = spy();

		const actions = {
			setLayerLocked,
			setLayerGroupLocked,
			lockSelectedLayers,
			setLayerHidden,
			setLayerGroupHidden,
			hideSelectedLayers,
			duplicateSelectedLayers: () => {},
			arrangeSelectedLayers: () => {},
			groupSelectedLayers: () => {},
			ungroupSelection: () => {},
			selectAll: () => {},
		} as unknown as EditorStoreActions;
		const tools = {
			addToStickers: () => null,
			saveToKit: () => null,
			editTextLayer,
			editShapeLabel: () => {},
			layerStarters: { pen: () => {} },
		} as unknown as EditorTools;

		withPlatformOs("web", () => {
			// Single text layer
			const single = buildWorkspaceContextMenu({
				document,
				selectedLayer: text,
				selectedLayers: [text],
				selectedLayerIds: [text.id],
				editableText: text,
				editableShape: null,
				draftOpen: false,
				showingOriginal: false,
				eyedropperOpen: false,
				tool: null,
				wide: true,
				rulersShown: true,
				zen: false,
				actions,
				tools,
				clipboard: NOOP_CLIPBOARD,
				styleClipboard: NOOP_STYLE_CLIPBOARD,
				canvasRef: { current: { zoom } as never },
				flipSelected: () => {},
				deleteSelected: () => {},
				toggleRulers: () => {},
				toggleZen: () => {},
			});
			assert.ok(single);
			single.actions.onLock();
			single.actions.onHide();
			single.actions.onEditText?.();
			single.actions.onZoom("fit");
			assert.deepEqual(setLayerLocked.calls, [[text.id, true]]);
			assert.deepEqual(setLayerHidden.calls, [[text.id, true]]);
			assert.equal(editTextLayer.calls.length, 1);
			assert.deepEqual(zoom.calls, [["fit"]]);

			// Grouped selection
			const grouped = buildWorkspaceContextMenu({
				document,
				selectedLayer: undefined,
				selectedLayers: [text, shape],
				selectedLayerIds: [text.id, shape.id],
				editableText: null,
				editableShape: null,
				draftOpen: false,
				showingOriginal: false,
				eyedropperOpen: false,
				tool: null,
				wide: true,
				rulersShown: false,
				zen: false,
				actions,
				tools,
				clipboard: NOOP_CLIPBOARD,
				styleClipboard: NOOP_STYLE_CLIPBOARD,
				canvasRef: { current: null },
				flipSelected: () => {},
				deleteSelected: () => {},
				toggleRulers: () => {},
				toggleZen: () => {},
			});
			assert.ok(grouped);
			grouped.actions.onLock();
			grouped.actions.onHide();
			assert.deepEqual(setLayerGroupLocked.calls, [["g1", true]]);
			assert.deepEqual(setLayerGroupHidden.calls, [["g1", true]]);

			// Ungrouped multi-selection
			const ungrouped = buildWorkspaceContextMenu({
				document: { ...document, groups: [] },
				selectedLayer: undefined,
				selectedLayers: [text, shape],
				selectedLayerIds: [text.id, shape.id],
				editableText: null,
				editableShape: null,
				draftOpen: false,
				showingOriginal: false,
				eyedropperOpen: false,
				tool: null,
				wide: true,
				rulersShown: false,
				zen: false,
				actions,
				tools,
				clipboard: NOOP_CLIPBOARD,
				styleClipboard: NOOP_STYLE_CLIPBOARD,
				canvasRef: { current: null },
				flipSelected: () => {},
				deleteSelected: () => {},
				toggleRulers: () => {},
				toggleZen: () => {},
			});
			assert.ok(ungrouped);
			ungrouped.actions.onLock();
			ungrouped.actions.onHide();
			assert.equal(lockSelectedLayers.calls.length, 1);
			assert.equal(hideSelectedLayers.calls.length, 1);
		});
	});
});
