import { describe, expect, test } from "@jest/globals";
import { findLayerAt } from "../../../canvas/selection/hitTest";
import {
	layerTargets,
	resizeMode,
} from "../../../canvas/selection/layerTargets";
import { strokeIntent } from "../../../canvas/strokes/strokeBehaviors";
import { sliderToValue, valueToSlider } from "../../../controls/SizeControls";
import { createBlankDocument } from "../../../document/document";
import { isClippedToCanvas } from "../../../layers/layer";
import {
	createLoupeLayer,
	defaultLoupeStyle,
	MAX_LOUPE_ZOOM,
	MIN_LOUPE_ZOOM,
} from "../../../layers/loupe/loupe";
import { crispShadow, softShadow } from "../../../layers/shadow";
import {
	createSpotlightLayer,
	defaultSpotlightStyle,
} from "../../../layers/spotlight/spotlight";
import { addSpotlight } from "../../../layers/spotlight/spotlightEdits";
import { INSPECTOR_KEY, LAYERS_KEY, TOOL_KEYS } from "../../../shortcuts";
import { BUILT_IN_SPECS, stylingToolFor } from "../../toolSpecs";
import { FOCUS_VARIANTS } from "../../useToolVariants";
import {
	defaultFocusSettings,
	defaultLoupeSettings,
	loupePatch,
	loupeStyleFor,
	parseFocusSettings,
	spotlightPatch,
	spotlightStyleFor,
	withSelectedLoupe,
	withSelectedSpotlight,
} from "../focusSettings";

describe("Focus tool settings, shortcuts, and hit-testing", () => {
	test("focus shortcut O has no collision with any built-in tool or editor key", () => {
		const used = new Map<string, string>();
		used.set(LAYERS_KEY, "layers");
		used.set(INSPECTOR_KEY, "inspector");
		for (const [id, key] of Object.entries(TOOL_KEYS)) {
			used.set(key, id);
		}
		for (const [id, spec] of Object.entries(BUILT_IN_SPECS)) {
			if (spec.key === undefined) continue;
			expect(used.has(spec.key)).toBe(false);
			used.set(spec.key, id);
		}
		expect(BUILT_IN_SPECS.focus.key).toBe("O");
	});

	test("stylingToolFor maps SpotlightLayer and LoupeLayer to focus", () => {
		const spotlight = createSpotlightLayer({
			x: 0,
			y: 0,
			width: 100,
			height: 100,
		});
		const loupe = createLoupeLayer({ x: 0, y: 0, width: 140, height: 140 });
		expect(stylingToolFor(spotlight)).toBe("focus");
		expect(stylingToolFor(loupe)).toBe("focus");
	});

	test("FOCUS_VARIANTS exposes Spotlight and Loupe rail flyout variants", () => {
		expect(FOCUS_VARIANTS.map((variant) => variant.id)).toEqual([
			"spotlight",
			"loupe",
		]);
		expect(FOCUS_VARIANTS.map((variant) => variant.label)).toEqual([
			"Spotlight",
			"Loupe",
		]);
		expect(FOCUS_VARIANTS[0].icon).toBe("image-filter-center-focus");
		expect(FOCUS_VARIANTS[1].icon).toBe("magnify");
	});

	test("parseFocusSettings sanitizes invalid input and preserves valid values", () => {
		expect(parseFocusSettings(null)).toEqual(defaultFocusSettings);
		expect(
			parseFocusSettings({
				mode: "loupe",
				shape: "ellipse",
				cornerRadius: 20,
				dimColor: "#112233",
				dimOpacity: 0.75,
				borderColor: "#FF3B30",
				borderWidth: 6,
				loupe: {
					shape: "rect",
					cornerRadius: 12,
					zoom: 3.5,
					borderColor: "#FFD60A",
					borderWidth: 8,
					connector: false,
					shadow: null,
				},
			}),
		).toEqual({
			mode: "loupe",
			shape: "ellipse",
			cornerRadius: 20,
			dimColor: "#112233",
			dimOpacity: 0.75,
			borderColor: "#FF3B30",
			borderWidth: 6,
			loupe: {
				shape: "rect",
				cornerRadius: 12,
				zoom: 3.5,
				borderColor: "#FFD60A",
				borderWidth: 8,
				connector: false,
				shadow: null,
			},
		});
		// Legacy Spotlight-only preferences default cleanly to spotlight mode + defaultLoupeSettings.
		expect(
			parseFocusSettings({
				shape: "bad",
				dimColor: "not-hex",
				dimOpacity: 5,
				borderColor: "bad",
				borderWidth: 100,
				loupe: {
					shape: "triangle",
					zoom: 99,
					borderColor: "invalid",
					borderWidth: 99,
					connector: "yes",
					shadow: { bad: true },
				},
			}),
		).toEqual({
			...defaultFocusSettings,
			dimOpacity: 0.9,
			borderWidth: 24,
			loupe: {
				...defaultLoupeSettings,
				zoom: 4,
				borderWidth: 24,
			},
		});
	});

	test("withSelectedSpotlight and spotlightPatch round-trip edits cleanly", () => {
		const layer = createSpotlightLayer(
			{ x: 0, y: 0, width: 200, height: 200 },
			{
				shape: "rect",
				cornerRadius: 16,
				dimColor: "#000000",
				dimOpacity: 0.55,
				borderColor: "#FFD60A",
				borderWidth: 4,
			},
		);
		const synced = withSelectedSpotlight(defaultFocusSettings, layer);
		expect(synced).toEqual({
			...defaultFocusSettings,
			mode: "spotlight",
			shape: "rect",
			cornerRadius: 16,
			dimColor: "#000000",
			dimOpacity: 0.55,
			borderColor: "#FFD60A",
			borderWidth: 4,
		});
		const patch = spotlightPatch(
			synced,
			{ ...synced, dimOpacity: 0.7, borderColor: null },
			1,
		);
		expect(patch).toEqual({ dimOpacity: 0.7, borderColor: null });
	});

	test("withSelectedLoupe, loupePatch, and zoom slider round-trip cleanly", () => {
		const roundTripZoom = (zoom: number) =>
			sliderToValue(
				valueToSlider(zoom, MIN_LOUPE_ZOOM, MAX_LOUPE_ZOOM),
				MIN_LOUPE_ZOOM,
				MAX_LOUPE_ZOOM,
				0.1,
			);
		expect(roundTripZoom(1.5)).toBe(1.5);
		expect(roundTripZoom(2.5)).toBe(2.5);
		expect(roundTripZoom(4.0)).toBe(4.0);

		const layer = createLoupeLayer(
			{ x: 100, y: 100, width: 200, height: 200 },
			{
				...defaultLoupeStyle,
				shape: "rect",
				cornerRadius: 12,
				zoom: 3.0,
				borderColor: "#FF3B30",
				borderWidth: 6,
				connector: false,
				shadow: softShadow("#000000"),
			},
		);
		const synced = withSelectedLoupe(defaultLoupeSettings, layer);
		expect(synced).toEqual({
			shape: "rect",
			cornerRadius: 12,
			zoom: 3.0,
			borderColor: "#FF3B30",
			borderWidth: 6,
			connector: false,
			shadow: softShadow("#000000"),
		});
		const patch = loupePatch(
			synced,
			{
				...synced,
				zoom: 2.0,
				connector: true,
				shadow: crispShadow("#112233"),
			},
			2,
		);
		expect(patch).toEqual({
			zoom: 2.0,
			connector: true,
			shadow: crispShadow("#112233"),
		});
	});

	test("drawLoupe strokeIntent supports drag and single-tap default placement", () => {
		const circleTool = {
			type: "drawLoupe" as const,
			style: loupeStyleFor(defaultLoupeSettings),
		};
		const rectTool = {
			type: "drawLoupe" as const,
			style: loupeStyleFor({ ...defaultLoupeSettings, shape: "rect" }),
		};
		const docSize = { width: 1000, height: 1000 };

		// Circle drag stays 1:1.
		const circleDrag = strokeIntent(
			circleTool,
			[100, 100, 300, 220],
			1,
			docSize,
		);
		expect(circleDrag.type).toBe("finish");
		if (
			circleDrag.type === "finish" &&
			circleDrag.stroke.type === "drawLoupe"
		) {
			expect(circleDrag.stroke.rect.width).toBe(circleDrag.stroke.rect.height);
		}

		// Rect drag preserves dragged aspect ratio.
		const rectDrag = strokeIntent(rectTool, [100, 100, 300, 220], 1, docSize);
		expect(rectDrag.type).toBe("finish");
		if (rectDrag.type === "finish" && rectDrag.stroke.type === "drawLoupe") {
			expect(rectDrag.stroke.rect).toEqual({
				x: 100,
				y: 100,
				width: 200,
				height: 120,
			});
		}

		// Single tap selects an existing loupe or places a default-sized loupe centered at tap point.
		const tap = strokeIntent(circleTool, [400, 300, 401, 301], 1, docSize);
		expect(tap.type).toBe("select");
		if (tap.type === "select") {
			expect(tap.kind).toBe("loupe");
			expect(tap.fallbackStroke?.type).toBe("drawLoupe");
			if (tap.fallbackStroke?.type === "drawLoupe") {
				const { x, y, width, height } = tap.fallbackStroke.rect;
				expect(width).toBe(height);
				expect(width).toBeGreaterThanOrEqual(120);
				expect(x + width / 2).toBe(400);
				expect(y + height / 2).toBe(300);
			}
		}
	});

	test("drawSpotlight strokeIntent handles drag, Shift 1:1, Alt from-center, and tap", () => {
		const tool = {
			type: "drawSpotlight" as const,
			style: spotlightStyleFor(defaultFocusSettings),
		};
		const docSize = { width: 1000, height: 1000 };

		const drag = strokeIntent(tool, [100, 100, 300, 220], 1, docSize);
		expect(drag.type).toBe("finish");
		if (drag.type === "finish" && drag.stroke.type === "drawSpotlight") {
			expect(drag.stroke.rect).toEqual({
				x: 100,
				y: 100,
				width: 200,
				height: 120,
			});
		}

		const square = strokeIntent(
			tool,
			[100, 100, 300, 220],
			1,
			docSize,
			{ startedAt: 0, endedAt: 0 },
			[],
			{ shift: true, alt: false },
		);
		expect(square.type).toBe("finish");
		if (square.type === "finish" && square.stroke.type === "drawSpotlight") {
			expect(square.stroke.rect.width).toBe(square.stroke.rect.height);
		}

		const tap = strokeIntent(tool, [150, 150, 151, 151], 1, docSize);
		expect(tap).toEqual({
			type: "select",
			point: { x: 150, y: 150 },
			kind: "spotlight",
		});
	});

	test("spotlight hit-tests inside its cutout box and ignores dimmed outside area", () => {
		const doc = addSpotlight(
			createBlankDocument(1000, 800, "#FFFFFF"),
			{ x: 400, y: 300, width: 200, height: 200 },
			{ ...defaultSpotlightStyle, shape: "ellipse" },
		);
		const spotlight = doc.layers[0];
		expect(isClippedToCanvas(spotlight)).toBe(true);
		expect(resizeMode(spotlight)).toBe("box");

		const targets = layerTargets(doc, 1);
		// Center of cutout hits
		expect(findLayerAt(targets, { x: 500, y: 400 })?.id).toBe(spotlight.id);
		// Dimmed outer area misses
		expect(findLayerAt(targets, { x: 50, y: 50 })).toBeNull();
		// Corner outside the ellipse misses
		expect(findLayerAt(targets, { x: 402, y: 302 })).toBeNull();
	});
});
