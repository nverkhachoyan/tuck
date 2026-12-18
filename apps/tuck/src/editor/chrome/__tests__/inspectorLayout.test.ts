/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	clampInspectorSplitRatio,
	DEFAULT_INSPECTOR_SPLIT_RATIO,
	INSPECTOR_SPLIT_MAX_RATIO,
	INSPECTOR_SPLIT_MIN_RATIO,
	inspectorSplitHeights,
	inspectorTabForRightPanel,
	LAYERS_KEYBOARD_MIN_HEIGHT,
	LAYERS_MIN_HEIGHT,
	PROPS_MIN_HEIGHT,
	parseInspectorSplitRatio,
	parseInspectorTab,
	wideInspectorForLayersKey,
} from "../inspectorLayout";

describe("parseInspectorTab", () => {
	test("accepts valid tabs and defaults to split", () => {
		assert.equal(parseInspectorTab("split"), "split");
		assert.equal(parseInspectorTab("props"), "props");
		assert.equal(parseInspectorTab("layers"), "layers");
		assert.equal(parseInspectorTab(undefined), "split");
		assert.equal(parseInspectorTab("other"), "split");
		assert.equal(parseInspectorTab(42), "split");
	});
});

describe("parseInspectorSplitRatio", () => {
	test("defaults to 0.55 and clamps saved numbers into the safe range", () => {
		assert.equal(
			parseInspectorSplitRatio(undefined),
			DEFAULT_INSPECTOR_SPLIT_RATIO,
		);
		assert.equal(
			parseInspectorSplitRatio("0.5"),
			DEFAULT_INSPECTOR_SPLIT_RATIO,
		);
		assert.equal(
			parseInspectorSplitRatio(Number.NaN),
			DEFAULT_INSPECTOR_SPLIT_RATIO,
		);
		assert.equal(parseInspectorSplitRatio(0.6), 0.6);
		assert.equal(parseInspectorSplitRatio(0.05), INSPECTOR_SPLIT_MIN_RATIO);
		assert.equal(parseInspectorSplitRatio(0.95), INSPECTOR_SPLIT_MAX_RATIO);
		assert.equal(
			clampInspectorSplitRatio(Number.POSITIVE_INFINITY),
			DEFAULT_INSPECTOR_SPLIT_RATIO,
		);
	});
});

describe("inspectorSplitHeights", () => {
	test("splits the body deterministically by ratio and preserves total usable height", () => {
		const split = inspectorSplitHeights({
			bodyHeight: 676,
			splitterHeight: 10,
			ratio: DEFAULT_INSPECTOR_SPLIT_RATIO,
			keyboardOverlap: 0,
		});
		assert.equal(split.usableHeight, 666);
		assert.equal(split.topHeight, Math.round(666 * 0.55));
		assert.equal(split.topHeight + split.bottomHeight, 666);
		assert.equal(split.minTop, PROPS_MIN_HEIGHT);
		assert.equal(split.maxTop, 666 - LAYERS_MIN_HEIGHT);
	});

	test("clamps extreme ratios to minimum pane heights", () => {
		const low = inspectorSplitHeights({
			bodyHeight: 450,
			splitterHeight: 10,
			ratio: 0.25,
			keyboardOverlap: 0,
		});
		assert.equal(low.topHeight, PROPS_MIN_HEIGHT);
		assert.equal(low.bottomHeight, 440 - PROPS_MIN_HEIGHT);

		const high = inspectorSplitHeights({
			bodyHeight: 450,
			splitterHeight: 10,
			ratio: 0.8,
			keyboardOverlap: 0,
		});
		assert.equal(high.bottomHeight, LAYERS_MIN_HEIGHT);
		assert.equal(high.topHeight, 440 - LAYERS_MIN_HEIGHT);
	});

	test("lowers Layers minimum height while the soft keyboard is up", () => {
		const split = inspectorSplitHeights({
			bodyHeight: 414,
			splitterHeight: 14,
			ratio: 0.8,
			keyboardOverlap: 280,
		});
		assert.equal(split.maxTop, 400 - LAYERS_KEYBOARD_MIN_HEIGHT);
		assert.equal(split.topHeight, 400 - LAYERS_KEYBOARD_MIN_HEIGHT);
		assert.equal(split.bottomHeight, LAYERS_KEYBOARD_MIN_HEIGHT);
	});

	test("scales proportionally without overflowing on very short viewports", () => {
		const split = inspectorSplitHeights({
			bodyHeight: 214,
			splitterHeight: 14,
			ratio: 0.55,
			keyboardOverlap: 300,
		});
		assert.equal(split.usableHeight, 200);
		assert.equal(split.topHeight + split.bottomHeight, 200);
		assert.ok(split.topHeight > 0 && split.bottomHeight > 0);
	});

	test("returns zeros before layout has measured", () => {
		assert.deepEqual(
			inspectorSplitHeights({
				bodyHeight: 0,
				splitterHeight: 10,
				ratio: 0.55,
				keyboardOverlap: 0,
			}),
			{ usableHeight: 0, minTop: 0, maxTop: 0, topHeight: 0, bottomHeight: 0 },
		);
	});
});

describe("wideInspectorForLayersKey", () => {
	test("opens the inspector to Layers when collapsed or in Zen", () => {
		assert.deepEqual(
			wideInspectorForLayersKey({
				zen: true,
				inspectorOpen: true,
				tab: "layers",
			}),
			{ zen: false, inspectorOpen: true, tab: "layers" },
		);
		assert.deepEqual(
			wideInspectorForLayersKey({
				zen: false,
				inspectorOpen: false,
				tab: "props",
			}),
			{ zen: false, inspectorOpen: true, tab: "layers" },
		);
	});

	test("switches to Layers from Split or Props, and toggles back to Split from Layers", () => {
		assert.deepEqual(
			wideInspectorForLayersKey({
				zen: false,
				inspectorOpen: true,
				tab: "split",
			}),
			{ zen: false, inspectorOpen: true, tab: "layers" },
		);
		assert.deepEqual(
			wideInspectorForLayersKey({
				zen: false,
				inspectorOpen: true,
				tab: "props",
			}),
			{ zen: false, inspectorOpen: true, tab: "layers" },
		);
		assert.deepEqual(
			wideInspectorForLayersKey({
				zen: false,
				inspectorOpen: true,
				tab: "layers",
			}),
			{ zen: false, inspectorOpen: true, tab: "split" },
		);
	});
});

describe("inspectorTabForRightPanel", () => {
	test("reveals Split when on Layers-only and preserves Split or Props", () => {
		assert.equal(inspectorTabForRightPanel("layers"), "split");
		assert.equal(inspectorTabForRightPanel("split"), "split");
		assert.equal(inspectorTabForRightPanel("props"), "props");
	});
});
