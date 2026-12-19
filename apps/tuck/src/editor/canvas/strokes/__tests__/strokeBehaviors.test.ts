/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { createDrawingLayer } from "../../../layers/drawing/drawing";
import {
	createImageLayer,
	createStickerLayer,
} from "../../../layers/image/image";
import {
	createRedactionBox,
	createRedactionStrokes,
} from "../../../layers/redaction/redaction";
import { createShapeLayer } from "../../../layers/shape/shape";
import { createTextLayer } from "../../../layers/text/text";
import type { CanvasTool } from "../../input/canvasTool";
import { shapeFromDrag } from "../../selection/shapeDrag";
import {
	badgeTapPlacement,
	canAddTo,
	cutImageId,
	dimExceptId,
	drags,
	restyles,
	STROKE_BEHAVIORS,
	strokeBehaviorOf,
	strokeIntent,
	strokeReaches,
} from "../strokeBehaviors";

const size = { width: 1000, height: 800 };
const canvas = { width: 400, height: 300 };
const effect = { type: "solid", color: "#000000" } as const;
const style = { color: "#FF3B30", strokeWidth: 8 };

const pen: CanvasTool = {
	type: "draw",
	brush: { type: "pen", color: "#FF3B30", width: 10 },
};
const redactBox: CanvasTool = { type: "redactBox", effect };
const redactBrush: CanvasTool = {
	type: "redactBrush",
	brush: { type: "pen", width: 40 },
	effect,
};
const drawShape: CanvasTool = { type: "drawShape", shape: "rectangle", style };
const arrowShape: CanvasTool = { type: "drawShape", shape: "arrow", style };
const cutBrush: CanvasTool = {
	type: "cutBrush",
	layerId: "photo",
	brush: { type: "pen", width: 20 },
};
const pickSubject: CanvasTool = { type: "pickSubject", layerId: "photo" };
const fillBrush: CanvasTool = { type: "fillBrush", width: 60, filling: [] };
const pickColor: CanvasTool = { type: "pickColor" };
const erase: CanvasTool = {
	type: "erase",
	mode: "eraser",
	width: 30,
	scope: null,
};

const redaction = createRedactionBox(
	{ x: 10, y: 10, width: 100, height: 50 },
	effect,
);
const shape = createShapeLayer(
	"rectangle",
	{ x: 50, y: 50, rotation: 0, width: 80, height: 40 },
	style,
);
const drawing = createDrawingLayer({
	type: "pen",
	color: "#FF3B30",
	width: 10,
	points: [0, 0, 20, 20],
});
const strokes = createRedactionStrokes(
	{ type: "pen", width: 40, points: [0, 0, 20, 20] },
	effect,
);
const photo = {
	...createImageLayer(canvas, "photo.jpg", 400, 300, true),
	id: "photo",
};

describe("STROKE_BEHAVIORS", () => {
	test("registers all 11 stroke kinds", () => {
		assert.deepEqual(Object.keys(STROKE_BEHAVIORS).sort(), [
			"cutBrush",
			"draw",
			"drawLoupe",
			"drawShape",
			"drawSpotlight",
			"erase",
			"fillBrush",
			"pickColor",
			"pickSubject",
			"redactBox",
			"redactBrush",
		]);
	});
});

describe("restyles", () => {
	test("a drawing's, redaction's, or shape's tool changes that kind of layer", () => {
		assert.equal(restyles(redactBox, redaction), true);
		assert.equal(restyles(redactBrush, redaction), true);
		assert.equal(restyles(drawShape, shape), true);
		assert.equal(restyles(redactBox, shape), false);
		assert.equal(restyles(pen, drawing), true);
		assert.equal(restyles(erase, drawing), false);
		assert.equal(restyles(redactBox, undefined), false);
	});
});

describe("drags", () => {
	test("box and shape tools drag an unlocked selected layer of their own kind", () => {
		assert.equal(drags(redactBox, redaction), true);
		assert.equal(drags(drawShape, shape), true);
		assert.equal(drags(redactBox, { ...redaction, locked: true }), false);
		assert.equal(drags(drawShape, { ...shape, locked: true }), false);
		assert.equal(drags(redactBox, shape), false);
		assert.equal(drags(redactBrush, redaction), false);
		assert.equal(drags(pen, drawing), false);
	});
});

describe("canAddTo", () => {
	test("strokes join an unlocked drawing or brushed redaction", () => {
		assert.equal(canAddTo(pen, drawing), true);
		assert.equal(canAddTo(redactBrush, strokes), true);
		assert.equal(canAddTo(pen, { ...drawing, locked: true }), false);
		assert.equal(canAddTo(redactBrush, redaction), false);
		assert.equal(canAddTo(redactBox, redaction), false);
		assert.equal(canAddTo(cutBrush, drawing), false);
		const highlighter: CanvasTool = {
			type: "draw",
			brush: { type: "pen", color: "#FFD60A", width: 40, tip: "marker" },
		};
		const marker: CanvasTool = {
			type: "draw",
			brush: { type: "pen", color: "#FF3B30", width: 40, tip: "ink" },
		};
		const multiplying = { ...drawing, blend: "multiply" as const };
		assert.equal(canAddTo(highlighter, multiplying), true);
		assert.equal(canAddTo(highlighter, drawing), false);
		assert.equal(canAddTo(pen, multiplying), false);
		assert.equal(canAddTo(marker, drawing), true);
		assert.equal(canAddTo(marker, multiplying), false);
	});
});

describe("strokeReaches", () => {
	test("the Eraser reaches unlocked drawings, and nothing else", () => {
		assert.equal(strokeReaches(erase, drawing), true);
		assert.equal(
			strokeReaches(erase, { ...drawing, blend: "multiply" as const }),
			true,
		);
		assert.equal(strokeReaches(erase, { ...drawing, locked: true }), false);
		for (const layer of [
			redaction,
			strokes,
			shape,
			photo,
			createStickerLayer(canvas, "sticker.png", 100, 100, false),
			createTextLayer(canvas, "Total"),
		]) {
			assert.equal(strokeReaches(erase, layer), false, layer.type);
		}
	});

	test("a scoped Eraser reaches only its drawing", () => {
		const other = createDrawingLayer({
			type: "pen",
			color: "#FF3B30",
			width: 10,
			points: [40, 40, 60, 60],
		});
		const scoped: CanvasTool = {
			type: "erase",
			mode: "eraser",
			width: 30,
			scope: drawing.id,
		};
		assert.equal(strokeReaches(scoped, drawing), true);
		assert.equal(strokeReaches(scoped, other), false);
		const onRedaction: CanvasTool = {
			type: "erase",
			mode: "eraser",
			width: 30,
			scope: strokes.id,
		};
		assert.equal(strokeReaches(onRedaction, strokes), false);
	});

	test("other tools reach what they can add to", () => {
		assert.equal(strokeReaches(pen, drawing), true);
		assert.equal(strokeReaches(redactBrush, strokes), true);
		assert.equal(strokeReaches(pen, strokes), false);
	});
});

describe("live preview placement", () => {
	test("appendable tools preview in the selected layer or start a new one", () => {
		for (const [tool, layer] of [
			[pen, drawing],
			[redactBrush, strokes],
		] as const) {
			const behavior = strokeBehaviorOf(tool);
			assert.equal(behavior.previewsInLayer?.(tool, layer, layer.id), true);
			assert.equal(behavior.previewsInLayer?.(tool, layer, null), false);
			assert.equal(behavior.previewsNewLayer?.(layer.id), false);
			assert.equal(behavior.previewsNewLayer?.(null), true);
		}
	});

	test("the Eraser previews in reached drawings and shapes, never as a new layer", () => {
		const behavior = strokeBehaviorOf(erase);
		assert.equal(behavior.previewsInLayer?.(erase, drawing, null), true);
		assert.equal(behavior.previewsInLayer?.(erase, shape, null), true);
		assert.equal(behavior.previewsInLayer?.(erase, photo, null), false);
		assert.equal(behavior.previewsNewLayer?.(null) ?? false, false);
	});

	test("cutBrush previews only inside its target image", () => {
		const behavior = strokeBehaviorOf(cutBrush);
		assert.equal(behavior.previewsInLayer?.(cutBrush, photo, null), true);
		assert.equal(behavior.previewsInLayer?.(cutBrush, drawing, null), false);
		assert.equal(behavior.previewsNewLayer?.(null) ?? false, false);
	});

	test("new-layer tools always preview on top, and pickColor previews nowhere", () => {
		for (const tool of [redactBox, drawShape, pickSubject, fillBrush]) {
			const behavior = strokeBehaviorOf(tool);
			assert.equal(
				behavior.previewsInLayer?.(tool, shape, shape.id) ?? false,
				false,
			);
			assert.equal(behavior.previewsNewLayer?.(shape.id), true);
			assert.equal(behavior.previewsNewLayer?.(null), true);
		}
		const pickBehavior = strokeBehaviorOf(pickColor);
		assert.equal(
			pickBehavior.previewsInLayer?.(pickColor, photo, null) ?? false,
			false,
		);
		assert.equal(pickBehavior.previewsNewLayer?.(null) ?? false, false);
	});
});

describe("cutImageId, dimExceptId, and paintOptions", () => {
	test("a cut names its image, and other tools name none", () => {
		assert.equal(cutImageId(cutBrush), "photo");
		assert.equal(cutImageId(pickSubject), "photo");
		assert.equal(cutImageId(pen), null);
		assert.equal(cutImageId(null), null);
	});

	test("a scoped Eraser dims other layers, and other tools dim none", () => {
		assert.equal(dimExceptId({ ...erase, scope: drawing.id }), drawing.id);
		assert.equal(dimExceptId(erase), null);
		assert.equal(dimExceptId(pen), null);
		assert.equal(dimExceptId(null), null);
	});

	test("only Pen configures hold-to-straighten, smoothing, and tapering", () => {
		assert.deepEqual(strokeBehaviorOf(pen).paintOptions?.(pen), {
			straighten: true,
			straightenAtStart: false,
			smoothing: 0,
			tapered: false,
		});
		assert.equal(
			strokeBehaviorOf(pen).paintOptions?.({ ...pen, tapered: true }).tapered,
			true,
		);
		const marker: CanvasTool = {
			type: "draw",
			brush: { type: "pen", color: "#FFD60A", width: 40, tip: "marker" },
			smoothing: 12,
		};
		assert.deepEqual(strokeBehaviorOf(marker).paintOptions?.(marker), {
			straighten: true,
			straightenAtStart: true,
			smoothing: 12,
			tapered: false,
		});
		assert.equal(strokeBehaviorOf(erase).paintOptions, undefined);
		assert.equal(strokeBehaviorOf(redactBrush).paintOptions, undefined);
	});
});

describe("strokeIntent", () => {
	test("a drawn line is finished with a width for each point that has a share", () => {
		const points = [0, 0, 60, 0, 120, 0];
		const times = { startedAt: 1, endedAt: 2 };
		const widthsOf = (shares?: number[]) => {
			const intent = strokeIntent(pen, points, 1, size, times, shares);
			assert.ok(intent.type === "finish" && intent.stroke.type === "draw");
			assert.equal("widths" in intent.stroke, shares !== undefined);
			return intent.stroke.widths;
		};
		assert.deepEqual(widthsOf([1, 1, 1]), [55, 100, 55]);
		assert.equal(widthsOf(), undefined);
	});

	test("picks the color under the stroke's end", () => {
		assert.deepEqual(strokeIntent(pickColor, [10, 10, 30, 40], 1, size), {
			type: "finish",
			stroke: { type: "pickColor", point: { x: 30, y: 40 } },
		});
		// Eyedropper does not tap away when pressing off the document.
		assert.deepEqual(strokeIntent(pickColor, [-20, -20], 1, size), {
			type: "finish",
			stroke: { type: "pickColor", point: { x: -20, y: -20 } },
		});
	});

	test("picks the object under a tap, or inside a dragged box", () => {
		assert.deepEqual(strokeIntent(pickSubject, [100, 200, 103, 202], 1, size), {
			type: "finish",
			stroke: { ...pickSubject, point: { x: 100, y: 200 } },
		});
		assert.deepEqual(
			strokeIntent(pickSubject, [300, 400, 250, 300, 100, 200], 1, size),
			{
				type: "finish",
				stroke: {
					...pickSubject,
					rect: { x: 100, y: 200, width: 200, height: 200 },
				},
			},
		);
		// Measured on screen: zoomed out, the same box is too small.
		assert.deepEqual(
			strokeIntent(pickSubject, [100, 200, 140, 240], 0.5, size),
			{
				type: "none",
			},
		);
		const tapAway = strokeIntent(pickSubject, [-50, -50, -48, -49], 1, size);
		assert.equal(tapAway.type, "tapAway");
	});

	test("selects nothing with a tap that slipped", () => {
		assert.deepEqual(strokeIntent(pickSubject, [100, 200, 110, 203], 1, size), {
			type: "none",
		});
		// Long but thin is a slip too.
		assert.deepEqual(strokeIntent(pickSubject, [100, 200, 400, 210], 1, size), {
			type: "none",
		});
		const cutEraser: CanvasTool = {
			type: "cutBrush",
			layerId: "photo",
			brush: { type: "eraser", width: 30 },
		};
		assert.deepEqual(strokeIntent(cutEraser, [100, 200], 1, size), {
			type: "finish",
			stroke: { ...cutEraser, points: [100, 200] },
		});
	});

	test("finishes Fill's tap with the dot it painted", () => {
		assert.deepEqual(strokeIntent(fillBrush, [100, 200], 1, size), {
			type: "finish",
			stroke: { ...fillBrush, points: [100, 200] },
		});
	});

	test("finishes a Stroke eraser's tap with its one point and a touch's reach", () => {
		const strokeErase: CanvasTool = {
			type: "erase",
			mode: "stroke",
			width: 30,
			scope: null,
		};
		assert.deepEqual(strokeIntent(strokeErase, [100, 200], 2, size), {
			type: "finish",
			stroke: { ...strokeErase, points: [100, 200], reach: 7 },
		});
	});

	test("takes a tap off the document as a tap away, with any tool", () => {
		for (const tool of [pen, redactBox, drawShape]) {
			assert.deepEqual(strokeIntent(tool, [-20, 50, -18, 51], 1, size), {
				type: "tapAway",
				point: { x: -20, y: 50 },
			});
		}
	});

	test("paints a brush's strokes, even from off the document", () => {
		assert.deepEqual(
			strokeIntent(pen, [10, 10, 100, 100], 2, size, {
				startedAt: 1000,
				endedAt: 1400,
			}),
			{
				type: "finish",
				stroke: {
					...pen,
					points: [10, 10, 100, 100],
					startedAt: 1000,
					endedAt: 1400,
					scale: 2,
				},
			},
		);
		assert.deepEqual(strokeIntent(redactBrush, [-20, 50, 100, 50], 1, size), {
			type: "finish",
			stroke: { ...redactBrush, points: [-20, 50, 100, 50] },
		});
	});

	test("makes a box between the drag's ends, either way round", () => {
		assert.deepEqual(strokeIntent(redactBox, [300, 200, 100, 150], 1, size), {
			type: "finish",
			stroke: {
				...redactBox,
				rect: { x: 100, y: 150, width: 200, height: 50 },
			},
		});
	});

	test("makes a shape from the drag", () => {
		const start = { x: 100, y: 100 };
		const end = { x: 300, y: 250 };
		assert.deepEqual(strokeIntent(drawShape, [100, 100, 300, 250], 1, size), {
			type: "finish",
			stroke: {
				...drawShape,
				placement: shapeFromDrag("rectangle", start, end),
			},
		});
	});

	test("drops a box too thin to show, but keeps a line and Shift-constrained square", () => {
		const flat = [100, 100, 300, 103];
		assert.deepEqual(strokeIntent(redactBox, flat, 1, size), { type: "none" });
		assert.deepEqual(strokeIntent(drawShape, flat, 1, size), { type: "none" });
		assert.equal(strokeIntent(arrowShape, flat, 1, size).type, "finish");
		const squared = strokeIntent(
			drawShape,
			flat,
			1,
			size,
			{ startedAt: 0, endedAt: 0 },
			[],
			{ shift: true },
		);
		assert.equal(squared.type, "finish");
		if (squared.type === "finish" && squared.stroke.type === "drawShape") {
			assert.equal(squared.stroke.placement.width, 200);
			assert.equal(squared.stroke.placement.height, 200);
		}
	});

	test("takes a short drag as a tap that selects a box to restyle", () => {
		assert.deepEqual(strokeIntent(redactBox, [100, 100, 103, 102], 1, size), {
			type: "select",
			point: { x: 100, y: 100 },
			kind: "redaction",
		});
		assert.deepEqual(strokeIntent(arrowShape, [100, 100, 103, 102], 1, size), {
			type: "select",
			point: { x: 100, y: 100 },
			kind: "shape",
		});
	});

	test("measures the tap slop on screen, so zoomed out a drag is a tap", () => {
		const drag = [100, 100, 140, 130];
		assert.equal(strokeIntent(redactBox, drag, 1, size).type, "finish");
		assert.equal(strokeIntent(redactBox, drag, 0.1, size).type, "select");
	});

	test("step badge resolves short taps inside canvas to select-with-fallbackStroke while preserving tapAway and drag-to-size", () => {
		const badgeTool: CanvasTool = {
			type: "drawShape",
			shape: "badge",
			style: {
				color: "#FF3B30",
				strokeWidth: 8,
				fillMode: "filled",
				badgeText: "2",
			},
		};
		// Short tap inside canvas provides fallbackStroke for tap-to-place when no shape is hit.
		const tap = strokeIntent(badgeTool, [250, 200], 1, size);
		assert.equal(tap.type, "select");
		if (tap.type === "select") {
			assert.equal(tap.kind, "shape");
			assert.deepEqual(tap.point, { x: 250, y: 200 });
			assert.ok(tap.fallbackStroke && tap.fallbackStroke.type === "drawShape");
			assert.equal(tap.fallbackStroke.shape, "badge");
			assert.deepEqual(
				tap.fallbackStroke.placement,
				badgeTapPlacement({ x: 250, y: 200 }, size, "2"),
			);
			assert.equal(
				tap.fallbackStroke.placement.width,
				tap.fallbackStroke.placement.height,
			);
		}
		// Longer badge labels widen the default tap placement into a pill.
		const widePlacement = badgeTapPlacement({ x: 250, y: 200 }, size, "100");
		assert.ok(widePlacement.width > widePlacement.height);

		// Tapping outside the document still triggers tapAway dismissal.
		assert.deepEqual(strokeIntent(badgeTool, [-40, 200], 1, size), {
			type: "tapAway",
			point: { x: -40, y: 200 },
		});

		// Dragging still sizes a badge larger explicitly.
		const dragged = strokeIntent(badgeTool, [100, 100, 260, 220], 1, size);
		assert.equal(dragged.type, "finish");
		if (dragged.type === "finish" && dragged.stroke.type === "drawShape") {
			assert.equal(dragged.stroke.placement.width, 160);
			assert.equal(dragged.stroke.placement.height, 120);
		}
	});
});
