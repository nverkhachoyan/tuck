/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "@jest/globals";
import { nonNormalBlendModes } from "../../base";
import {
	createDrawingLayer,
	type DrawingLayer,
	inkOpacity,
	inkRect,
	isDrawingLayer,
	layerBlend,
	MARKER_OPACITY,
	MIN_OPACITY,
	markStyle,
	needsOwnLayer,
	penBrush,
	pruneErased,
	ROUNDED_END,
	type Stroke,
	strokeEnds,
	strokeOpacity,
	strokeWidths,
	tipOpacity,
	visibleReach,
} from "../drawing";

const pen: Stroke & { type: "pen" } = {
	type: "pen",
	color: "#ff0000",
	width: 8,
	points: [0, 0, 10, 0],
};

test("a highlighter layer multiplies, and another tip does not", () => {
	assert.equal(
		createDrawingLayer({ ...pen, color: "#FFD60A", tip: "marker" }).blend,
		"multiply",
	);
	assert.equal(createDrawingLayer(pen).blend, undefined);
	assert.equal(createDrawingLayer({ ...pen, tip: "ink" }).blend, undefined);
});

test("keeps a drawing whose blend it doesn't know, and draws it normally", () => {
	const layer = createDrawingLayer(pen);
	const unknown = { ...layer, blend: "colorDodge" };
	assert.equal(isDrawingLayer(unknown), true);
	assert.equal(layerBlend(unknown), undefined);
	assert.equal(isDrawingLayer({ ...layer, blend: "multiply" }), true);
	assert.equal(layerBlend({ blend: "multiply" }), "multiply");
	const { blend: _blend, ...without } = {
		...layer,
		blend: "multiply" as const,
	};
	assert.equal(isDrawingLayer(without), true);
	assert.equal(layerBlend({ blend: undefined }), undefined);
});

test("recognizes every supported blend mode, including screen", () => {
	for (const mode of nonNormalBlendModes) {
		assert.equal(layerBlend({ blend: mode }), mode);
		assert.equal(
			needsOwnLayer({ ...createDrawingLayer(pen), blend: mode }),
			true,
			mode,
		);
	}
	assert.equal(layerBlend({ blend: "normal" }), undefined);
});

test("a pen's ink reaches half its width, a square end's corner, or a neon glow", () => {
	assert.equal(visibleReach(pen), 4);
	assert.equal(
		visibleReach({ ...pen, width: 10, tip: "marker" }),
		10 * Math.SQRT1_2,
	);
	assert.equal(
		visibleReach({ ...pen, width: 10, tip: "ink" }),
		10 * Math.SQRT1_2,
	);
	const neon = visibleReach({ ...pen, width: 10, tip: "neon" });
	assert.ok(neon > 7 && neon < 8, `neon reaches ${neon}`);
	assert.equal(visibleReach({ type: "eraser", width: 10 }), 5);
});

const line = (
	points: number[],
	width = 8,
	brush: Partial<Stroke & { type: "pen" }> = {},
): Stroke => ({ ...pen, ...brush, width, points });
const eraser = (points: number[], width: number): Stroke => ({
	type: "eraser",
	width,
	points,
});

test("a pen without widths, as every older one is, stays even and as it was", () => {
	const saved = JSON.stringify(createDrawingLayer(pen));
	const layer: DrawingLayer = JSON.parse(saved);
	assert.ok(isDrawingLayer(layer));
	assert.equal(strokeWidths(layer.strokes[0]), null);
	assert.equal(JSON.stringify(layer), saved);
});

test("a pen keeps its widths in a saved project, and another tip ignores them", () => {
	const widths = [55, 100];
	const layer: DrawingLayer = JSON.parse(
		JSON.stringify(createDrawingLayer({ ...pen, widths })),
	);
	assert.ok(isDrawingLayer(layer));
	assert.deepEqual(strokeWidths(layer.strokes[0]), widths);
	for (const tip of ["marker", "ink", "neon"] as const) {
		assert.equal(strokeWidths({ ...pen, tip, widths }), null);
	}
	assert.equal(strokeWidths({ ...eraser([0, 0, 10, 0], 8), widths }), null);
});

test("bad widths leave a pen even, and its drawing still opens", () => {
	for (const widths of [
		[],
		[50],
		[50, 50, 50],
		[50, 0],
		[50, -20],
		[50, 101],
		[50, null],
		[50, "80"],
		[50, Number.NaN],
		"50,50",
		{ length: 2 },
		null,
		7,
	]) {
		const bad = { ...pen, widths } as typeof pen;
		assert.equal(strokeWidths(bad), null, JSON.stringify(widths));
		assert.ok(isDrawingLayer(createDrawingLayer(bad)));
	}
});

// The eraser's 12 cover the 10 drawn here, but the line may be 20 wide between points.
test("pruneErased keeps a pen until an eraser covers its full width", () => {
	const thin = { ...line([0, 0, 100, 0], 20), widths: [50, 50] };
	const strokes = [thin, eraser([-10, 0, 110, 0], 12)];
	assert.equal(pruneErased(strokes), strokes);
	assert.deepEqual(pruneErased([thin, eraser([-10, 0, 110, 0], 24)]), []);
});

test("pruneErased drops a pen erased entirely, then its now useless eraser", () => {
	const kept = line([0, 50, 100, 50]);
	const covered = line([0, 0, 100, 0]);
	const strokes = [kept, covered, eraser([-10, 0, 110, 0], 20)];
	assert.deepEqual(pruneErased(strokes), [kept]);
});

test("pruneErased keeps a pen erased in part, and the eraser that cut it", () => {
	const strokes = [line([0, 0, 100, 0]), eraser([-10, 0, 50, 0], 20)];
	assert.equal(pruneErased(strokes), strokes);
});

test("pruneErased keeps a neon stroke whose glow pokes past the eraser", () => {
	// 10 wide, its glow reaches about 7.6 from its middle: past an eraser
	// 14 across, though its width alone (5) is inside.
	const neon = line([0, 0, 100, 0], 10, { tip: "neon" });
	const strokes = [neon, eraser([-10, 0, 110, 0], 14)];
	assert.equal(pruneErased(strokes), strokes);
	assert.deepEqual(
		pruneErased([line([0, 0, 100, 0], 10), eraser([-10, 0, 110, 0], 14)]),
		[],
	);
});

test("pruneErased keeps an eraser that grazes only a neon stroke's glow", () => {
	// 9 from the middle: inside a 10-wide neon line's glow (about 7.6) plus
	// the eraser's 1.5 half-widths, outside a round pen's 5 plus the same.
	const grazing = eraser([-10, 9, 110, 9], 4);
	const neon = [line([0, 0, 100, 0], 10, { tip: "neon" }), grazing];
	assert.equal(pruneErased(neon), neon);
	const round = line([0, 0, 100, 0], 10);
	assert.deepEqual(pruneErased([round, grazing]), [round]);
});

test("pruneErased leaves a pen drawn after the eraser, and an eraser over nothing goes", () => {
	const later = line([0, 0, 100, 0]);
	assert.deepEqual(pruneErased([eraser([-10, 0, 110, 0], 20), later]), [later]);
});

test("only a drawing that multiplies or erases needs a saved layer", () => {
	const ink = createDrawingLayer(pen);
	assert.equal(needsOwnLayer(ink), false);
	assert.equal(
		needsOwnLayer(createDrawingLayer({ ...pen, tip: "marker" })),
		true,
	);
	assert.equal(
		needsOwnLayer({
			...ink,
			strokes: [...ink.strokes, { type: "eraser", width: 4, points: [0, 0] }],
		}),
		true,
	);
	// The see-through marker composites the same on the canvas.
	assert.equal(
		needsOwnLayer(createDrawingLayer({ ...pen, tip: "ink" })),
		false,
	);
});

test("a drawing's ink rectangle covers its box, its square ends, and its glow", () => {
	// A line from -5 to 5 across, 8 wide: the box reaches 9 by 4.
	const round = inkRect(createDrawingLayer(pen));
	assert.deepEqual(round, { x: -11, y: -6, width: 22, height: 12 });
	const square = inkRect(createDrawingLayer({ ...pen, tip: "marker" }));
	const neon = inkRect(createDrawingLayer({ ...pen, tip: "neon" }));
	for (const wider of [square, neon]) {
		assert.ok(wider.x < round.x && wider.width > round.width);
		assert.ok(-wider.y >= visibleReach({ ...pen, tip: "neon" }) - 1);
	}
});

test("a mark's style is its last pen stroke's", () => {
	const layer = createDrawingLayer(pen);
	layer.strokes.push(
		{ ...pen, color: "#00ff00", width: 3, tip: "neon" },
		{ type: "eraser", width: 4, points: [0, 0] },
	);
	assert.deepEqual(markStyle(layer), {
		type: "pen",
		color: "#00ff00",
		width: 3,
		tip: "neon",
	});
	assert.equal(markStyle({ ...layer, strokes: [] }), null);
});

test("a highlighter's or marker's ends are square unless saved otherwise", () => {
	assert.equal(strokeEnds({ ...pen, tip: "marker" }), "square");
	assert.equal(strokeEnds({ ...pen, tip: "ink", ends: "rounded" }), "rounded");
	assert.equal(
		strokeEnds({ ...pen, tip: "ink", ends: "chisel" as never }),
		"square",
	);
	assert.equal(strokeEnds({ ...pen, ends: "square" }), "round");
});

test("ink opacity is the tip's own unless saved, and never the highlighter's", () => {
	assert.equal(strokeOpacity(pen), 1);
	assert.equal(strokeOpacity({ ...pen, tip: "ink" }), 0.45);
	assert.equal(strokeOpacity({ ...pen, opacity: 0.3 }), 0.3);
	assert.equal(strokeOpacity({ ...pen, opacity: -2 }), MIN_OPACITY);
	assert.equal(strokeOpacity({ ...pen, tip: "marker", opacity: 0.9 }), 0.45);
});

test("inkOpacity draws multiplying highlighters at full strength", () => {
	assert.equal(inkOpacity({ ...pen, tip: "marker" }, true), 1);
	assert.equal(inkOpacity({ ...pen, tip: "marker" }, false), MARKER_OPACITY);
	assert.equal(inkOpacity({ ...pen, tip: "ink" }, true), MARKER_OPACITY);
	assert.equal(inkOpacity({ ...pen, opacity: 0.6 }, true), 0.6);
});

// Strokes save nothing for these, so a change would restyle every saved one.
test("the defaults saved strokes draw with stay as they were saved", () => {
	assert.equal(MARKER_OPACITY, 0.45);
	assert.equal(tipOpacity("ink"), 0.45);
	assert.equal(tipOpacity("marker"), 0.45);
	assert.equal(tipOpacity("neon"), 1);
	assert.equal(tipOpacity(undefined), 1);
	assert.equal(ROUNDED_END, 0.25);
});

test("a pen brush saves only what differs from its tip's defaults", () => {
	assert.deepEqual(
		penBrush({ color: "#000000", width: 4, ends: "round", opacity: 1 }),
		{ type: "pen", color: "#000000", width: 4 },
	);
	assert.deepEqual(
		penBrush({
			color: "#000000",
			width: 4,
			tip: "ink",
			ends: "rounded",
			opacity: 0.7,
		}),
		{
			type: "pen",
			color: "#000000",
			width: 4,
			tip: "ink",
			ends: "rounded",
			opacity: 0.7,
		},
	);
	assert.deepEqual(penBrush({ color: "#000000", width: 4, opacity: 0 }), {
		type: "pen",
		color: "#000000",
		width: 4,
		opacity: MIN_OPACITY,
	});
	assert.deepEqual(penBrush({ color: "#000000", width: 4, opacity: 2 }), {
		type: "pen",
		color: "#000000",
		width: 4,
	});
	assert.deepEqual(
		penBrush({ color: "#000000", width: 4, opacity: Number.NaN }),
		{ type: "pen", color: "#000000", width: 4 },
	);
});

test("rounded ends reach between round and square ones", () => {
	const square = visibleReach({ ...pen, tip: "ink" });
	const rounded = visibleReach({ ...pen, tip: "ink", ends: "rounded" });
	const round = visibleReach({ ...pen, tip: "ink", ends: "round" });
	assert.equal(round, pen.width / 2);
	assert.ok(round < rounded && rounded < square);
	// Measured on CanvasKit: a 200-wide rounded end reaches 123.7.
	assert.ok(
		Math.abs(
			visibleReach({ ...pen, width: 200, tip: "ink", ends: "rounded" }) - 123.7,
		) < 0.1,
	);
});
