/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { ZOOM_PILL_CLEARANCE } from "../../canvas/viewport/ZoomPill";
import { dockHeights } from "../Dock";
import {
	editorFrame,
	FLOATING_INSPECTOR_INSET,
	INSPECTOR_WIDTH,
	parseInspectorOpen,
	phoneLayoutInsets,
	RAIL_WIDTH,
	wideLayoutInsets,
} from "../useEditorLayout";

describe("editorFrame", () => {
	test("a phone (< 744 pt) keeps the bottom dock", () => {
		for (const width of [375, 390, 430, 743]) {
			assert.deepEqual(
				editorFrame(width),
				{ wide: false, inspectorDocked: false },
				`${width}`,
			);
		}
	});

	test("a narrow tablet or desktop window (744–1023 pt) takes the wide layout with a floating inspector", () => {
		// iPad mini portrait (744), iPad Air portrait (820), iPad 11" portrait
		// (834), 2/3 Split View, and narrow browser windows.
		for (const width of [744, 768, 820, 834, 900, 1023]) {
			assert.deepEqual(
				editorFrame(width),
				{ wide: true, inspectorDocked: false },
				`${width}`,
			);
		}
	});

	test("a window 1024 points wide or more docks the inspector beside the stage", () => {
		// A 13-inch laptop's browser, an iPad in landscape, and a desktop window.
		for (const width of [1024, 1280, 1376, 1470, 1680]) {
			assert.deepEqual(
				editorFrame(width),
				{ wide: true, inspectorDocked: true },
				`${width}`,
			);
		}
	});
});

describe("parseInspectorOpen", () => {
	test("defaults to open unless explicitly collapsed", () => {
		assert.equal(parseInspectorOpen(undefined), true);
		assert.equal(parseInspectorOpen(null), true);
		assert.equal(parseInspectorOpen(true), true);
		assert.equal(parseInspectorOpen("bad"), true);
		assert.equal(parseInspectorOpen(false), false);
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
		const idle = phoneLayoutInsets({ barInset, trayHeight: 0 });
		const withTray = phoneLayoutInsets({ barInset, trayHeight: 120 });

		assert.equal(idle.coveredBottom - idle.trayInset, barInset);
		assert.equal(withTray.coveredBottom - withTray.trayInset, barInset);
		assert.equal(withTray.coveredBottom, barInset + 120);
		assert.equal(idle.coveredRight, 0);
		assert.deepEqual(idle.windowInset, { left: 0, right: 0, bottom: barInset });
	});
});

describe("wideLayoutInsets", () => {
	test("docked open inspector reserves rail and inspector widths without covering the stage", () => {
		const insets = wideLayoutInsets({
			inspectorDocked: true,
			inspectorOpen: true,
			zen: false,
			coveredBottom: 0,
		});
		assert.equal(insets.coveredRight, 0);
		assert.deepEqual(insets.windowInset, {
			left: RAIL_WIDTH,
			right: INSPECTOR_WIDTH,
			bottom: ZOOM_PILL_CLEARANCE,
		});
	});

	test("collapsed docked inspector drops the right window inset", () => {
		const insets = wideLayoutInsets({
			inspectorDocked: true,
			inspectorOpen: false,
			zen: false,
			coveredBottom: 16,
		});
		assert.equal(insets.coveredRight, 0);
		assert.deepEqual(insets.windowInset, {
			left: RAIL_WIDTH,
			right: 0,
			bottom: 16 + ZOOM_PILL_CLEARANCE,
		});
	});

	test("floating 744–1023 pt inspector reserves stage and window right insets only while open", () => {
		const closed = wideLayoutInsets({
			inspectorDocked: false,
			inspectorOpen: false,
			zen: false,
			coveredBottom: 0,
		});
		assert.equal(closed.coveredRight, 0);
		assert.deepEqual(closed.windowInset, {
			left: RAIL_WIDTH,
			right: 0,
			bottom: ZOOM_PILL_CLEARANCE,
		});

		const open = wideLayoutInsets({
			inspectorDocked: false,
			inspectorOpen: true,
			zen: false,
			coveredBottom: 0,
		});
		assert.equal(open.coveredRight, FLOATING_INSPECTOR_INSET);
		assert.deepEqual(open.windowInset, {
			left: RAIL_WIDTH,
			right: FLOATING_INSPECTOR_INSET,
			bottom: ZOOM_PILL_CLEARANCE,
		});
	});

	test("Zen mode clears both rail and inspector insets on docked and floating widths", () => {
		for (const inspectorDocked of [true, false]) {
			const insets = wideLayoutInsets({
				inspectorDocked,
				inspectorOpen: true,
				zen: true,
				coveredBottom: 0,
			});
			assert.equal(insets.coveredRight, 0);
			assert.deepEqual(insets.windowInset, {
				left: 0,
				right: 0,
				bottom: ZOOM_PILL_CLEARANCE,
			});
		}
	});
});
