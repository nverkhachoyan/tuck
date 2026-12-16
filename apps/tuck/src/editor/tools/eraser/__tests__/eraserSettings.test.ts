/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	defaultEraserSettings,
	ERASER_SIZE_RANGE,
	ERASER_SIZES,
	eraserBrushFor,
	eraserPresetIndex,
	eraserSizePx,
	eraserSizeToSlider,
	MAX_ERASER_SHARE,
	MIN_ERASER_SHARE,
	parseEraserSettings,
	sliderToEraserSize,
	stepEraserSize,
	withEraserSize,
	withEraserSizePx,
} from "../eraserSettings.ts";

describe("eraserBrushFor", () => {
	test("creates eraser brush sized by shorter canvas side", () => {
		const brush = eraserBrushFor(defaultEraserSettings, {
			width: 1000,
			height: 2000,
		});
		assert.deepEqual(brush, {
			type: "eraser",
			width: defaultEraserSettings.size * 1000,
		});
	});
});

describe("stepEraserSize, withEraserSize, and slider mapping", () => {
	test("steps size continuously within safety bounds", () => {
		const bigger = stepEraserSize(defaultEraserSettings, 1);
		assert.ok(bigger.size > defaultEraserSettings.size);
		assert.ok(
			Math.abs(stepEraserSize(bigger, -1).size - defaultEraserSettings.size) <
				1e-4,
		);

		const atMin = withEraserSize(defaultEraserSettings, 0);
		assert.equal(atMin.size, MIN_ERASER_SHARE);
		assert.equal(stepEraserSize(atMin, -1), atMin);

		const atMax = withEraserSize(
			{ mode: "stroke", size: defaultEraserSettings.size },
			2,
		);
		assert.equal(atMax.mode, "stroke");
		assert.equal(atMax.size, MAX_ERASER_SHARE);
		assert.equal(stepEraserSize(atMax, 1), atMax);
	});

	test("maps slider logarithmically across ERASER_SIZE_RANGE and clamps out-of-range widths", () => {
		const [min, max] = ERASER_SIZE_RANGE;
		assert.equal(sliderToEraserSize(0), min);
		assert.equal(sliderToEraserSize(1), max);
		assert.equal(sliderToEraserSize(-0.5), min);
		assert.equal(sliderToEraserSize(1.5), max);

		const preset = ERASER_SIZES[2];
		assert.ok(
			Math.abs(sliderToEraserSize(eraserSizeToSlider(preset)) - preset) < 1e-4,
		);

		const thin = withEraserSizePx(defaultEraserSettings, 1, 4000);
		assert.equal(thin.size, 0.00025);
		assert.equal(eraserSizePx(thin.size, 4000), 1);
		assert.equal(eraserSizeToSlider(thin.size), 0);

		const wide = withEraserSizePx(defaultEraserSettings, 600, 1000);
		assert.equal(wide.size, 0.6);
		assert.equal(eraserSizePx(wide.size, 1000), 600);
		assert.equal(eraserSizeToSlider(wide.size), 1);

		const full = withEraserSizePx(defaultEraserSettings, 8192, 8192);
		assert.equal(full.size, MAX_ERASER_SHARE);
		assert.equal(eraserSizePx(full.size, 8192), 8192);
	});

	test("marks a quick pick only while the width matches one", () => {
		assert.equal(eraserPresetIndex(ERASER_SIZES[3]), 3);
		assert.equal(eraserPresetIndex(ERASER_SIZES[3] * 1.2), -1);
	});
});

describe("parseEraserSettings", () => {
	test("falls back to default on invalid values", () => {
		assert.deepEqual(parseEraserSettings(null), defaultEraserSettings);
		assert.deepEqual(parseEraserSettings({}), defaultEraserSettings);
		assert.deepEqual(parseEraserSettings({ size: -1 }), defaultEraserSettings);
		assert.deepEqual(parseEraserSettings({ size: 0 }), defaultEraserSettings);
	});

	test("restores continuous sizes and migrates legacy sizeIndex and brushSettings", () => {
		assert.equal(parseEraserSettings({ size: 0.042 }).size, 0.042);
		assert.equal(parseEraserSettings({ size: 0.5 }).size, 0.5);
		assert.equal(parseEraserSettings({ sizeIndex: 1 }).size, ERASER_SIZES[1]);
		assert.equal(
			parseEraserSettings({ sizes: { eraser: 4 } }).size,
			ERASER_SIZES[4],
		);
		assert.equal(
			parseEraserSettings({ size: 0.025, sizeIndex: 0 }).size,
			0.025,
		);
	});

	test("the mode round-trips, and a saved size without one is the Eraser", () => {
		assert.deepEqual(parseEraserSettings({ mode: "stroke", size: 0.02 }), {
			mode: "stroke",
			size: 0.02,
		});
		assert.deepEqual(parseEraserSettings({ sizeIndex: 2 }), {
			mode: "eraser",
			size: ERASER_SIZES[2],
		});
		assert.equal(parseEraserSettings({ mode: "lasso" }).mode, "eraser");
	});
});
