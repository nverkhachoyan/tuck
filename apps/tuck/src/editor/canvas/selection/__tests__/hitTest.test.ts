/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import type { Box, Transform } from "../../../document/geometry";
import type { DrawingLayer } from "../../../layers/drawing/drawing";
import type { RedactionStrokes } from "../../../layers/redaction/redaction";
import { createShapeLayer } from "../../../layers/shape/shape";
import { shapeBox, shapeVisualBox } from "../../../layers/shape/shapeGeometry";
import { shapeOutline } from "../../../layers/shape/shapeHitTest";
import {
	findLayerAbove,
	findLayerAt,
	hitsLayer,
	insidePaddedBox,
	type LayerTarget,
	layersInRect,
	regionAt,
} from "../hitTest";
import { at, target } from "./testTargets";

const line: DrawingLayer = {
	id: "drawing",
	type: "drawing",
	transform: at(0, 0),
	hidden: false,
	locked: false,
	strokes: [
		{ type: "pen", color: "#000000", width: 10, points: [-50, 0, 50, 0] },
	],
};

describe("findLayerAt", () => {
	test("picks the topmost layer under the point", () => {
		const targets = [target("bottom", 0, 0), target("top", 40, 0)];
		assert.equal(findLayerAt(targets, { x: 20, y: 0 })?.id, "top");
		assert.equal(findLayerAt(targets, { x: -40, y: 0 })?.id, "bottom");
	});

	test("finds nothing outside every layer", () => {
		assert.equal(findLayerAt([target("only", 0, 0)], { x: 80, y: 0 }), null);
		assert.equal(findLayerAt([], { x: 0, y: 0 }), null);
	});

	test("reaches through a locked layer to the one under it", () => {
		const targets = [
			target("bottom", 0, 0),
			target("locked", 0, 0, { locked: true }),
		];
		assert.equal(findLayerAt(targets, { x: 0, y: 0 })?.id, "bottom");
	});

	test("hits a drawing only near what it drew", () => {
		const targets = [
			target("photo", 0, 0),
			target("drawing", 0, 0, { strokes: line.strokes }),
		];
		assert.equal(findLayerAt(targets, { x: 10, y: 2 })?.id, "drawing");
		assert.equal(findLayerAt(targets, { x: 10, y: 30 })?.id, "photo");
	});

	test("hits a brushed redaction only near its pens, as a drawing", () => {
		const targets = [
			target("photo", 0, 0),
			target("redaction", 0, 0, {
				strokes: [{ type: "pen", width: 10, points: [-50, 0, 50, 0] }],
			}),
		];
		assert.equal(findLayerAt(targets, { x: 10, y: 2 })?.id, "redaction");
		assert.equal(findLayerAt(targets, { x: 10, y: 30 })?.id, "photo");
	});

	// The line's left half erased.
	const erased = [
		...line.strokes,
		{ type: "eraser" as const, width: 30, points: [-60, 0, 0, 0] },
	];

	test("passes through erased ink to the layer under it", () => {
		const targets = [
			target("photo", 0, 0),
			{ ...target("drawing", 0, 0, { strokes: erased }), hitPadding: 14 },
		];
		assert.equal(findLayerAt(targets, { x: -30, y: 0 })?.id, "photo");
		assert.equal(findLayerAt(targets, { x: 30, y: 0 })?.id, "drawing");
	});

	test("passes through where a brushed redaction was uncovered", () => {
		const targets = [
			target("photo", 0, 0),
			target("redaction", 0, 0, {
				strokes: [
					{ type: "pen", width: 10, points: [-50, 0, 50, 0] },
					{ type: "eraser", width: 30, points: [-60, 0, 0, 0] },
				],
			}),
		];
		assert.equal(findLayerAt(targets, { x: -30, y: 0 })?.id, "photo");
		assert.equal(findLayerAt(targets, { x: 30, y: 0 })?.id, "redaction");
	});

	test("hits filled/tinted shapes inside their exact silhouette while hollow shapes click through", () => {
		const photo = target("photo", 0, 0, { halfSize: 200 });
		const hollowRect = createShapeLayer(
			"rectangle",
			{ x: 0, y: 0, rotation: 0, width: 200, height: 100 },
			{ color: "#FF3B30", strokeWidth: 8 },
		);
		const hollowTarget: LayerTarget = {
			...target("hollow", 0, 0),
			box: { halfWidth: 100, halfHeight: 50 },
			hitBox: { halfWidth: 100, halfHeight: 50 },
			strokes: { value: shapeOutline(hollowRect) },
		};
		// Hollow center clicks through to the photo underneath.
		assert.equal(
			findLayerAt([photo, hollowTarget], { x: 0, y: 0 })?.id,
			"photo",
		);
		assert.equal(
			findLayerAt([photo, hollowTarget], { x: 96, y: 0 })?.id,
			"hollow",
		);

		const filledEllipse: LayerTarget = {
			...target("ellipse", 0, 0),
			box: { halfWidth: 100, halfHeight: 50 },
			hitBox: { halfWidth: 100, halfHeight: 50 },
			strokes: null,
			fillShape: {
				shape: "ellipse",
				halfWidth: 100,
				halfHeight: 50,
				cornerRadius: 0,
			},
		};
		// Center hits filled ellipse; empty bounding-box corner misses and clicks through.
		assert.equal(
			findLayerAt([photo, filledEllipse], { x: 0, y: 0 })?.id,
			"ellipse",
		);
		assert.equal(
			findLayerAt([photo, filledEllipse], { x: 92, y: 46 })?.id,
			"photo",
		);

		const roundedRect: LayerTarget = {
			...target("rounded", 0, 0),
			box: { halfWidth: 100, halfHeight: 50 },
			hitBox: { halfWidth: 100, halfHeight: 50 },
			strokes: null,
			fillShape: {
				shape: "rectangle",
				halfWidth: 100,
				halfHeight: 50,
				cornerRadius: 40,
			},
		};
		assert.equal(
			findLayerAt([photo, roundedRect], { x: 0, y: 0 })?.id,
			"rounded",
		);
		assert.equal(
			findLayerAt([photo, roundedRect], { x: 98, y: 48 })?.id,
			"photo",
		);

		const filledStar: LayerTarget = {
			...target("star", 0, 0),
			box: { halfWidth: 100, halfHeight: 100 },
			hitBox: { halfWidth: 100, halfHeight: 100 },
			strokes: null,
			fillShape: {
				shape: "star",
				halfWidth: 100,
				halfHeight: 100,
				cornerRadius: 0,
				points: 5,
				innerRatio: 0.35,
			},
		};
		// Center and top tip hit the star; empty corner & concave notch click through to photo.
		assert.equal(findLayerAt([photo, filledStar], { x: 0, y: 0 })?.id, "star");
		assert.equal(
			findLayerAt([photo, filledStar], { x: 0, y: -85 })?.id,
			"star",
		);
		assert.equal(
			findLayerAt([photo, filledStar], { x: 90, y: -90 })?.id,
			"photo",
		);
		const notchAngle = -Math.PI / 2 + Math.PI / 5;
		assert.equal(
			findLayerAt([photo, filledStar], {
				x: 65 * Math.cos(notchAngle),
				y: 65 * Math.sin(notchAngle),
			})?.id,
			"photo",
		);

		const filledTriangle: LayerTarget = {
			...target("triangle", 0, 0),
			box: { halfWidth: 100, halfHeight: 100 },
			hitBox: { halfWidth: 100, halfHeight: 100 },
			strokes: null,
			fillShape: {
				shape: "triangle",
				halfWidth: 100,
				halfHeight: 100,
				cornerRadius: 0,
			},
		};
		assert.equal(
			findLayerAt([photo, filledTriangle], { x: 0, y: 30 })?.id,
			"triangle",
		);
		assert.equal(
			findLayerAt([photo, filledTriangle], { x: -85, y: -80 })?.id,
			"photo",
		);
	});
});

describe("findLayerAbove", () => {
	test("reaches only layers over the selection", () => {
		const targets = [
			target("below", 0, 0),
			target("selected", 10, 0),
			target("above", 40, 0),
		];
		const ids = ["selected"];
		assert.equal(findLayerAbove(targets, ids, { x: 30, y: 0 })?.id, "above");
		assert.equal(findLayerAbove(targets, ids, { x: -45, y: 0 }), null);
	});

	test("measures from the highest of several selected layers", () => {
		const targets = [
			target("first", 0, 0),
			target("between", 0, 0),
			target("second", 0, 0),
		];
		assert.equal(
			findLayerAbove(targets, ["first", "second"], { x: 0, y: 0 }),
			null,
		);
	});
});

describe("hitsLayer", () => {
	test("hits a layer under another one over it", () => {
		const targets = [target("below", 0, 0), target("above", 20, 0)];
		assert.equal(hitsLayer(targets, "below", { x: 10, y: 0 }), true);
		assert.equal(hitsLayer(targets, "below", { x: 60, y: 0 }), false);
	});

	test("misses a layer that isn't there or can't be selected", () => {
		const targets = [target("locked", 0, 0, { locked: true })];
		assert.equal(hitsLayer(targets, "locked", { x: 0, y: 0 }), false);
		assert.equal(hitsLayer(targets, "gone", { x: 0, y: 0 }), false);
	});
});

describe("insidePaddedBox", () => {
	const box: Box = { halfWidth: 50, halfHeight: 10 };

	test("pads the box by the touch padding on screen", () => {
		// 14 screen pixels at scale 2 are 7 document units.
		assert.equal(insidePaddedBox(at(0, 0), box, { x: 0, y: 16 }, 2), true);
		assert.equal(insidePaddedBox(at(0, 0), box, { x: 0, y: 18 }, 2), false);
	});

	test("keeps the padding the same whatever the layer's scale", () => {
		const scaled = { ...at(0, 0), scaleX: -2, scaleY: 2 };
		// The box reaches 20 units; the padding adds 14 more at scale 1.
		assert.equal(insidePaddedBox(scaled, box, { x: 0, y: 33 }, 1), true);
		assert.equal(insidePaddedBox(scaled, box, { x: 0, y: 35 }, 1), false);
	});

	test("misses everything before the view has a scale", () => {
		assert.equal(insidePaddedBox(at(0, 0), box, { x: 0, y: 0 }, 0), false);
	});
});

describe("regionAt", () => {
	const region = (id: string, x: number, width: number, height = width) => ({
		id,
		width,
		height,
		transform: { x, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
	});

	test("finds the region under a point, padded", () => {
		const regions = [region("a", 0, 20)];
		assert.equal(regionAt(regions, { x: 9, y: 0 }, 0)?.id, "a");
		assert.equal(regionAt(regions, { x: 12, y: 0 }, 0), null);
		assert.equal(regionAt(regions, { x: 12, y: 0 }, 5)?.id, "a");
	});

	test("prefers the smallest of overlapping regions, in any order", () => {
		const big = region("big", 0, 100);
		const small = region("small", 5, 10);
		assert.equal(regionAt([big, small], { x: 5, y: 0 }, 0)?.id, "small");
		assert.equal(regionAt([small, big], { x: 5, y: 0 }, 0)?.id, "small");
		assert.equal(regionAt([big, small], { x: 40, y: 0 }, 0)?.id, "big");
	});

	test("a region the point is inside beats a padded neighbour", () => {
		// Two lines of text 10 tall, stacked 12 apart, padded by 10: each lies
		// inside the other's padding.
		const line = (id: string, y: number) => ({
			id,
			width: 100,
			height: 10,
			transform: { x: 0, y, scaleX: 1, scaleY: 1, rotation: 0 },
		});
		const address = line("address", 0);
		const city = line("city", 12);
		const wider = { ...line("wider", 12), width: 30 };
		assert.equal(regionAt([address, city], { x: 0, y: 1 }, 10)?.id, "address");
		assert.equal(regionAt([city, address], { x: 0, y: 1 }, 10)?.id, "address");
		assert.equal(regionAt([address, wider], { x: 0, y: 3 }, 10)?.id, "address");
	});

	test("outside every region, the nearest padded one wins", () => {
		const line = (id: string, y: number) => ({
			id,
			width: 100,
			height: 10,
			transform: { x: 0, y, scaleX: 1, scaleY: 1, rotation: 0 },
		});
		const top = line("top", 0);
		const bottom = line("bottom", 20);
		// The gap between them runs from y 5 to y 15.
		assert.equal(regionAt([top, bottom], { x: 0, y: 7 }, 10)?.id, "top");
		assert.equal(regionAt([top, bottom], { x: 0, y: 13 }, 10)?.id, "bottom");
		assert.equal(regionAt([bottom, top], { x: 0, y: 7 }, 10)?.id, "top");
		assert.equal(regionAt([top, bottom], { x: 0, y: 40 }, 10), null);
	});

	test("follows a region's turn", () => {
		const turned = {
			...region("long", 0, 100, 10),
			transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: Math.PI / 2 },
		};
		assert.equal(regionAt([turned], { x: 0, y: 40 }, 0)?.id, "long");
		assert.equal(regionAt([turned], { x: 40, y: 0 }, 0), null);
	});
});

describe("layersInRect", () => {
	const boxTarget = (
		id: string,
		transform: Transform,
		box: Box,
		options: {
			locked?: boolean;
			strokes?: DrawingLayer["strokes"] | RedactionStrokes["strokes"];
			hitPadding?: number;
		} = {},
	): LayerTarget => {
		const pad = options.hitPadding ?? 0;
		return {
			id,
			transform,
			box,
			hitBox: options.locked
				? null
				: { halfWidth: box.halfWidth + pad, halfHeight: box.halfHeight + pad },
			hitPadding: pad,
			strokes: options.strokes ? { value: options.strokes } : null,
			clipped: false,
			resizeMode: "none",
			anchored: false,
		};
	};

	test("catches layers the box touches in bottom-to-top order, skipping locked ones", () => {
		const targets = [
			target("first", 0, 0),
			target("locked", 20, 0, { locked: true }),
			target("outside", 300, 300),
			target("second", 120, 0),
		];
		assert.deepEqual(
			layersInRect(targets, { x: -10, y: -10, width: 100, height: 20 }),
			["first", "second"],
		);
	});

	test("skips a non-stroke layer whose bounds hold the whole box", () => {
		const fullCanvasPhoto = boxTarget("photo", at(500, 500), {
			halfWidth: 500,
			halfHeight: 500,
		});
		const sticker = target("sticker", 200, 200);
		// Box drawn inside the unlocked full-canvas photo catches only the sticker.
		assert.deepEqual(
			layersInRect([fullCanvasPhoto, sticker], {
				x: 100,
				y: 100,
				width: 150,
				height: 150,
			}),
			["sticker"],
		);
		// Crossing the photo's edge catches it too.
		assert.deepEqual(
			layersInRect([fullCanvasPhoto, sticker], {
				x: -20,
				y: 100,
				width: 220,
				height: 150,
			}),
			["photo", "sticker"],
		);
	});

	test("follows a rotated layer's true bounds", () => {
		// A thin 200×20 bar rotated 45°: its AABB corner at (-70, 70) is empty.
		const bar = boxTarget(
			"bar",
			{ x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: Math.PI / 4 },
			{ halfWidth: 100, halfHeight: 10 },
		);
		assert.deepEqual(
			layersInRect([bar], { x: -80, y: 60, width: 20, height: 20 }),
			[],
		);
		assert.deepEqual(
			layersInRect([bar], { x: 40, y: 40, width: 20, height: 20 }),
			["bar"],
		);
	});

	test("a box inside a drawn circle or shape does not catch it until it touches the ink", () => {
		const circle = createShapeLayer(
			"ellipse",
			{ x: 200, y: 200, rotation: 0, width: 200, height: 200 },
			{ color: "#FF3B30", strokeWidth: 8 },
		);
		const circleTarget = boxTarget(
			"circle",
			circle.transform,
			{ halfWidth: 100, halfHeight: 100 },
			{ strokes: shapeOutline(circle), hitPadding: 10 },
		);
		// Well inside the circle's hollow middle.
		assert.deepEqual(
			layersInRect([circleTarget], { x: 170, y: 170, width: 60, height: 60 }),
			[],
		);
		// 5 short of the right arc's ink, within a tap's reach of it.
		assert.deepEqual(
			layersInRect([circleTarget], { x: 170, y: 190, width: 117, height: 20 }),
			[],
		);
		// Touching the right arc of the circle.
		assert.deepEqual(
			layersInRect([circleTarget], { x: 280, y: 190, width: 40, height: 20 }),
			["circle"],
		);
	});

	test("a box over an erased stroke segment does not catch the drawing", () => {
		const erased = [
			...line.strokes,
			{ type: "eraser" as const, width: 30, points: [-60, 0, 0, 0] },
		];
		const drawing = boxTarget(
			"drawing",
			at(0, 0),
			{ halfWidth: 50, halfHeight: 50 },
			{ strokes: erased, hitPadding: 10 },
		);
		// Left half was erased.
		assert.deepEqual(
			layersInRect([drawing], { x: -45, y: -15, width: 25, height: 30 }),
			[],
		);
		// Right half still has ink.
		assert.deepEqual(
			layersInRect([drawing], { x: 20, y: -15, width: 25, height: 30 }),
			["drawing"],
		);
	});

	test("a marquee in the empty corner of a filled ellipse does not falsely catch it", () => {
		const filledEllipse: LayerTarget = {
			...boxTarget("ellipse", at(0, 0), { halfWidth: 100, halfHeight: 100 }),
			fillShape: {
				shape: "ellipse",
				halfWidth: 100,
				halfHeight: 100,
				cornerRadius: 0,
			},
		};
		// Top-right corner outside the circle of radius 100 (distance > 100 from origin).
		assert.deepEqual(
			layersInRect([filledEllipse], { x: 80, y: 80, width: 20, height: 20 }),
			[],
		);
		// Crossing the right edge of the ellipse catches it.
		assert.deepEqual(
			layersInRect([filledEllipse], { x: 80, y: -10, width: 40, height: 20 }),
			["ellipse"],
		);
	});

	test("marquee respects exact polygonal interior for filled triangles and stars", () => {
		const filledTriangle: LayerTarget = {
			...boxTarget("triangle", at(0, 0), { halfWidth: 100, halfHeight: 100 }),
			fillShape: {
				shape: "triangle",
				halfWidth: 100,
				halfHeight: 100,
				cornerRadius: 0,
			},
		};
		// Empty top-left bounding-box corner misses.
		assert.deepEqual(
			layersInRect([filledTriangle], { x: -98, y: -98, width: 30, height: 30 }),
			[],
		);
		// Slicing across the apex catches even when marquee corners are outside.
		assert.deepEqual(
			layersInRect([filledTriangle], {
				x: -40,
				y: -110,
				width: 80,
				height: 30,
			}),
			["triangle"],
		);
		// Strictly enclosed inside the filled triangle skips it.
		assert.deepEqual(
			layersInRect([filledTriangle], { x: -10, y: 30, width: 20, height: 20 }),
			[],
		);

		const filledStar: LayerTarget = {
			...boxTarget("star", at(0, 0), { halfWidth: 100, halfHeight: 100 }),
			fillShape: {
				shape: "star",
				halfWidth: 100,
				halfHeight: 100,
				cornerRadius: 0,
				points: 5,
				innerRatio: 0.35,
			},
		};
		// Empty top-right bounding-box corner misses.
		assert.deepEqual(
			layersInRect([filledStar], { x: 70, y: -98, width: 25, height: 25 }),
			[],
		);
		// Slicing horizontally across the top tip catches it.
		assert.deepEqual(
			layersInRect([filledStar], { x: -20, y: -95, width: 40, height: 15 }),
			["star"],
		);
	});

	test("marquee catches curved and elbow arrows along their actual path and misses empty chord space", () => {
		const curved = createShapeLayer(
			"arrow",
			{ x: 0, y: 0, rotation: 0, width: 200, height: 0 },
			{ color: "#FF3B30", strokeWidth: 10, routing: "curved", bend: -80 },
		);
		const curvedTarget = boxTarget("curved", at(0, 0), shapeBox(curved), {
			strokes: shapeOutline(curved),
		});
		// Marquee on the empty straight chord misses the curved arc.
		assert.deepEqual(
			layersInRect([curvedTarget], { x: -20, y: -10, width: 40, height: 20 }),
			[],
		);
		// Marquee touching the curve apex at (0, -80) catches it.
		assert.deepEqual(
			layersInRect([curvedTarget], { x: -20, y: -90, width: 40, height: 20 }),
			["curved"],
		);

		const elbow = createShapeLayer(
			"arrow",
			{ x: 0, y: 0, rotation: 0, width: 200, height: 0 },
			{ color: "#FF3B30", strokeWidth: 10, routing: "elbow", bend: 80 },
		);
		const elbowTarget = boxTarget("elbow", at(0, 0), shapeBox(elbow), {
			strokes: shapeOutline(elbow),
		});
		// Empty center chord misses; elbow bar at y = 80 catches.
		assert.deepEqual(
			layersInRect([elbowTarget], { x: -20, y: -10, width: 40, height: 20 }),
			[],
		);
		assert.deepEqual(
			layersInRect([elbowTarget], { x: -20, y: 70, width: 40, height: 20 }),
			["elbow"],
		);
	});

	test("hit-tests and marquee-selects a filled callout's extended tail outside its bubble box", () => {
		const callout = createShapeLayer(
			"callout",
			{ x: 0, y: 0, rotation: 0, width: 200, height: 120 },
			{
				color: "#18191A",
				strokeWidth: 8,
				cornerRadius: 16,
				fillMode: "filled",
				tail: { x: 0, y: 200 },
			},
		);
		const calloutTarget: LayerTarget = {
			...boxTarget("callout", at(0, 0), shapeBox(callout)),
			visualBox: shapeVisualBox(callout),
			hitBox: shapeVisualBox(callout),
			fillShape: {
				shape: "callout",
				halfWidth: 100,
				halfHeight: 60,
				cornerRadius: 16,
				tail: { x: 0, y: 200 },
			},
		};
		// Tap on the extended tail tip hits; tap off to the side of the tail misses.
		assert.equal(findLayerAt([calloutTarget], { x: 0, y: 170 })?.id, "callout");
		assert.equal(findLayerAt([calloutTarget], { x: 80, y: 170 }), null);
		// Marquee intersecting the extended tail catches the callout; beside it misses.
		assert.deepEqual(
			layersInRect([calloutTarget], { x: -15, y: 140, width: 30, height: 30 }),
			["callout"],
		);
		assert.deepEqual(
			layersInRect([calloutTarget], { x: 70, y: 140, width: 30, height: 30 }),
			[],
		);
	});
});
