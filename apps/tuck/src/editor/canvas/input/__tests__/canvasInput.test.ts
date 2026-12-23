/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import type { DialDrag } from "../../../controls/dialDrag";
import { createDrawingLayer } from "../../../layers/drawing/drawing";
import { createImageLayer } from "../../../layers/image/image";
import type { Layer } from "../../../layers/layer";
import { createRedactionBox } from "../../../layers/redaction/redaction";
import { createShapeLayer } from "../../../layers/shape/shape";
import {
	type CanvasInput,
	canvasInputFor,
	inputRules,
	outlinedLayerFor,
} from "../canvasInput";
import type { CanvasTool } from "../canvasTool";

describe("canvasInputFor", () => {
	const toolInput: CanvasInput = {
		type: "dial",
		drag: {} as DialDrag,
		imageId: null,
	};
	const inputs = { eyedropper: false, toolInput: null };

	test("selects with nothing else going on", () => {
		assert.deepEqual(canvasInputFor(inputs), { type: "select" });
	});

	test("picks a color over the tool's input", () => {
		assert.deepEqual(canvasInputFor({ eyedropper: true, toolInput }), {
			type: "tool",
			tool: { type: "pickColor" },
		});
	});

	test("gives the tool's input over selecting", () => {
		assert.equal(canvasInputFor({ ...inputs, toolInput }), toolInput);
	});
});

const pen: CanvasInput = {
	type: "tool",
	tool: { type: "draw", brush: { type: "pen", color: "#FF3B30", width: 10 } },
};
const pick: CanvasInput = { type: "tool", tool: { type: "pickColor" } };
const effect = { type: "solid", color: "#000000" } as const;
const style = { color: "#FF3B30", strokeWidth: 8 };
const redactBox: CanvasInput = {
	type: "tool",
	tool: { type: "redactBox", effect },
};
const redactBrush: CanvasInput = {
	type: "tool",
	tool: { type: "redactBrush", brush: { type: "pen", width: 40 }, effect },
};
const drawShape: CanvasInput = {
	type: "tool",
	tool: { type: "drawShape", shape: "rectangle", style },
};
const cutBrush: CanvasTool = {
	type: "cutBrush",
	layerId: "photo",
	brush: { type: "pen", width: 20 },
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
// Only its type matters to the rules.
const dial: CanvasInput = {
	type: "dial",
	drag: {} as DialDrag,
	imageId: null,
};
const adjusting = (imageId: string): CanvasInput => ({ ...dial, imageId });
const regions: CanvasInput = {
	type: "regions",
	imageId: "photo",
	regions: [],
	onTap: () => {},
};
const editText = (layer: Layer): CanvasInput => ({
	type: "editText",
	layer,
	textTransform: layer.transform,
	text: "",
	indexAt: () => null,
	onSelect: () => {},
	onTap: () => {},
	onDone: () => {},
});

describe("inputRules", () => {
	test("selecting moves the selection, and one finger pans only when zoomed", () => {
		assert.deepEqual(inputRules({ type: "select" }, false, shape), {
			selection: "transforms",
			twoFingers: "selection",
			oneFinger: null,
			cursor: "hover",
		});
		assert.equal(
			inputRules({ type: "select" }, true).oneFinger,
			"offSelection",
		);
	});

	test("selecting with nothing selected leaves two fingers to the view", () => {
		for (const zoomed of [false, true]) {
			assert.equal(inputRules({ type: "select" }, zoomed).twoFingers, "view");
		}
		// Several selected (no single layer) still transforms with two fingers.
		assert.equal(
			inputRules({ type: "select" }, false, undefined, true).twoFingers,
			"selection",
		);
	});

	test("marquee selecting keeps one finger for the box even when zoomed", () => {
		for (const zoomed of [false, true]) {
			assert.deepEqual(
				inputRules({ type: "select", marquee: true }, zoomed, shape),
				{
					selection: "transforms",
					twoFingers: "selection",
					oneFinger: null,
					cursor: "hover",
				},
			);
			assert.equal(
				inputRules({ type: "select", marquee: true }, zoomed).twoFingers,
				"view",
			);
		}
	});

	test("a tool, picking a color too, keeps one finger and a crosshair", () => {
		for (const input of [pen, pick]) {
			for (const zoomed of [false, true]) {
				assert.deepEqual(inputRules(input, zoomed, shape), {
					selection: "still",
					twoFingers: "view",
					oneFinger: null,
					cursor: "crosshair",
				});
			}
		}
	});

	test("dragging out boxes or shapes drags the selected one of its kind", () => {
		for (const [input, layer] of [
			[redactBox, redaction],
			[drawShape, shape],
		] as const) {
			for (const zoomed of [false, true]) {
				assert.deepEqual(inputRules(input, zoomed, layer), {
					selection: "drags",
					twoFingers: "view",
					oneFinger: null,
					cursor: "hover",
				});
			}
		}
	});

	test("a tool holds still what it doesn't drag out, or what's locked", () => {
		for (const [input, layer] of [
			[redactBox, shape],
			[redactBox, drawing],
			[drawShape, redaction],
			[redactBrush, redaction],
			[redactBox, { ...redaction, locked: true }],
			[drawShape, undefined],
		] as const) {
			assert.equal(inputRules(input, false, layer).selection, "still");
		}
	});

	test("editing text keeps one finger, and the cursor follows the text", () => {
		assert.deepEqual(inputRules(editText(drawing), true), {
			selection: "still",
			twoFingers: "view",
			oneFinger: null,
			cursor: "hover",
		});
	});

	test("toggling regions pans with one finger anywhere", () => {
		assert.deepEqual(inputRules(regions, false), {
			selection: "still",
			twoFingers: "view",
			oneFinger: "anywhere",
			cursor: "pointer",
		});
	});

	test("a view only pans, with one finger anywhere", () => {
		assert.deepEqual(inputRules({ type: "view" }, false, shape), {
			selection: "still",
			twoFingers: "view",
			oneFinger: "anywhere",
			cursor: "grab",
		});
	});

	test("turning a dial keeps one finger for it, zoomed or not", () => {
		for (const zoomed of [false, true]) {
			assert.deepEqual(inputRules(dial, zoomed), {
				selection: "still",
				twoFingers: "view",
				oneFinger: null,
				cursor: "ew-resize",
			});
		}
	});
});

describe("outlinedLayerFor", () => {
	const canvas = { width: 100, height: 100 };
	const photo = {
		...createImageLayer(canvas, "photo.jpg", 100, 100, true),
		id: "photo",
	};
	const other = {
		...createImageLayer(canvas, "other.jpg", 100, 100, true),
		id: "other",
	};
	const none = { layers: [photo, other], selectedLayer: undefined };

	test("cutting out or adjusting outlines the image, when there's another", () => {
		const cut: CanvasInput = { type: "tool", tool: cutBrush };
		assert.equal(outlinedLayerFor(cut, none), photo);
		assert.equal(outlinedLayerFor(cut, { ...none, layers: [photo] }), null);
		assert.equal(outlinedLayerFor(adjusting("other"), none), other);
		assert.equal(
			outlinedLayerFor(adjusting("photo"), {
				...none,
				layers: [photo, drawing],
			}),
			null,
		);
		assert.equal(outlinedLayerFor(dial, none), null);
	});

	test("selecting outlines a locked layer, which has no handles", () => {
		const locked = { ...photo, locked: true };
		const select: CanvasInput = { type: "select" };
		assert.equal(
			outlinedLayerFor(select, { ...none, selectedLayer: locked }),
			locked,
		);
		assert.equal(
			outlinedLayerFor(select, { ...none, selectedLayer: photo }),
			null,
		);
	});

	test("a tool outlines the layer whose style it changes, unless that layer drags", () => {
		assert.equal(
			outlinedLayerFor(redactBrush, { ...none, selectedLayer: redaction }),
			redaction,
		);
		assert.equal(
			outlinedLayerFor(redactBox, { ...none, selectedLayer: redaction }),
			null,
		);
		// Locked, it doesn't drag, so it has no handles to show it.
		const locked = { ...redaction, locked: true };
		assert.equal(
			outlinedLayerFor(redactBox, { ...none, selectedLayer: locked }),
			locked,
		);
		// Pen outlines the mark it was opened on, not one it just drew.
		const penOn = (openedFromLayerId: string): CanvasInput => ({
			type: "tool",
			tool: {
				type: "draw",
				brush: { type: "pen", color: "#FF3B30", width: 10 },
				openedFromLayerId,
			},
		});
		assert.equal(
			outlinedLayerFor(penOn(drawing.id), { ...none, selectedLayer: drawing }),
			drawing,
		);
		assert.equal(
			outlinedLayerFor(pen, { ...none, selectedLayer: drawing }),
			null,
		);
		assert.equal(
			outlinedLayerFor(penOn("earlier"), { ...none, selectedLayer: drawing }),
			null,
		);
	});

	test("the Eraser outlines the drawing it keeps to, and nothing unscoped", () => {
		const layers = [photo, drawing];
		const erase = (scope: string | null): CanvasInput => ({
			type: "tool",
			tool: { type: "erase", mode: "eraser", width: 20, scope },
		});
		assert.equal(
			outlinedLayerFor(erase(drawing.id), { layers, selectedLayer: drawing }),
			drawing,
		);
		assert.equal(
			outlinedLayerFor(erase(null), { layers, selectedLayer: undefined }),
			null,
		);
	});

	test("editing text outlines the text, and selecting outlines nothing", () => {
		assert.equal(outlinedLayerFor(editText(drawing), none), drawing);
		assert.equal(outlinedLayerFor({ type: "select" }, none), null);
		assert.equal(outlinedLayerFor(regions, none), null);
	});
});
