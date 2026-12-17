/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { createShapeLayer, SHAPE_SIZES } from "../../../layers/shape/shape";
import {
	defaultShapeSettings,
	parseShapeSettings,
	shapePatch,
	shapePresetIndex,
	shapeSizePx,
	shapeSizeToSlider,
	shapeStyleFor,
	sliderToShapeSize,
	stepShapeSize,
	withCornerRadius,
	withSelectedShape,
	withShapeSize,
	withShapeSizePx,
} from "../shapeSettings";

describe("shapeStyleFor", () => {
	test("calculates stroke width by shorter canvas side and omits outline defaults", () => {
		const style = shapeStyleFor(defaultShapeSettings, {
			width: 2000,
			height: 1000,
		});
		assert.equal(style.color, defaultShapeSettings.color);
		assert.equal(style.strokeWidth, defaultShapeSettings.size * 1000);
		assert.equal(style.fillMode, undefined);
		assert.equal(style.fill, undefined);
		assert.equal(style.cornerRadius, undefined);
		assert.equal(style.strokeStyle, undefined);
		assert.equal(style.roughSeed, undefined);
	});

	test("includes strokeStyle on boxes and lines, passing roughSeed only for rough", () => {
		const dashedLine = shapeStyleFor(
			{ ...defaultShapeSettings, shape: "line", strokeStyle: "dashed" },
			{ width: 1000, height: 1000 },
			999,
		);
		assert.equal(dashedLine.strokeStyle, "dashed");
		assert.equal(dashedLine.roughSeed, undefined);

		const roughBox = shapeStyleFor(
			{ ...defaultShapeSettings, strokeStyle: "rough" },
			{ width: 1000, height: 1000 },
			999,
		);
		assert.equal(roughBox.strokeStyle, "rough");
		assert.equal(roughBox.roughSeed, 999);
	});

	test("includes fillMode, fill, and cornerRadius on boxes, omitting them on lines", () => {
		const boxStyle = shapeStyleFor(
			{
				...defaultShapeSettings,
				fillMode: "tinted",
				fillColor: "#FFFFFF",
				cornerRadius: 16,
			},
			{ width: 1000, height: 1000 },
		);
		assert.equal(boxStyle.fillMode, "tinted");
		assert.equal(boxStyle.fill, "#FFFFFF");
		assert.equal(boxStyle.cornerRadius, 16);

		const lineStyle = shapeStyleFor(
			{
				...defaultShapeSettings,
				shape: "arrow",
				fillMode: "filled",
				fillColor: "#FFFFFF",
				cornerRadius: 16,
			},
			{ width: 1000, height: 1000 },
		);
		assert.equal(lineStyle.fillMode, undefined);
		assert.equal(lineStyle.fill, undefined);
		assert.equal(lineStyle.cornerRadius, undefined);
	});
});

describe("continuous size helpers", () => {
	test("round-trips slider positions and detects quick-pick presets", () => {
		const along = shapeSizeToSlider(SHAPE_SIZES[2]);
		const back = sliderToShapeSize(along);
		assert.ok(Math.abs(back - SHAPE_SIZES[2]) < 1e-4);
		assert.equal(shapePresetIndex(SHAPE_SIZES[0]), 0);
		assert.equal(shapePresetIndex(SHAPE_SIZES[4]), 4);
		assert.equal(shapePresetIndex(0.016), -1);
	});

	test("steps size multiplicatively and converts px values cleanly", () => {
		const bigger = stepShapeSize(defaultShapeSettings, 1);
		assert.ok(bigger.size > defaultShapeSettings.size);
		const smaller = stepShapeSize(defaultShapeSettings, -1);
		assert.ok(smaller.size < defaultShapeSettings.size);

		const exact = withShapeSizePx(defaultShapeSettings, 25, 1000);
		assert.equal(shapeSizePx(exact.size, 1000), 25);
		assert.equal(
			withShapeSize(defaultShapeSettings, Number.NaN),
			defaultShapeSettings,
		);
		assert.equal(withCornerRadius(defaultShapeSettings, -10).cornerRadius, 0);
		assert.equal(withCornerRadius(defaultShapeSettings, 18.6).cornerRadius, 19);
	});
});

describe("withSelectedShape", () => {
	test("reflects shape kind, color, continuous size, fillMode, fill, and cornerRadius", () => {
		const layer = createShapeLayer(
			"rectangle",
			{ x: 0, y: 0, rotation: 0, width: 200, height: 100 },
			{
				color: "#00FF00",
				strokeWidth: 15,
				fillMode: "filled",
				fill: "#FFFFFF",
				cornerRadius: 24,
				strokeStyle: "dotted",
			},
		);
		const size = { width: 1000, height: 1000 };
		const settings = withSelectedShape(defaultShapeSettings, layer, size);
		assert.equal(settings.shape, "rectangle");
		assert.equal(settings.color, "#00FF00");
		assert.equal(settings.size, 0.015);
		assert.equal(settings.fillMode, "filled");
		assert.equal(settings.fillColor, "#FFFFFF");
		assert.equal(settings.cornerRadius, 24);
		assert.equal(settings.strokeStyle, "dotted");

		const roughLine = createShapeLayer(
			"arrow",
			{ x: 0, y: 0, rotation: 0, width: 200, height: 0 },
			{ color: "#18191A", strokeWidth: 10, strokeStyle: "rough" },
		);
		assert.equal(
			withSelectedShape(defaultShapeSettings, roughLine, size).strokeStyle,
			"rough",
		);
	});
});

describe("shapePatch", () => {
	test("generates patch for modified shape properties", () => {
		const before = defaultShapeSettings;
		const after = {
			...before,
			shape: "ellipse" as const,
			color: "#0000FF",
			size: SHAPE_SIZES[0],
			fillMode: "tinted" as const,
			fillColor: "#FFFFFF",
			cornerRadius: 12,
			strokeStyle: "dashed" as const,
		};
		const size = { width: 1000, height: 1000 };
		const patch = shapePatch(before, after, size, 1);
		assert.equal(patch.shape, "ellipse");
		assert.equal(patch.color, "#0000FF");
		assert.equal(patch.strokeWidth, SHAPE_SIZES[0] * 1000);
		assert.equal(patch.fillMode, "tinted");
		assert.equal(patch.fill, "#FFFFFF");
		assert.equal(patch.cornerRadius, 12);
		assert.equal(patch.strokeStyle, "dashed");
	});
});

describe("parseShapeSettings", () => {
	test("falls back to default on invalid values", () => {
		assert.deepEqual(parseShapeSettings(null), defaultShapeSettings);
		assert.deepEqual(parseShapeSettings({}), defaultShapeSettings);
	});

	test("migrates legacy sizeIndex and brushSettings.sizes.shape preferences", () => {
		const legacyIndex = parseShapeSettings({
			shape: "line",
			color: "#123456",
			sizeIndex: 4,
		});
		assert.equal(legacyIndex.shape, "line");
		assert.equal(legacyIndex.color, "#123456");
		assert.equal(legacyIndex.size, SHAPE_SIZES[4]);
		assert.equal(legacyIndex.fillMode, "outline");
		assert.equal(legacyIndex.fillColor, null);
		assert.equal(legacyIndex.cornerRadius, 0);
		assert.equal(legacyIndex.strokeStyle, "solid");

		const legacyBrush = parseShapeSettings({ sizes: { shape: 0 } });
		assert.equal(legacyBrush.size, SHAPE_SIZES[0]);
		assert.equal(legacyBrush.strokeStyle, "solid");
	});

	test("restores new continuous size, fillMode, fillColor, cornerRadius, and strokeStyle", () => {
		const parsed = parseShapeSettings({
			shape: "rectangle",
			color: "#0A84FF",
			size: 0.0175,
			fillMode: "tinted",
			fillColor: "#FFD60A",
			cornerRadius: 22,
			strokeStyle: "rough",
		});
		assert.equal(parsed.size, 0.0175);
		assert.equal(parsed.fillMode, "tinted");
		assert.equal(parsed.fillColor, "#FFD60A");
		assert.equal(parsed.cornerRadius, 22);
		assert.equal(parsed.strokeStyle, "rough");
		assert.equal(
			parseShapeSettings({ strokeStyle: "wavy" }).strokeStyle,
			"solid",
		);
	});
});
