/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { crispShadow, softShadow } from "../../../layers/shadow";
import {
	createShapeLayer,
	SHAPE_SIZES,
	type ShapeKind,
	type ShapeLayer,
	type ShapeStyle,
} from "../../../layers/shape/shape";
import { restyleShape } from "../../../layers/shape/shapeEdits";
import {
	defaultShapeSettings,
	parseShapeSettings,
	type ShapeSettings,
	settingsCornerRadius,
	settingsFillMode,
	shapePatch,
	shapePresetIndex,
	shapeSizePx,
	shapeSizeToSlider,
	shapeStyleFor,
	sliderToShapeSize,
	stepShapeSize,
	withBothLineTips,
	withCornerRadius,
	withFillMode,
	withPolygonSides,
	withSelectedShape,
	withShapeKind,
	withShapeSize,
	withShapeSizePx,
	withStarInnerRatio,
	withStarPoints,
	withSwappedLineTips,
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

	test("handles polygon sides and star points/innerRatio across settings helpers", () => {
		const polySettings = withPolygonSides(
			{ ...defaultShapeSettings, shape: "polygon", cornerRadius: 12 },
			9,
		);
		assert.equal(polySettings.sides, 9);
		assert.equal(withPolygonSides(polySettings, 99).sides, 12);
		assert.equal(withPolygonSides(polySettings, 1).sides, 3);
		const polyStyle = shapeStyleFor(polySettings, {
			width: 1000,
			height: 1000,
		});
		assert.equal(polyStyle.sides, 9);
		assert.equal(polyStyle.cornerRadius, 12);
		assert.equal(polyStyle.points, undefined);

		const starSettings = withStarInnerRatio(
			withStarPoints({ ...defaultShapeSettings, shape: "star" }, 8),
			0.3,
		);
		assert.equal(starSettings.points, 8);
		assert.equal(starSettings.innerRatio, 0.3);
		assert.equal(withStarPoints(starSettings, 2).points, 3);
		assert.equal(withStarInnerRatio(starSettings, 0.05).innerRatio, 0.15);
		assert.equal(withStarInnerRatio(starSettings, 0.99).innerRatio, 0.85);
		const starStyle = shapeStyleFor(starSettings, {
			width: 1000,
			height: 1000,
		});
		assert.equal(starStyle.points, 8);
		assert.equal(starStyle.innerRatio, 0.3);
		assert.equal(starStyle.sides, undefined);

		const starLayer = createShapeLayer(
			"star",
			{ x: 0, y: 0, rotation: 0, width: 200, height: 200 },
			{ color: "#FF3B30", strokeWidth: 10, points: 7, innerRatio: 0.6 },
		);
		const synced = withSelectedShape(defaultShapeSettings, starLayer, {
			width: 1000,
			height: 1000,
		});
		assert.equal(synced.shape, "star");
		assert.equal(synced.points, 7);
		assert.equal(synced.innerRatio, 0.6);

		const patch = shapePatch(
			defaultShapeSettings,
			starSettings,
			{ width: 1000, height: 1000 },
			1,
		);
		assert.equal(patch.shape, "star");
		assert.equal(patch.points, 8);
		assert.equal(patch.innerRatio, 0.3);

		const parsed = parseShapeSettings({
			shape: "star",
			sides: 10,
			points: 7,
			innerRatio: 0.32,
		});
		assert.equal(parsed.shape, "star");
		assert.equal(parsed.sides, 10);
		assert.equal(parsed.points, 7);
		assert.equal(parsed.innerRatio, 0.32);

		const clamped = parseShapeSettings({
			sides: 20,
			points: 1,
			innerRatio: 0.99,
		});
		assert.equal(clamped.sides, 12);
		assert.equal(clamped.points, 3);
		assert.equal(clamped.innerRatio, 0.85);
	});

	test("handles line routing, independent tips, legacy line preference fallback, and swap/both helpers", () => {
		// Legacy saved preference with shape: "line" and no tip fields falls back to none/none.
		const legacyLinePrefs = parseShapeSettings({ shape: "line" });
		assert.equal(legacyLinePrefs.lineRouting, "straight");
		assert.equal(legacyLinePrefs.startTip, "none");
		assert.equal(legacyLinePrefs.endTip, "none");

		// Switching between line and arrow adjusts default endTip intuitively.
		const asArrow = withShapeKind(legacyLinePrefs, "arrow");
		assert.equal(asArrow.endTip, "arrow");
		const backToLine = withShapeKind(asArrow, "line");
		assert.equal(backToLine.endTip, "none");

		// Swap and Both helpers.
		const swapped = withSwappedLineTips(asArrow);
		assert.equal(swapped.startTip, "arrow");
		assert.equal(swapped.endTip, "none");
		const doubled = withBothLineTips(asArrow);
		assert.equal(doubled.startTip, "arrow");
		assert.equal(doubled.endTip, "arrow");
		// Toggling Both again returns to single end.
		const singleAgain = withBothLineTips(doubled);
		assert.equal(singleAgain.startTip, "none");
		assert.equal(singleAgain.endTip, "arrow");

		// shapeStyleFor carries custom routing/tips and omits defaults.
		const customStyle = shapeStyleFor(
			{
				...asArrow,
				lineRouting: "elbow",
				startTip: "bar",
				endTip: "chevron",
			},
			{ width: 1000, height: 1000 },
		);
		assert.equal(customStyle.routing, "elbow");
		assert.equal(customStyle.startTip, "bar");
		assert.equal(customStyle.endTip, "chevron");

		// shapePatch seeds default bend when switching a straight line to curved/elbow and clears on straight.
		const straightLayer = createShapeLayer(
			"arrow",
			{ x: 0, y: 0, rotation: 0, width: 250, height: 0 },
			{ color: "#FF3B30", strokeWidth: 8 },
		);
		const synced = withSelectedShape(defaultShapeSettings, straightLayer, {
			width: 1000,
			height: 1000,
		});
		const toCurved = shapePatch(
			synced,
			{ ...synced, lineRouting: "curved" },
			{ width: 1000, height: 1000 },
			1,
			straightLayer,
		);
		assert.equal(toCurved.routing, "curved");
		assert.ok((toCurved.bend ?? 0) < 0);

		// A curve's bend means something else to an elbow, and the other way round.
		const bent = {
			...straightLayer,
			routing: "curved",
			bend: 33,
		} as ShapeLayer;
		const bendAs = (lineRouting: "curved" | "elbow", layer: ShapeLayer) =>
			shapePatch(
				{
					...synced,
					lineRouting: lineRouting === "curved" ? "elbow" : "curved",
				},
				{ ...synced, lineRouting },
				{ width: 1000, height: 1000 },
				1,
				layer,
			).bend;
		assert.equal(bendAs("elbow", bent), -55);
		assert.equal(bendAs("curved", bent), -55);
		assert.equal(
			bendAs("elbow", {
				...bent,
				startBinding: { layerId: "a", anchor: "right" },
			} as ShapeLayer),
			0,
		);

		const toStraight = shapePatch(
			{ ...synced, lineRouting: "curved" },
			synced,
			{ width: 1000, height: 1000 },
			1,
			straightLayer,
		);
		assert.equal(toStraight.routing, "straight");
		assert.equal(toStraight.bend, 0);
	});

	test("applies smart defaults for callout and step badge and converts badge sequence values", () => {
		const asCallout = withShapeKind(defaultShapeSettings, "callout");
		assert.equal(asCallout.shape, "callout");
		assert.ok(settingsCornerRadius(asCallout) > 0);

		const asBadge = withShapeKind(defaultShapeSettings, "badge");
		assert.equal(asBadge.shape, "badge");
		assert.equal(settingsFillMode(asBadge), "filled");

		const badgeStyle = shapeStyleFor(
			{ ...asBadge, badgeSequence: "letters" },
			{ width: 1000, height: 1000 },
			undefined,
			"C",
		);
		assert.equal(badgeStyle.badgeSequence, "letters");
		assert.equal(badgeStyle.badgeText, "C");

		const badgeLayer = createShapeLayer(
			"badge",
			{ x: 0, y: 0, rotation: 0, width: 64, height: 64 },
			{ color: "#FF3B30", strokeWidth: 8, fillMode: "filled", badgeText: "3" },
		);
		const synced = withSelectedShape(defaultShapeSettings, badgeLayer, {
			width: 1000,
			height: 1000,
		});
		const toLetters = shapePatch(
			synced,
			{ ...synced, badgeSequence: "letters" },
			{ width: 1000, height: 1000 },
			1,
			badgeLayer,
		);
		assert.equal(toLetters.badgeSequence, "letters");
		assert.equal(toLetters.badgeText, "C");

		const parsed = parseShapeSettings({
			shape: "badge",
			badgeSequence: "letters",
		});
		assert.equal(parsed.shape, "badge");
		assert.equal(parsed.badgeSequence, "letters");
		assert.equal(
			parseShapeSettings({ badgeSequence: "invalid" }).badgeSequence,
			"numbers",
		);
	});

	test("persists, parses, syncs, and patches optional shape shadow with legacy fallback", () => {
		assert.equal(defaultShapeSettings.shadow, null);
		assert.equal(parseShapeSettings({ shape: "rectangle" }).shadow, null);
		assert.equal(
			parseShapeSettings({ shape: "rectangle", shadow: "bad" }).shadow,
			null,
		);
		assert.equal(
			parseShapeSettings({
				shape: "rectangle",
				shadow: { color: "not-hex", blur: 0.12, offsetX: 0, offsetY: 0.04 },
			}).shadow,
			null,
		);

		const parsed = parseShapeSettings({
			shape: "callout",
			shadow: softShadow("#18191A"),
		});
		assert.deepEqual(parsed.shadow, softShadow("#18191A"));

		const noShadowStyle = shapeStyleFor(defaultShapeSettings, {
			width: 1000,
			height: 1000,
		});
		assert.equal("shadow" in noShadowStyle, false);

		const boxShadowStyle = shapeStyleFor(
			{ ...defaultShapeSettings, shadow: softShadow("#112233") },
			{ width: 1000, height: 1000 },
		);
		assert.deepEqual(boxShadowStyle.shadow, softShadow("#112233"));

		const lineShadowStyle = shapeStyleFor(
			{
				...defaultShapeSettings,
				shape: "arrow",
				shadow: crispShadow("#445566"),
			},
			{ width: 1000, height: 1000 },
		);
		assert.deepEqual(lineShadowStyle.shadow, crispShadow("#445566"));

		const shadowedLayer = createShapeLayer(
			"rectangle",
			{ x: 0, y: 0, rotation: 0, width: 200, height: 120 },
			{ color: "#FF3B30", strokeWidth: 10, shadow: crispShadow("#223344") },
		);
		const synced = withSelectedShape(defaultShapeSettings, shadowedLayer, {
			width: 1000,
			height: 1000,
		});
		assert.deepEqual(synced.shadow, crispShadow("#223344"));

		const unchangedPatch = shapePatch(
			synced,
			{ ...synced, shadow: crispShadow("#223344") },
			{ width: 1000, height: 1000 },
			1,
			shadowedLayer,
		);
		assert.equal("shadow" in unchangedPatch, false);

		const updatedPatch = shapePatch(
			synced,
			{ ...synced, shadow: softShadow("#556677") },
			{ width: 1000, height: 1000 },
			1,
			shadowedLayer,
		);
		assert.deepEqual(updatedPatch.shadow, softShadow("#556677"));

		const clearedPatch = shapePatch(
			synced,
			{ ...synced, shadow: null },
			{ width: 1000, height: 1000 },
			1,
			shadowedLayer,
		);
		assert.equal(clearedPatch.shadow, null);
	});
});

const canvas = { width: 1000, height: 1000 };

const styleAfter = (settings: ShapeSettings, ...kinds: ShapeKind[]) =>
	shapeStyleFor(kinds.reduce(withShapeKind, settings), canvas);

const layerOf = (shape: ShapeKind, style: Partial<ShapeStyle> = {}) =>
	createShapeLayer(
		shape,
		{ x: 0, y: 0, rotation: 0, width: 200, height: 100 },
		{ color: "#FF3B30", strokeWidth: 8, ...style },
	);

// What picking `shape` for a selected layer does to it.
function converted(
	saved: ShapeSettings,
	layer: ReturnType<typeof layerOf>,
	shape: ShapeKind,
) {
	const before = withSelectedShape(saved, layer, canvas);
	const patch = shapePatch(
		before,
		withShapeKind(before, shape),
		canvas,
		layer.transform.scaleX,
		layer,
	);
	const next = restyleShape(layer, patch);
	assert.equal(next.shape, shape);
	return next as typeof next & { fillMode?: string; cornerRadius?: number };
}

describe("callout and badge styles", () => {
	test("a callout leaves the next rectangle sharp", () => {
		assert.equal(styleAfter(defaultShapeSettings, "callout").cornerRadius, 16);
		const rectangle = styleAfter(defaultShapeSettings, "callout", "rectangle");
		assert.equal(rectangle.cornerRadius, undefined);
	});

	test("a badge leaves the next rectangle outlined", () => {
		assert.equal(styleAfter(defaultShapeSettings, "badge").fillMode, "filled");
		const rectangle = styleAfter(defaultShapeSettings, "badge", "rectangle");
		assert.equal(rectangle.fillMode, undefined);
	});

	test("a sharp callout and an outlined badge stay that way", () => {
		const callout = withCornerRadius(
			withShapeKind(defaultShapeSettings, "callout"),
			0,
		);
		assert.equal(
			styleAfter(callout, "rectangle", "callout").cornerRadius,
			undefined,
		);
		const badge = withFillMode(
			withShapeKind(defaultShapeSettings, "badge"),
			"outline",
		);
		assert.equal(styleAfter(badge, "rectangle", "badge").fillMode, undefined);
	});

	test("a selected callout or badge keeps its radius and fill to itself", () => {
		const fromCallout = withSelectedShape(
			defaultShapeSettings,
			layerOf("callout", { cornerRadius: 30 }),
			canvas,
		);
		assert.equal(settingsCornerRadius(fromCallout), 30);
		assert.equal(styleAfter(fromCallout, "rectangle").cornerRadius, undefined);

		const fromBadge = withSelectedShape(
			defaultShapeSettings,
			layerOf("badge", { fillMode: "tinted" }),
			canvas,
		);
		assert.equal(settingsFillMode(fromBadge), "tinted");
		assert.equal(styleAfter(fromBadge, "rectangle").fillMode, undefined);
	});

	test("a sharp shape turned into a callout gets the callout's radius", () => {
		const own = withShapeKind(
			withCornerRadius(withShapeKind(defaultShapeSettings, "callout"), 40),
			"rectangle",
		);
		assert.equal(
			converted(defaultShapeSettings, layerOf("rectangle"), "callout")
				.cornerRadius,
			16,
		);
		assert.equal(
			converted(own, layerOf("rectangle"), "callout").cornerRadius,
			40,
		);
		// An ellipse has no corners, whatever radius the next rectangle would get.
		const rounded = withCornerRadius(own, 30);
		assert.equal(
			converted(rounded, layerOf("ellipse"), "callout").cornerRadius,
			40,
		);
		assert.equal(
			converted(rounded, layerOf("rectangle", { cornerRadius: 24 }), "callout")
				.cornerRadius,
			24,
		);
	});

	test("a callout turned into another shape keeps its radius", () => {
		const sharedRadius = withCornerRadius(defaultShapeSettings, 30);
		assert.equal(
			converted(sharedRadius, layerOf("callout"), "rectangle").cornerRadius,
			undefined,
		);
		assert.equal(
			converted(
				defaultShapeSettings,
				layerOf("callout", { cornerRadius: 24 }),
				"rectangle",
			).cornerRadius,
			24,
		);
	});

	test("an outlined shape turned into a badge gets the badge's fill", () => {
		const tintedBadges = withShapeKind(
			withFillMode(withShapeKind(defaultShapeSettings, "badge"), "tinted"),
			"rectangle",
		);
		assert.equal(
			converted(defaultShapeSettings, layerOf("rectangle"), "badge").fillMode,
			"filled",
		);
		assert.equal(
			converted(tintedBadges, layerOf("ellipse"), "badge").fillMode,
			"tinted",
		);
		assert.equal(
			converted(
				tintedBadges,
				layerOf("rectangle", { fillMode: "filled" }),
				"badge",
			).fillMode,
			"filled",
		);
	});

	test("a badge turned into another shape keeps its fill", () => {
		assert.equal(
			converted(
				defaultShapeSettings,
				layerOf("badge", { fillMode: "filled" }),
				"rectangle",
			).fillMode,
			"filled",
		);
		assert.equal(
			converted(
				withFillMode(defaultShapeSettings, "filled"),
				layerOf("badge"),
				"rectangle",
			).fillMode,
			undefined,
		);
	});

	test("settings saved before get the callout and badge defaults", () => {
		const parsed = parseShapeSettings({
			shape: "rectangle",
			fillMode: "outline",
			cornerRadius: 0,
		});
		assert.equal(parsed.calloutCornerRadius, 16);
		assert.equal(parsed.badgeFillMode, "filled");

		const kept = parseShapeSettings({
			calloutCornerRadius: 0,
			badgeFillMode: "outline",
		});
		assert.equal(kept.calloutCornerRadius, 0);
		assert.equal(kept.badgeFillMode, "outline");
	});
});
