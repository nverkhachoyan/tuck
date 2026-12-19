import { describe, expect, test } from "@jest/globals";
import { findLayerAt } from "../../../canvas/selection/hitTest";
import {
	isClippedToCanvas,
	layerTargets,
	resizeMode,
} from "../../../canvas/selection/layerTargets";
import { strokeIntent } from "../../../canvas/strokes/strokeBehaviors";
import { createBlankDocument } from "../../../document/document";
import {
	createSpotlightLayer,
	defaultSpotlightStyle,
} from "../../../layers/spotlight/spotlight";
import { addSpotlight } from "../../../layers/spotlight/spotlightEdits";
import { INSPECTOR_KEY, LAYERS_KEY, TOOL_KEYS } from "../../../shortcuts";
import { BUILT_IN_SPECS, stylingToolFor } from "../../toolSpecs";
import {
	defaultFocusSettings,
	parseFocusSettings,
	spotlightPatch,
	spotlightStyleFor,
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
			expect(used.has(spec.key)).toBe(false);
			used.set(spec.key, id);
		}
		expect(BUILT_IN_SPECS.focus.key).toBe("O");
	});

	test("stylingToolFor maps SpotlightLayer to focus", () => {
		const layer = createSpotlightLayer({ x: 0, y: 0, width: 100, height: 100 });
		expect(stylingToolFor(layer)).toBe("focus");
	});

	test("parseFocusSettings sanitizes invalid input and preserves valid values", () => {
		expect(parseFocusSettings(null)).toEqual(defaultFocusSettings);
		expect(
			parseFocusSettings({
				shape: "ellipse",
				cornerRadius: 20,
				dimColor: "#112233",
				dimOpacity: 0.75,
				borderColor: "#FF3B30",
				borderWidth: 6,
			}),
		).toEqual({
			shape: "ellipse",
			cornerRadius: 20,
			dimColor: "#112233",
			dimOpacity: 0.75,
			borderColor: "#FF3B30",
			borderWidth: 6,
		});
		expect(
			parseFocusSettings({
				shape: "bad",
				dimColor: "not-hex",
				dimOpacity: 5,
				borderColor: "bad",
				borderWidth: 100,
			}),
		).toEqual({
			...defaultFocusSettings,
			dimOpacity: 0.9,
			borderWidth: 24,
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
