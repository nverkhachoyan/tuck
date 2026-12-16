/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	createDrawingLayer,
	MIN_OPACITY,
	PEN_SIZES,
} from "../../../layers/drawing/drawing.ts";
import { sameStyle } from "../../../layers/drawing/marks.ts";
import {
	defaultPenSettings,
	MAX_SIZE_SHARE,
	MIN_SIZE_SHARE,
	markPatch,
	opacityToSlider,
	PEN_SIZE_RANGE,
	parsePenSettings,
	penBrushFor,
	penColor,
	penLineOf,
	penSizePx,
	presetIndex,
	sizeToSlider,
	sliderToOpacity,
	sliderToSize,
	stepPenSize,
	withBrushSize,
	withPenColor,
	withPenEnds,
	withPenOpacity,
	withPenSize,
	withPenSizePx,
	withSelectedMark,
} from "../penSettings.ts";

describe("penBrushFor", () => {
	test("sizes the pen by the canvas's shorter side", () => {
		const brush = penBrushFor(defaultPenSettings, {
			width: 4000,
			height: 3000,
		});
		assert.deepEqual(brush, {
			type: "pen",
			color: defaultPenSettings.colors.pen,
			width: defaultPenSettings.sizes.pen * 3000,
		});
	});

	test("gives a highlighter its own color and marker tip", () => {
		const settings = {
			...defaultPenSettings,
			tip: "marker" as const,
			colors: { ...defaultPenSettings.colors, marker: "#FFD60A" },
		};
		const brush = penBrushFor(settings, { width: 1000, height: 2000 });
		assert.deepEqual(brush, {
			type: "pen",
			color: "#FFD60A",
			width: settings.sizes.marker * 1000,
			tip: "marker",
			ends: "rounded",
		});
	});

	test("gives neon its own color and tip", () => {
		const settings = {
			...defaultPenSettings,
			tip: "neon" as const,
			colors: { ...defaultPenSettings.colors, neon: "#0A84FF" },
		};
		const brush = penBrushFor(settings, { width: 1000, height: 2000 });
		assert.deepEqual(brush, {
			type: "pen",
			color: "#0A84FF",
			width: settings.sizes.neon * 1000,
			tip: "neon",
		});
	});

	test("saves ends only where a tip has them and they aren't square", () => {
		const ink = { ...defaultPenSettings, tip: "ink" as const };
		const size = { width: 1000, height: 1000 };
		assert.equal(penBrushFor(ink, size).ends, "rounded");
		assert.equal(penBrushFor(withPenEnds(ink, "square"), size).ends, undefined);
		assert.equal(penBrushFor(withPenEnds(ink, "round"), size).ends, "round");
		assert.equal(
			penBrushFor({ ...defaultPenSettings, tip: "neon" }, size).ends,
			undefined,
		);
	});

	test("saves opacity only where it isn't the tip's own", () => {
		const size = { width: 1000, height: 1000 };
		assert.equal(penBrushFor(defaultPenSettings, size).opacity, undefined);
		const faded = withPenOpacity(defaultPenSettings, 0.5);
		assert.equal(penBrushFor(faded, size).opacity, 0.5);
		const ink = { ...defaultPenSettings, tip: "ink" as const };
		assert.equal(penBrushFor(ink, size).opacity, undefined);
		const highlight = { ...defaultPenSettings, tip: "marker" as const };
		assert.equal(withPenOpacity(highlight, 0.3), highlight);
	});
});

describe("penColor & withPenColor", () => {
	test("changes the open tip's color alone", () => {
		const ink = { ...defaultPenSettings, tip: "ink" as const };
		const updated = withPenColor(ink, "#ABCDEF");
		assert.equal(penColor(updated), "#ABCDEF");
		assert.deepEqual(updated.colors, {
			...defaultPenSettings.colors,
			ink: "#ABCDEF",
		});
	});
});

describe("stepPenSize & withPenSize", () => {
	test("steps the width by a sixth, within custom safety bounds", () => {
		const pen = { ...defaultPenSettings, tip: "pen" as const };
		const bigger = stepPenSize(pen, 1);
		assert.ok(bigger.sizes.pen > pen.sizes.pen);
		assert.ok(
			Math.abs(stepPenSize(bigger, -1).sizes.pen - pen.sizes.pen) < 1e-4,
		);

		const atMin = withPenSize(pen, 0);
		assert.equal(atMin.sizes.pen, MIN_SIZE_SHARE);
		assert.equal(stepPenSize(atMin, -1), atMin);
		const atMax = withPenSize(pen, 2);
		assert.equal(atMax.sizes.pen, MAX_SIZE_SHARE);
		assert.equal(stepPenSize(atMax, 1), atMax);
		assert.equal(withPenSize(pen, -0.5).sizes.pen, MIN_SIZE_SHARE);
		assert.equal(withPenSize(pen, 0.0123456).sizes.pen, 0.01235);
	});

	test("allows custom widths outside the slider range while clamping the slider thumb", () => {
		const pen = { ...defaultPenSettings, tip: "pen" as const };
		const thin = withPenSizePx(pen, 1, 4000);
		assert.equal(thin.sizes.pen, 0.00025);
		assert.equal(penSizePx(thin.sizes.pen, 4000), 1);
		assert.equal(sizeToSlider("pen", thin.sizes.pen), 0);

		const wide = withPenSizePx(pen, 500, 1000);
		assert.equal(wide.sizes.pen, 0.5);
		assert.equal(penSizePx(wide.sizes.pen, 1000), 500);
		assert.equal(sizeToSlider("pen", wide.sizes.pen), 1);

		const full = withPenSizePx(pen, 8192, 8192);
		assert.equal(full.sizes.pen, MAX_SIZE_SHARE);
		assert.equal(penSizePx(full.sizes.pen, 8192), 8192);
		assert.equal(parsePenSettings(full).sizes.pen, MAX_SIZE_SHARE);

		const stepped = stepPenSize(wide, -1);
		assert.ok(
			stepped.sizes.pen < 0.5 && stepped.sizes.pen > PEN_SIZE_RANGE.pen[1],
		);
	});

	test("the slider runs across the range and back", () => {
		const [min, max] = PEN_SIZE_RANGE.ink;
		assert.equal(sliderToSize("ink", 0), min);
		assert.equal(sliderToSize("ink", 1), max);
		assert.equal(sliderToSize("ink", -0.5), min);
		assert.equal(sliderToSize("ink", 1.5), max);
		const share = PEN_SIZES.ink[2];
		assert.ok(
			Math.abs(sliderToSize("ink", sizeToSlider("ink", share)) - share) < 1e-4,
		);
	});

	test("marks a quick pick only while the width is one", () => {
		assert.equal(presetIndex("pen", PEN_SIZES.pen[3]), 3);
		assert.equal(presetIndex("pen", PEN_SIZES.pen[3] * 1.2), -1);
	});

	test("the opacity slider maps MIN_OPACITY..1 across 0..1 and keeps bounds steady", () => {
		assert.equal(opacityToSlider(MIN_OPACITY), 0);
		assert.equal(opacityToSlider(1), 1);
		assert.equal(opacityToSlider(0), 0);
		assert.equal(opacityToSlider(2), 1);
		assert.equal(sliderToOpacity(0), MIN_OPACITY);
		assert.equal(sliderToOpacity(1), 1);
		assert.equal(sliderToOpacity(-0.2), MIN_OPACITY);
		assert.equal(sliderToOpacity(1.2), 1);
		assert.equal(sliderToOpacity(opacityToSlider(0.45)), 0.45);
		assert.equal(withPenOpacity(defaultPenSettings, 0.456).opacity.pen, 0.46);
		const atMin = withPenOpacity(defaultPenSettings, MIN_OPACITY);
		assert.equal(withPenOpacity(atMin, 0), atMin);
		assert.equal(withPenOpacity(defaultPenSettings, 1.5), defaultPenSettings);
	});
});

describe("parsePenSettings", () => {
	test("falls back to default on invalid input", () => {
		assert.deepEqual(parsePenSettings(null), defaultPenSettings);
		assert.deepEqual(parsePenSettings("invalid"), defaultPenSettings);
	});

	test("migrates from legacy brush settings and size indexes", () => {
		const legacy = {
			tool: "neon",
			lastBrush: "neon",
			color: "#123456",
			highlightColor: "#654321",
			sizes: { pen: 0, marker: 1, ink: 2, neon: 3 },
		};
		const parsed = parsePenSettings(legacy);
		assert.equal(parsed.tip, "neon");
		assert.deepEqual(parsed.colors, {
			pen: "#123456",
			marker: "#654321",
			ink: "#123456",
			neon: "#123456",
		});
		assert.equal(parsed.sizes.pen, PEN_SIZES.pen[0]);
		assert.equal(parsed.sizes.neon, PEN_SIZES.neon[3]);
		assert.deepEqual(parsed.ends, defaultPenSettings.ends);
		assert.equal(parsed.smoothing, defaultPenSettings.smoothing);
	});

	test("restores each tip's color, over an earlier build's", () => {
		const parsed = parsePenSettings({
			color: "#123456",
			colors: { pen: "#0A84FF", ink: "blue" },
		});
		assert.deepEqual(parsed.colors, {
			pen: "#0A84FF",
			marker: defaultPenSettings.colors.marker,
			ink: "#123456",
			neon: "#123456",
		});
	});

	test("restores free widths, opacities, ends, and smoothing", () => {
		const parsed = parsePenSettings({
			sizes: { pen: 0.0123, marker: 5 },
			opacity: { pen: 0.4, ink: 0.01, neon: "x" },
			ends: { marker: "square", ink: "chisel" },
			smoothing: "strong",
			line: "even",
		});
		assert.equal(parsed.sizes.pen, 0.0123);
		assert.equal(parsed.sizes.marker, defaultPenSettings.sizes.marker);
		assert.equal(parsed.opacity.pen, 0.4);
		assert.equal(parsed.opacity.ink, MIN_OPACITY);
		assert.equal(parsed.opacity.neon, defaultPenSettings.opacity.neon);
		assert.equal(parsed.ends.marker, "square");
		assert.equal(parsed.ends.ink, defaultPenSettings.ends.ink);
		assert.equal(parsed.smoothing, "strong");
		assert.equal(parsed.line, "even");
	});

	test("tapers the pen unless it was set to even", () => {
		assert.equal(parsePenSettings({ tip: "pen" }).line, "tapered");
		assert.equal(parsePenSettings({ line: "wavy" }).line, "tapered");
	});
});

test("only the pen tip has a line to choose", () => {
	assert.equal(penLineOf(defaultPenSettings), "tapered");
	assert.equal(penLineOf({ ...defaultPenSettings, line: "even" }), "even");
	for (const tip of ["marker", "ink", "neon"] as const) {
		assert.equal(penLineOf({ ...defaultPenSettings, tip }), null);
	}
});

describe("withSelectedMark and markPatch", () => {
	const size = { width: 1000, height: 2000 };

	test("shows a highlight's tip, its color, its width and ends", () => {
		const layer = createDrawingLayer({
			type: "pen",
			color: "#30D158",
			width: 41,
			tip: "marker",
			points: [0, 0, 10, 0],
		});
		const settings = withSelectedMark(defaultPenSettings, layer, size);
		assert.equal(settings.tip, "marker");
		assert.equal(settings.colors.marker, "#30D158");
		assert.equal(settings.colors.pen, defaultPenSettings.colors.pen);
		assert.equal(settings.sizes.marker, 0.041);
		// Saved before ends existed, so square.
		assert.equal(settings.ends.marker, "square");
	});

	test("shows a marker's opacity", () => {
		const layer = createDrawingLayer({
			type: "pen",
			color: "#30D158",
			width: 20,
			tip: "ink",
			ends: "round",
			opacity: 0.8,
			points: [0, 0, 10, 0],
		});
		const settings = withSelectedMark(defaultPenSettings, layer, size);
		assert.equal(settings.opacity.ink, 0.8);
		assert.equal(settings.ends.ink, "round");
	});

	test("keeps a mark's own opacity, so new strokes still join it", () => {
		const stroke = {
			type: "pen" as const,
			color: "#30D158",
			width: 20,
			tip: "neon" as const,
			opacity: 0.333,
			points: [0, 0, 10, 0],
		};
		const layer = createDrawingLayer(stroke);
		const settings = withSelectedMark(defaultPenSettings, layer, size);
		assert.equal(settings.opacity.neon, 0.333);
		assert.ok(sameStyle(stroke, penBrushFor(settings, size)));
	});

	test("lists only what changed", () => {
		const before = defaultPenSettings;
		assert.deepEqual(markPatch(before, before, size), {});
		assert.deepEqual(markPatch(before, withPenColor(before, "#0A84FF"), size), {
			color: "#0A84FF",
		});
		const bigger = withPenSize(before, before.sizes.pen * 2);
		assert.deepEqual(Object.keys(markPatch(before, bigger, size)), ["width"]);
		assert.deepEqual(markPatch(before, withPenOpacity(before, 0.5), size), {
			opacity: 0.5,
		});
		assert.equal(
			markPatch(before, { ...before, tip: "neon" }, size).tip,
			"neon",
		);
		assert.equal(markPatch({ ...before, tip: "neon" }, before, size).tip, null);
	});

	test("a new tip with ends brings its ends", () => {
		const before = defaultPenSettings;
		const after = withPenEnds({ ...before, tip: "marker" }, "round");
		const patch = markPatch(before, after, size);
		assert.equal(patch.tip, "marker");
		assert.equal(patch.ends, "round");
	});
});

describe("withBrushSize", () => {
	test("changes the tip's size and opacity together", () => {
		const next = withBrushSize(defaultPenSettings, {
			share: 0.05,
			opacity: 0.5,
		});
		assert.equal(next.sizes.pen, 0.05);
		assert.equal(next.opacity.pen, 0.5);
		assert.equal(next.sizes.ink, defaultPenSettings.sizes.ink);
	});

	test("keeps the same settings when nothing changed, even unrounded", () => {
		const exact = {
			...defaultPenSettings,
			sizes: { ...defaultPenSettings.sizes, pen: 0.0123456 },
			opacity: { ...defaultPenSettings.opacity, pen: 0.456 },
		};
		const same = { share: 0.0123456, opacity: 0.456 };
		assert.equal(withBrushSize(exact, same), exact);
		const thicker = withBrushSize(exact, { ...same, share: 0.05 });
		assert.equal(thicker.opacity.pen, 0.456);
	});

	test("gives the highlighter no opacity", () => {
		const marker = { ...defaultPenSettings, tip: "marker" as const };
		const next = withBrushSize(marker, { share: 0.05, opacity: null });
		assert.equal(next.sizes.marker, 0.05);
		assert.equal(next.opacity, marker.opacity);
	});
});
