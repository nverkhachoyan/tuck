/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import type { DialDrag } from "../../../controls/dialDrag";
import type { Point } from "../../../document/geometry";
import { createDrawingLayer } from "../../../layers/drawing/drawing";
import { createRedactionBox } from "../../../layers/redaction/redaction";
import { createShapeLayer } from "../../../layers/shape/shape";
import { at, target } from "../../selection/__tests__/testTargets";
import {
	FINE_HANDLE_METRICS,
	type HandleHitMetrics,
	TOUCH_HANDLE_METRICS,
} from "../../selection/handleGeometry";
import type { LayerTarget } from "../../selection/hitTest";
import type { DocumentViewport } from "../../viewport/viewport";
import { type CanvasInput, inputRules, spacePanRules } from "../canvasInput";
import {
	type ActiveSelection,
	canDrawMarquee,
	canOneFingerPan,
	type DragModifiers,
	type DragPolicy,
	dragOwnerAt,
	dragPolicyFor,
} from "../dragRouter";

const UNIT_VIEWPORT: DocumentViewport = { scale: 1, offsetX: 0, offsetY: 0 };
const NO_MODIFIERS: DragModifiers = { alt: false, shift: false };

const effect = { type: "solid", color: "#000000" } as const;
const style = { color: "#FF3B30", strokeWidth: 8 };
const shapeLayer = createShapeLayer(
	"rectangle",
	{ x: 100, y: 100, rotation: 0, width: 100, height: 100 },
	style,
);
const redactionLayer = createRedactionBox(
	{ x: 50, y: 50, width: 100, height: 100 },
	effect,
);
const drawingLayer = createDrawingLayer({
	type: "pen",
	color: "#FF3B30",
	width: 10,
	points: [0, 0, 20, 20],
});

const SELECT: CanvasInput = { type: "select" };
const BOX: CanvasInput = { type: "select", box: true };
const MARQUEE: CanvasInput = { type: "select", marquee: true };
const PEN: CanvasInput = {
	type: "tool",
	tool: { type: "draw", brush: { type: "pen", color: "#FF3B30", width: 10 } },
};
const DRAW_SHAPE: CanvasInput = {
	type: "tool",
	tool: { type: "drawShape", shape: "rectangle", style },
};
const REDACT_BOX: CanvasInput = {
	type: "tool",
	tool: { type: "redactBox", effect },
};
const REGIONS: CanvasInput = {
	type: "regions",
	imageId: "photo",
	regions: [],
	onTap: () => {},
};
const DIAL: CanvasInput = {
	type: "dial",
	drag: {} as DialDrag,
	imageId: null,
};
const EDIT_TEXT: CanvasInput = {
	type: "editText",
	layer: drawingLayer,
	textTransform: drawingLayer.transform,
	text: "",
	indexAt: () => null,
	onSelect: () => {},
	onTap: () => {},
	onDone: () => {},
};

// Primary selected layer: 100x100 centered at (100, 100) => edges at [50..150].
// Unselected layer: 100x100 centered at (300, 100) => edges at [250..350].
const SELECTED_TARGET = target("selected", 100, 100, { halfSize: 50 });
const OTHER_TARGET = target("other", 300, 100, { halfSize: 50 });
const DEFAULT_TARGETS: readonly LayerTarget[] = [SELECTED_TARGET, OTHER_TARGET];

const SELECTED_BOX: ActiveSelection = {
	id: "selected",
	groupIds: [],
	transform: at(100, 100),
	box: { halfWidth: 50, halfHeight: 50 },
	resizeMode: "box",
};

const ON_CORNER_HANDLE: Point = { x: 150, y: 150 };
const ON_ROTATE_KNOB_MOUSE: Point = { x: 100, y: 50 - 22 };
const ON_ROTATE_KNOB_TOUCH: Point = { x: 100, y: 50 - 30 };
const INSIDE_SELECTED: Point = { x: 100, y: 100 };
const ON_OTHER_LAYER: Point = { x: 300, y: 100 };
const ON_EMPTY_CANVAS: Point = { x: 500, y: 500 };

function policyFrom(
	input: CanvasInput,
	{
		zoomed = false,
		panning = false,
		isWeb = true,
		sizesBrush = false,
		selected = shapeLayer,
		hasSelection = selected !== undefined,
	}: {
		zoomed?: boolean;
		panning?: boolean;
		isWeb?: boolean;
		sizesBrush?: boolean;
		selected?: typeof shapeLayer | typeof redactionLayer | undefined;
		hasSelection?: boolean;
	} = {},
): DragPolicy {
	const base = inputRules(input, zoomed, selected, hasSelection);
	const rules = panning ? spacePanRules(base) : base;
	return dragPolicyFor(input, rules, { panning, isWeb, sizesBrush });
}

function route(
	policy: DragPolicy,
	point: Point,
	{
		viewport = UNIT_VIEWPORT,
		selection = SELECTED_BOX,
		targets = DEFAULT_TARGETS,
		modifiers = NO_MODIFIERS,
		metrics = FINE_HANDLE_METRICS,
	}: {
		viewport?: DocumentViewport;
		selection?: ActiveSelection | null;
		targets?: readonly LayerTarget[];
		modifiers?: DragModifiers;
		metrics?: HandleHitMetrics;
	} = {},
) {
	return dragOwnerAt(
		policy,
		point,
		viewport,
		selection,
		targets,
		modifiers,
		metrics,
	);
}

describe("dragPolicyFor, canOneFingerPan, and canDrawMarquee", () => {
	test("Space-pan overrides every input mode into pan", () => {
		for (const input of [
			SELECT,
			BOX,
			MARQUEE,
			PEN,
			DRAW_SHAPE,
			REDACT_BOX,
			EDIT_TEXT,
			DIAL,
			REGIONS,
		]) {
			const policy = policyFrom(input, { panning: true });
			assert.deepEqual(policy, { mode: "pan" });
			assert.equal(canOneFingerPan(policy), true);
			assert.equal(canDrawMarquee(policy), false);
		}
	});

	test("regions pans with one finger; editText and dial yield to their own gestures", () => {
		const regions = policyFrom(REGIONS);
		assert.deepEqual(regions, { mode: "pan" });
		assert.equal(canOneFingerPan(regions), true);
		assert.equal(canDrawMarquee(regions), false);

		for (const input of [EDIT_TEXT, DIAL]) {
			const policy = policyFrom(input, { zoomed: true });
			assert.deepEqual(policy, { mode: "none" });
			assert.equal(canOneFingerPan(policy), false);
			assert.equal(canDrawMarquee(policy), false);
		}
	});

	test("select variants compute pan and marquee capabilities accurately on web vs native", () => {
		const webSelect = policyFrom(SELECT, { zoomed: false, isWeb: true });
		assert.equal(canOneFingerPan(webSelect), false);
		assert.equal(canDrawMarquee(webSelect), true);

		const webZoomedSelect = policyFrom(SELECT, { zoomed: true, isWeb: true });
		assert.equal(canOneFingerPan(webZoomedSelect), true);
		assert.equal(canDrawMarquee(webZoomedSelect), true);

		const nativeSelect = policyFrom(SELECT, { zoomed: true, isWeb: false });
		assert.equal(canOneFingerPan(nativeSelect), true);
		assert.equal(canDrawMarquee(nativeSelect), false);

		for (const input of [BOX, MARQUEE]) {
			for (const isWeb of [true, false]) {
				const policy = policyFrom(input, { zoomed: true, isWeb });
				assert.equal(canOneFingerPan(policy), false);
				assert.equal(canDrawMarquee(policy), true);
			}
		}
	});

	test("tool policies set dragsSelection only for matching unlocked drag-out tools", () => {
		assert.deepEqual(policyFrom(PEN), {
			mode: "stroke",
			dragsSelection: false,
			altSizesBrush: false,
		});
		assert.deepEqual(policyFrom(DRAW_SHAPE, { selected: shapeLayer }), {
			mode: "stroke",
			dragsSelection: true,
			altSizesBrush: false,
		});
		assert.deepEqual(policyFrom(REDACT_BOX, { selected: redactionLayer }), {
			mode: "stroke",
			dragsSelection: true,
			altSizesBrush: false,
		});
		assert.deepEqual(policyFrom(REDACT_BOX, { selected: shapeLayer }), {
			mode: "stroke",
			dragsSelection: false,
			altSizesBrush: false,
		});
	});
});

describe("dragOwnerAt: global pan and non-drag modes", () => {
	test("Space-pan owns drags everywhere, even on handles or with modifiers held", () => {
		const policy = policyFrom(SELECT, { panning: true });
		for (const point of [
			ON_CORNER_HANDLE,
			INSIDE_SELECTED,
			ON_OTHER_LAYER,
			ON_EMPTY_CANVAS,
		]) {
			assert.equal(
				route(policy, point, { modifiers: { alt: true, shift: true } }),
				"pan",
			);
		}
	});

	test("regions owns drags as pan everywhere; editText and dial return none", () => {
		assert.equal(route(policyFrom(REGIONS), INSIDE_SELECTED), "pan");
		assert.equal(route(policyFrom(REGIONS), ON_EMPTY_CANVAS), "pan");
		assert.equal(route(policyFrom(EDIT_TEXT), INSIDE_SELECTED), "none");
		assert.equal(route(policyFrom(DIAL), INSIDE_SELECTED), "none");
	});
});

describe("dragOwnerAt: tool stroke modes", () => {
	test("tools without dragsSelection always own drags as stroke", () => {
		const policy = policyFrom(PEN);
		for (const point of [
			ON_CORNER_HANDLE,
			INSIDE_SELECTED,
			ON_OTHER_LAYER,
			ON_EMPTY_CANVAS,
		]) {
			assert.equal(route(policy, point), "stroke");
		}
	});

	test("dragsSelection tools transform handles and topmost selected hits, else draw a stroke", () => {
		for (const policy of [
			policyFrom(DRAW_SHAPE, { selected: shapeLayer }),
			policyFrom(REDACT_BOX, { selected: redactionLayer }),
		]) {
			// Handles and topmost body of the selected layer transform it.
			assert.equal(route(policy, ON_CORNER_HANDLE), "transform");
			assert.equal(route(policy, ON_ROTATE_KNOB_MOUSE), "transform");
			assert.equal(route(policy, INSIDE_SELECTED), "transform");

			// Unselected layer, empty canvas, or no selection start a new stroke.
			assert.equal(route(policy, ON_OTHER_LAYER), "stroke");
			assert.equal(route(policy, ON_EMPTY_CANVAS), "stroke");
			assert.equal(
				route(policy, INSIDE_SELECTED, { selection: null }),
				"stroke",
			);
		}
	});

	test("dragsSelection yields to a new stroke when another layer covers the selected layer, except on handles", () => {
		const coverTarget = target("cover", 125, 125, { halfSize: 40 });
		const targets = [SELECTED_TARGET, coverTarget];
		const policy = policyFrom(DRAW_SHAPE, { selected: shapeLayer });

		// Covered interior hits "cover" on top -> starts a new stroke.
		assert.equal(route(policy, { x: 110, y: 110 }, { targets }), "stroke");
		// Uncovered part of selected layer still transforms it.
		assert.equal(route(policy, { x: 70, y: 70 }, { targets }), "transform");
		// Handle at (150, 150) is inside coverTarget [85..165], yet handle still wins.
		assert.equal(route(policy, ON_CORNER_HANDLE, { targets }), "transform");
	});

	test("dragsSelection starts a new stroke inside a hollow stroke shape's empty interior", () => {
		// Stroke only runs along the top edge (y = -45 in local coords), leaving center empty.
		const hollowTarget = target("selected", 100, 100, {
			halfSize: 50,
			strokes: [{ type: "pen", width: 8, points: [-45, -45, 45, -45] }],
		});
		const policy = policyFrom(DRAW_SHAPE, { selected: shapeLayer });

		assert.equal(
			route(policy, { x: 100, y: 55 }, { targets: [hollowTarget] }),
			"transform",
		);
		assert.equal(
			route(policy, INSIDE_SELECTED, { targets: [hollowTarget] }),
			"stroke",
		);
	});

	test("dragsSelection supports group selections by matching groupIds", () => {
		const groupSelection: ActiveSelection = {
			id: "__selection_group__",
			groupIds: ["selected", "other"],
			transform: at(200, 100),
			box: { halfWidth: 150, halfHeight: 50 },
			resizeMode: "none",
		};
		const policy = policyFrom(DRAW_SHAPE, { selected: shapeLayer });

		assert.equal(
			route(policy, INSIDE_SELECTED, { selection: groupSelection }),
			"transform",
		);
		assert.equal(
			route(policy, ON_OTHER_LAYER, { selection: groupSelection }),
			"transform",
		);
		// Gap between the two group members has no topmost layer -> starts a stroke.
		assert.equal(
			route(policy, { x: 200, y: 100 }, { selection: groupSelection }),
			"stroke",
		);
	});
});

describe("dragOwnerAt: explicit marquee mode", () => {
	test("handles and inside selection transform (including with Alt to duplicate); everywhere else draws marquee", () => {
		const policy = policyFrom(MARQUEE, { zoomed: true });

		assert.equal(route(policy, ON_CORNER_HANDLE), "transform");
		assert.equal(
			route(policy, ON_CORNER_HANDLE, {
				modifiers: { alt: true, shift: false },
			}),
			"transform",
		);
		assert.equal(route(policy, INSIDE_SELECTED), "transform");
		assert.equal(
			route(policy, INSIDE_SELECTED, {
				modifiers: { alt: true, shift: false },
			}),
			"transform",
		);
		// Outside the selection (even over another layer) draws a marquee, never pans or picks up.
		assert.equal(route(policy, ON_OTHER_LAYER), "marquee");
		assert.equal(route(policy, ON_EMPTY_CANVAS), "marquee");
		assert.equal(
			route(policy, INSIDE_SELECTED, { selection: null }),
			"marquee",
		);
	});
});

describe("dragOwnerAt: resting box select mode", () => {
	test("moves or Alt-duplicates layers and handles, draws marquee on empty canvas", () => {
		const policy = policyFrom(BOX, { zoomed: true });

		assert.equal(route(policy, ON_CORNER_HANDLE), "transform");
		assert.equal(
			route(policy, ON_CORNER_HANDLE, {
				modifiers: { alt: true, shift: false },
			}),
			"transform",
		);
		assert.equal(route(policy, INSIDE_SELECTED), "transform");
		assert.equal(route(policy, ON_OTHER_LAYER), "transform");
		assert.equal(route(policy, ON_EMPTY_CANVAS), "marquee");

		// Alt+drag over layers transforms (to duplicate), while empty canvas draws marquee.
		const alt = { alt: true, shift: false };
		assert.equal(
			route(policy, INSIDE_SELECTED, { modifiers: alt }),
			"transform",
		);
		assert.equal(
			route(policy, ON_OTHER_LAYER, { modifiers: alt }),
			"transform",
		);
		assert.equal(route(policy, ON_EMPTY_CANVAS, { modifiers: alt }), "marquee");
	});
});

describe("dragOwnerAt: default select mode", () => {
	test("unzoomed transforms everywhere without modifiers; zoomed pans off selection", () => {
		const unzoomed = policyFrom(SELECT, { zoomed: false });
		assert.equal(route(unzoomed, ON_CORNER_HANDLE), "transform");
		assert.equal(route(unzoomed, INSIDE_SELECTED), "transform");
		assert.equal(route(unzoomed, ON_OTHER_LAYER), "transform");
		assert.equal(route(unzoomed, ON_EMPTY_CANVAS), "transform");

		const zoomed = policyFrom(SELECT, { zoomed: true });
		assert.equal(route(zoomed, ON_CORNER_HANDLE), "transform");
		assert.equal(route(zoomed, INSIDE_SELECTED), "transform");
		assert.equal(route(zoomed, ON_OTHER_LAYER), "pan");
		assert.equal(route(zoomed, ON_EMPTY_CANVAS), "pan");
		assert.equal(route(zoomed, INSIDE_SELECTED, { selection: null }), "pan");
	});

	test("web Alt+drag transforms layers (to duplicate) and draws marquee on empty canvas, even when zoomed", () => {
		const alt = { alt: true, shift: false };
		for (const zoomed of [false, true]) {
			const policy = policyFrom(SELECT, { zoomed, isWeb: true });
			assert.equal(
				route(policy, ON_CORNER_HANDLE, { modifiers: alt }),
				"transform",
			);
			assert.equal(
				route(policy, INSIDE_SELECTED, { modifiers: alt }),
				"transform",
			);
			assert.equal(
				route(policy, ON_OTHER_LAYER, { modifiers: alt }),
				"transform",
			);
			assert.equal(
				route(policy, ON_EMPTY_CANVAS, { modifiers: alt }),
				"marquee",
			);
		}
	});

	test("web Shift+drag draws marquee only on empty canvas off selection, overriding zoomed pan", () => {
		const shift = { alt: false, shift: true };

		const unzoomed = policyFrom(SELECT, { zoomed: false, isWeb: true });
		assert.equal(
			route(unzoomed, ON_CORNER_HANDLE, { modifiers: shift }),
			"transform",
		);
		assert.equal(
			route(unzoomed, INSIDE_SELECTED, { modifiers: shift }),
			"transform",
		);
		assert.equal(
			route(unzoomed, ON_OTHER_LAYER, { modifiers: shift }),
			"transform",
		);
		assert.equal(
			route(unzoomed, ON_EMPTY_CANVAS, { modifiers: shift }),
			"marquee",
		);

		const zoomed = policyFrom(SELECT, { zoomed: true, isWeb: true });
		assert.equal(
			route(zoomed, ON_CORNER_HANDLE, { modifiers: shift }),
			"transform",
		);
		assert.equal(
			route(zoomed, INSIDE_SELECTED, { modifiers: shift }),
			"transform",
		);
		// Over an unselected layer while zoomed: Shift does not marquee, so view pans.
		assert.equal(route(zoomed, ON_OTHER_LAYER, { modifiers: shift }), "pan");
		assert.equal(
			route(zoomed, ON_EMPTY_CANVAS, { modifiers: shift }),
			"marquee",
		);
	});
});

describe("dragOwnerAt: touch vs mouse and viewport transforms", () => {
	test("native/touch default select never starts modifier marquee", () => {
		const nativeZoomed = policyFrom(SELECT, { zoomed: true, isWeb: false });
		const nativeUnzoomed = policyFrom(SELECT, { zoomed: false, isWeb: false });

		assert.equal(
			route(nativeZoomed, ON_EMPTY_CANVAS, {
				modifiers: { alt: true, shift: true },
				metrics: TOUCH_HANDLE_METRICS,
			}),
			"pan",
		);
		assert.equal(
			route(nativeUnzoomed, ON_EMPTY_CANVAS, {
				modifiers: { alt: true, shift: true },
				metrics: TOUCH_HANDLE_METRICS,
			}),
			"transform",
		);
	});

	test("touch 22pt handle radius catches nearby drags that miss mouse 8px radius", () => {
		// 15px outside the bottom-right corner (150, 150) along x => (165, 150).
		// Outside 14px padded box edge (164) and outside mouse 8px handle radius,
		// but within touch 22pt handle radius!
		const nearCorner: Point = { x: 165, y: 150 };

		for (const [policy, nonHandleOwner] of [
			[policyFrom(MARQUEE), "marquee"],
			[policyFrom(SELECT, { zoomed: true }), "pan"],
			[policyFrom(DRAW_SHAPE, { selected: shapeLayer }), "stroke"],
		] as const) {
			assert.equal(
				route(policy, nearCorner, { metrics: TOUCH_HANDLE_METRICS }),
				"transform",
			);
			assert.equal(
				route(policy, nearCorner, { metrics: FINE_HANDLE_METRICS }),
				nonHandleOwner,
			);
		}
	});

	test("rotate knob uses touch 30pt vs mouse 22px offset", () => {
		const policy = policyFrom(MARQUEE);
		// 38px above the top edge (y = 12): within touch knob (center y = 20, r = 22),
		// outside mouse knob (center y = 28, r = 8).
		const touchOnlyKnob: Point = { x: 100, y: 50 - 30 - 8 };
		assert.equal(
			route(policy, touchOnlyKnob, { metrics: TOUCH_HANDLE_METRICS }),
			"transform",
		);
		assert.equal(
			route(policy, touchOnlyKnob, { metrics: FINE_HANDLE_METRICS }),
			"marquee",
		);
		assert.equal(
			route(policy, ON_ROTATE_KNOB_TOUCH, { metrics: TOUCH_HANDLE_METRICS }),
			"transform",
		);
		assert.equal(
			route(policy, ON_ROTATE_KNOB_MOUSE, { metrics: FINE_HANDLE_METRICS }),
			"transform",
		);
	});

	test("small boxes hide handles under touch metrics while keeping them draggable on mouse", () => {
		// 24x24 box: >= 2*8 (16px mouse target), but < 2*22 (44pt touch target).
		const tinySelection: ActiveSelection = {
			id: "tiny",
			groupIds: [],
			transform: at(100, 100),
			box: { halfWidth: 12, halfHeight: 12 },
			resizeMode: "box",
		};
		// Mouse rotate knob at y = 100 - 12 - 22 = 66 (outside 14px padded box top 74).
		const tinyMouseKnob: Point = { x: 100, y: 66 };
		const policy = policyFrom(MARQUEE);

		assert.equal(
			route(policy, tinyMouseKnob, {
				selection: tinySelection,
				metrics: FINE_HANDLE_METRICS,
			}),
			"transform",
		);
		assert.equal(
			route(policy, tinyMouseKnob, {
				selection: tinySelection,
				metrics: TOUCH_HANDLE_METRICS,
			}),
			"marquee",
		);
	});

	test("maps screen points through a zoomed and offset viewport", () => {
		// Document point (150, 150) maps to screen (40 + 150*2, 20 + 150*2) = (340, 320).
		const viewport: DocumentViewport = { scale: 2, offsetX: 40, offsetY: 20 };
		const policy = policyFrom(SELECT, { zoomed: true });

		assert.equal(route(policy, { x: 340, y: 320 }, { viewport }), "transform");
		// Screen (100, 100) maps to document (30, 40) -> outside selection -> pan.
		assert.equal(route(policy, { x: 100, y: 100 }, { viewport }), "pan");
	});
});

describe("sizing the brush", () => {
	const alt: DragModifiers = { alt: true, shift: false };

	test("Alt+drag sizes a sizable brush instead of drawing", () => {
		const policy = policyFrom(PEN, { sizesBrush: true });
		const modifiers = alt;
		assert.equal(route(policy, ON_EMPTY_CANVAS, { modifiers }), "brushSize");
		assert.equal(route(policy, INSIDE_SELECTED, { modifiers }), "brushSize");
		assert.equal(route(policy, ON_EMPTY_CANVAS), "stroke");
	});

	test("leaves other tools, native, and Space to pan alone", () => {
		const owner = (options: Parameters<typeof policyFrom>[1]) =>
			route(policyFrom(PEN, options), ON_EMPTY_CANVAS, { modifiers: alt });
		assert.equal(owner({}), "stroke");
		assert.equal(owner({ sizesBrush: true, isWeb: false }), "stroke");
		assert.equal(owner({ sizesBrush: true, panning: true }), "pan");
	});
});
