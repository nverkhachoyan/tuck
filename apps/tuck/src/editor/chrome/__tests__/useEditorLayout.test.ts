/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { dockHeights } from "../Dock";
import { LAYERS_SIDEBAR_INSET } from "../layersPanel/LayersPanel";
import { editorFrame, phoneLayoutInsets } from "../useEditorLayout";

describe("editorFrame", () => {
	test("a phone keeps the dock", () => {
		assert.deepEqual(editorFrame(390), { layersBeside: false, wide: false });
	});

	test("a medium window puts the layers beside the canvas and keeps the dock", () => {
		assert.deepEqual(editorFrame(900), { layersBeside: true, wide: false });
	});

	test("a window 1024 points wide or more takes the wide layout, whatever its height", () => {
		// A 13-inch laptop's browser, an iPad Pro 13-inch in landscape, and a
		// desktop window.
		for (const width of [1024, 1280, 1376, 1470, 1680]) {
			assert.equal(editorFrame(width).wide, true, `${width}`);
		}
	});
});

describe("dockHeights", () => {
	test("keeps a fixed 144 pt dock at default scale and scales cleanly up to 1.35x", () => {
		const base = dockHeights(1);
		assert.equal(base.dock, 144);
		assert.equal(base.tabs + base.toolRow, base.dock);
		assert.equal(dockHeights(0.85).dock, 144);

		const max = dockHeights(1.35);
		assert.equal(max.dock, 163);
		assert.equal(max.tabs + max.toolRow, max.dock);
		// Capped at MAX_TEXT_SCALE = 1.35.
		assert.deepEqual(dockHeights(2), max);
	});
});

describe("phoneLayoutInsets", () => {
	test("fitted canvas bottom stays strictly constant across idle tabs, tools, and open trays", () => {
		const barInset = 170;
		const idle = phoneLayoutInsets({
			barInset,
			trayHeight: 0,
			layersBeside: false,
			layersOpen: false,
		});
		const withTray = phoneLayoutInsets({
			barInset,
			trayHeight: 120,
			layersBeside: false,
			layersOpen: false,
		});
		const withLayersSheet = phoneLayoutInsets({
			barInset,
			trayHeight: 0,
			layersBeside: false,
			layersOpen: true,
		});

		assert.equal(idle.coveredBottom - idle.trayInset, barInset);
		assert.equal(withTray.coveredBottom - withTray.trayInset, barInset);
		assert.equal(
			withLayersSheet.coveredBottom - withLayersSheet.trayInset,
			barInset,
		);
		assert.equal(withTray.coveredBottom, barInset + 120);
		assert.equal(withLayersSheet.coveredRight, 0);
	});

	test("only the 900–1023 pt sidebar reserves right inset when Layers is open", () => {
		const closed = phoneLayoutInsets({
			barInset: 154,
			trayHeight: 0,
			layersBeside: true,
			layersOpen: false,
		});
		const open = phoneLayoutInsets({
			barInset: 154,
			trayHeight: 0,
			layersBeside: true,
			layersOpen: true,
		});
		assert.equal(closed.coveredRight, 0);
		assert.equal(open.coveredRight, LAYERS_SIDEBAR_INSET);
		assert.equal(open.windowInset.right, LAYERS_SIDEBAR_INSET);
	});
});
