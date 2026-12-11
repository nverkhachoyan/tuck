/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createDrawingLayer } from "../../../layers/drawing/drawing.ts";
import {
	createImageLayer,
	createStickerLayer,
} from "../../../layers/image/image.ts";
import {
	createRedactionBox,
	createRedactionStrokes,
} from "../../../layers/redaction/redaction.ts";
import { createShapeLayer } from "../../../layers/shape/shape.ts";
import { createTextLayer } from "../../../layers/text/text.ts";
import {
	type CanvasTool,
	canAddTo,
	cutImageId,
	restyles,
	strokeReaches,
} from "../canvasTool.ts";

const pen: CanvasTool = {
	type: "draw",
	brush: { type: "pen", color: "#FF3B30", width: 10 },
};
const effect = { type: "solid", color: "#000000" } as const;
const style = { color: "#FF3B30", strokeWidth: 8 };
const redactBox: CanvasTool = { type: "redactBox", effect };
const redactBrush: CanvasTool = {
	type: "redactBrush",
	brush: { type: "pen", width: 40 },
	effect,
};
const drawShape: CanvasTool = { type: "drawShape", shape: "rectangle", style };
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
const cutBrush: CanvasTool = {
	type: "cutBrush",
	layerId: "photo",
	brush: { type: "pen", width: 20 },
};
const pickSubject: CanvasTool = { type: "pickSubject", layerId: "photo" };

describe("restyles", () => {
	test("a drawing's, redaction's, or shape's tool changes that kind of layer", () => {
		assert.equal(restyles(redactBox, redaction), true);
		assert.equal(restyles(redactBrush, redaction), true);
		assert.equal(restyles(drawShape, shape), true);
		assert.equal(restyles(redactBox, shape), false);
		assert.equal(restyles(pen, drawing), true);
		assert.equal(
			restyles(
				{ type: "erase", mode: "eraser", width: 30, scope: null },
				drawing,
			),
			false,
		);
		assert.equal(restyles(redactBox, undefined), false);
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
	const erase: CanvasTool = {
		type: "erase",
		mode: "eraser",
		width: 30,
		scope: null,
	};
	const canvas = { width: 400, height: 300 };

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
			createImageLayer(canvas, "photo.jpg", 400, 300, true),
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

describe("cutImageId", () => {
	test("a cut names its image, and other tools name none", () => {
		assert.equal(cutImageId(cutBrush), "photo");
		assert.equal(cutImageId(pickSubject), "photo");
		assert.equal(cutImageId(pen), null);
		assert.equal(cutImageId(null), null);
	});
});
