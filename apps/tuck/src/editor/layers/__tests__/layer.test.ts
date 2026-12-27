/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	createDocumentFromImage,
	type EditorDocument,
} from "../../document/document";
import {
	type GroupTransformChange,
	toDocumentSpace,
} from "../../document/geometry";
import {
	identityTransform,
	isLayerBlendMode,
	isNonNormalBlendMode,
	layerBlendMode,
	nonNormalBlendModes,
	supportsBlendMode,
} from "../base";
import { createDrawingLayer } from "../drawing/drawing";
import type { ImageLayer } from "../image/image";
import { isImageLayer } from "../image/image";
import {
	canStretch,
	duplicateLayer,
	firstBesideCanvas,
	flipLayer,
	isFlippableLayer,
	isLayer,
	type Layer,
	layerKindName,
	mirrorLayer,
	moveLayerTransform,
	reorderLayer,
	resizeLayerBox,
	setLayerControl,
	sharedStyle,
	transformLayerAbout,
} from "../layer";
import { createLoupeLayer, type LoupeLayer } from "../loupe/loupe";
import {
	createRedactionBox,
	createRedactionStrokes,
	type RedactionBox,
	type RedactionEffect,
	type RedactionLayer,
} from "../redaction/redaction";
import { createShapeLayer, isLine, type ShapeLayer } from "../shape/shape";
import { createSpotlightLayer } from "../spotlight/spotlight";
import { createTextLayer, type TextLayer } from "../text/text";

const landscape = () =>
	createDocumentFromImage("file:///photo.jpg", 4000, 3000, true);

const style = { color: "#FF3B30", strokeWidth: 12 };
const rectangle = () =>
	createShapeLayer(
		"rectangle",
		{ x: 500, y: 300, rotation: 0, width: 200, height: 100 },
		style,
	);
const arrow = () =>
	createShapeLayer(
		"arrow",
		{ x: 500, y: 300, rotation: Math.PI / 4, width: 400, height: 0 },
		style,
	);

describe("layerKindName", () => {
	test("names shapes and redactions by their kind", () => {
		const redaction = (effect: RedactionEffect) =>
			layerKindName(
				createRedactionBox({ x: 0, y: 0, width: 10, height: 10 }, effect),
			);

		assert.equal(layerKindName(rectangle()), "Rectangle");
		assert.equal(layerKindName(arrow()), "Arrow");
		assert.equal(redaction({ type: "solid", color: "#000000" }), "Redaction");
		assert.equal(redaction({ type: "blur", radius: 4 }), "Blur");
	});

	test("tells a sticker from a photo", () => {
		const photo = landscape().layers[0] as ImageLayer;

		assert.equal(layerKindName(photo), "Photo");
		assert.equal(layerKindName({ ...photo, sticker: true }), "Sticker");
	});
});

describe("duplicateLayer", () => {
	test("copies text with a new id, nudged by half a scaled line", () => {
		const original = {
			...createTextLayer(landscape(), "copy me", { align: "right" }),
			transform: { x: 100, y: 200, scaleX: 2, scaleY: 2, rotation: 0.3 },
		};
		const copy = duplicateLayer(original);
		const offset = original.fontSize * 2 * 0.5;

		assert.notEqual(copy.id, original.id);
		assert.deepEqual(
			{ ...copy, id: original.id },
			{
				...original,
				transform: { ...original.transform, x: 100 + offset, y: 200 + offset },
			},
		);
	});
	test("copies an image with a new id, nudged by a tenth of its scaled size", () => {
		const original: ImageLayer = {
			type: "image",
			id: "sticker",
			uri: "file:///sticker.png",
			width: 400,
			height: 200,
			opaque: false,
			transform: { x: 100, y: 200, scaleX: 3, scaleY: 3, rotation: 0 },
			hidden: false,
			locked: false,
			flipped: false,
		};
		const copy = duplicateLayer(original);
		assert.notEqual(copy.id, original.id);
		assert.equal(copy.uri, original.uri);
		assert.equal(copy.transform.x, 100 + 60);
		assert.equal(copy.transform.y, 200 + 60);
	});

	test("copies a shape, nudged by a tenth of its box or its length", () => {
		const box = duplicateLayer(rectangle());
		assert.equal(box.transform.x, 500 + 10);
		const line = duplicateLayer(arrow());
		assert.equal(line.transform.y, 300 + 40);
	});
});

describe("resizeLayerBox", () => {
	const moved = { x: 520, y: 300, scaleX: 1, scaleY: 1, rotation: 0 };

	test("resizes a box shape or a redaction's box, and moves it", () => {
		const shape = resizeLayerBox(rectangle(), moved, 240, 80) as ShapeLayer;
		assert.deepEqual(shape.transform, moved);
		assert.equal(shape.shape === "rectangle" && shape.width, 240);
		const redaction = createRedactionBox(
			{ x: 0, y: 0, width: 10, height: 10 },
			{ type: "solid", color: "#000000" },
		);
		assert.equal(
			resizeLayerBox(redaction, moved, 30, 20)?.transform.x,
			moved.x,
		);
	});

	const area = { x: 400, y: 250, width: 200, height: 100 };
	const aimedLoupe = () =>
		createLoupeLayer(area, { source: { x: 300, y: -100 } });
	const aimedCallout = () =>
		createShapeLayer(
			"callout",
			{ ...area, rotation: 0 },
			{ color: "#000000", strokeWidth: 4, tail: { x: 300, y: -100 } },
		);
	const localOf = (layer: Layer | null) =>
		layer?.type === "loupe"
			? layer.source
			: layer?.type === "shape" && !isLine(layer)
				? layer.tail
				: undefined;
	// Where the loupe's source or the callout's tail is in the document.
	const spotOf = (layer: Layer) => {
		const local = localOf(layer);
		assert.ok(local);
		return toDocumentSpace(layer.transform, local);
	};

	test.each([
		["loupe", aimedLoupe()],
		["callout", aimedCallout()],
	])("keeps a %s aimed at its spot as a side moves its center", (_, layer) => {
		const right = { ...layer.transform, x: layer.transform.x + 30 };
		const wider = resizeLayerBox(layer, right, 260, 100);
		assert.deepEqual(localOf(wider), {
			x: 270,
			y: -100,
		});

		const turned: Layer = {
			...layer,
			transform: { ...layer.transform, rotation: Math.PI / 2 },
		};
		const down = { ...turned.transform, y: turned.transform.y + 30 };
		const resized = resizeLayerBox(turned, down, 260, 100);
		assert.ok(resized);
		assert.deepEqual(spotOf(resized), spotOf(turned));
	});

	test("keeps a source that a resize leaves at the center", () => {
		const loupe = aimedLoupe();
		const over = {
			...loupe.transform,
			x: loupe.transform.x + 300,
			y: loupe.transform.y - 100,
		};
		const resized = resizeLayerBox(loupe, over, 800, 400);
		assert.ok(resized?.type === "loupe");
		assert.deepEqual(resized.source, { x: 0, y: 0 });
	});

	test("leaves a source or tail that was never set", () => {
		const loupe = createLoupeLayer(area);
		const callout = createShapeLayer(
			"callout",
			{ ...area, rotation: 0 },
			{ color: "#000000", strokeWidth: 4 },
		);
		const wider = { ...loupe.transform, x: loupe.transform.x + 30 };
		const resizedLoupe = resizeLayerBox(loupe, wider, 260, 100);
		assert.ok(resizedLoupe?.type === "loupe");
		assert.equal(resizedLoupe.source, undefined);
		const resizedCallout = resizeLayerBox(callout, wider, 260, 100);
		assert.ok(resizedCallout);
		assert.equal(localOf(resizedCallout), undefined);
	});

	test("doesn't walk the spot away over many small resizes", () => {
		const aimed = aimedLoupe();
		const start: Layer = {
			...aimed,
			transform: { ...aimed.transform, rotation: 0.52 },
		};
		let layer: Layer = start;
		const dragRightSide = (width: number) => {
			const center = toDocumentSpace(layer.transform, {
				x: (width - (layer as LoupeLayer).width) / 2,
				y: 0,
			});
			const transform = { ...layer.transform, ...center };
			layer = resizeLayerBox(layer, transform, width, 100) ?? layer;
		};
		for (let step = 1; step <= 100; step++) {
			dragRightSide(200 + step / 7);
			const held = spotOf(layer);
			assert.ok(Math.abs(held.x - spotOf(start).x) < 0.01);
			assert.ok(Math.abs(held.y - spotOf(start).y) < 0.01);
			dragRightSide(200);
			assert.deepEqual(localOf(layer), localOf(start));
		}
	});

	test("takes a line's width as its length, and turns it", () => {
		const turned = { ...moved, rotation: 1 };
		const line = resizeLayerBox(arrow(), turned, 250, 30) as ShapeLayer;
		assert.equal(line.shape === "arrow" && line.length, 250);
		assert.equal(line.transform.rotation, 1);
	});

	test("resizes a text layer's wrap column to fixed mode and clamps to 1.5x fontSize", () => {
		const text = createTextLayer(landscape(), "Hello world");
		const resized = resizeLayerBox(text, moved, 500, 120) as TextLayer;
		assert.ok(resized);
		assert.deepEqual(resized.transform, moved);
		assert.equal(resized.maxWidth, 500);
		assert.equal(resized.widthMode, "fixed");

		// Clamps narrow widths to fontSize * 1.5 (240 * 1.5 = 360).
		const clamped = resizeLayerBox(text, moved, 40, 120) as TextLayer;
		assert.ok(clamped);
		assert.equal(clamped.maxWidth, text.fontSize * 1.5);
		assert.equal(clamped.widthMode, "fixed");

		// Calling again on an already-fixed layer with identical width and transform is null.
		assert.equal(resizeLayerBox(resized, moved, 500, 80), null);
		// Transitioning an auto layer to fixed at its existing maxWidth and transform still commits.
		const pinnedAtSameWidth = resizeLayerBox(
			text,
			text.transform,
			text.maxWidth,
			120,
		) as TextLayer;
		assert.ok(pinnedAtSameWidth);
		assert.equal(pinnedAtSameWidth.widthMode, "fixed");
		assert.equal(pinnedAtSameWidth.maxWidth, text.maxWidth);
	});

	test("is null for no change, an empty box, or a layer without a box", () => {
		const shape = rectangle();
		assert.equal(resizeLayerBox(shape, shape.transform, 200, 100), null);
		assert.equal(resizeLayerBox(shape, moved, 0, 100), null);
		const text = createTextLayer(landscape(), "text");
		assert.equal(resizeLayerBox(text, moved, 0, 100), null);
		assert.equal(resizeLayerBox(text, moved, 200, 0), null);
		const photo = landscape().layers[0];
		assert.equal(resizeLayerBox(photo, moved, 200, 100), null);
		const drawing = createDrawingLayer({
			type: "pen",
			color: "#FF3B30",
			width: 10,
			points: [0, 0, 50, 50],
		});
		assert.equal(resizeLayerBox(drawing, moved, 200, 100), null);
	});
});

describe("canStretch and legacy resizable text compatibility", () => {
	test("allows free stretch only for non-sticker image layers while keeping legacy stretched text readable", () => {
		const doc = landscape();
		const photo = doc.layers[0] as ImageLayer;
		const sticker: ImageLayer = {
			...photo,
			id: "s1",
			locked: false,
			sticker: true,
		};
		const text = createTextLayer(doc, "caption");
		const legacyStretchedText: TextLayer = { ...text, resizable: true };

		assert.equal(canStretch(photo), true);
		assert.equal(canStretch(sticker), false);
		assert.equal(canStretch(text), false);
		assert.equal(canStretch(legacyStretchedText), false);
		assert.equal(canStretch(rectangle()), false);

		assert.equal(isLayer(legacyStretchedText), true);
	});
});

describe("transformLayerAbout", () => {
	const half: GroupTransformChange = {
		pivot: { x: 0, y: 0 },
		dx: 10,
		dy: 0,
		scale: 0.5,
		rotation: 0,
	};

	test("resizes a shape's or a box redaction's box, keeping its stroke and scale", () => {
		const shape = transformLayerAbout(rectangle(), half) as ShapeLayer;
		assert.deepEqual(shape.transform, {
			x: 260,
			y: 150,
			scaleX: 1,
			scaleY: 1,
			rotation: 0,
		});
		assert.equal(shape.shape === "rectangle" && shape.width, 100);
		assert.equal(shape.shape === "rectangle" && shape.height, 50);
		assert.equal(shape.strokeWidth, 12);

		const line = transformLayerAbout(arrow(), half) as ShapeLayer;
		assert.equal(line.shape === "arrow" && line.length, 200);
		assert.equal(line.strokeWidth, 12);
		assert.equal(line.transform.scaleX, 1);
		assert.equal(line.transform.rotation, Math.PI / 4);

		const curvedArrow = createShapeLayer(
			"arrow",
			{ x: 500, y: 300, rotation: 0, width: 400, height: 0 },
			{ color: "#FF3B30", strokeWidth: 12, routing: "curved", bend: -80 },
		);
		const scaledCurved = transformLayerAbout(curvedArrow, half) as ShapeLayer;
		assert.equal(scaledCurved.shape === "arrow" && scaledCurved.length, 200);
		assert.equal(scaledCurved.shape === "arrow" && scaledCurved.bend, -40);

		const redaction = transformLayerAbout(
			createRedactionBox(
				{ x: 0, y: 0, width: 40, height: 20 },
				{ type: "solid", color: "#000000" },
			),
			half,
		) as RedactionBox;
		assert.equal(redaction.width, 20);
		assert.equal(redaction.height, 10);
		assert.equal(redaction.transform.scaleY, 1);
	});

	test("scales a drawing or text", () => {
		const drawing = transformLayerAbout(
			createDrawingLayer({
				type: "pen",
				color: "#FF3B30",
				width: 10,
				points: [0, 0, 100, 0],
			}),
			half,
		);
		assert.equal(drawing.transform.scaleX, 0.5);
		const text = transformLayerAbout(
			createTextLayer(landscape(), "text"),
			half,
		);
		assert.equal(text.transform.scaleY, 0.5);
	});

	const box = createRedactionBox(
		{ x: 0, y: 0, width: 40, height: 20 },
		{ type: "solid", color: "#000000" },
	);
	const redactions: Record<RedactionLayer["shape"], RedactionLayer> = {
		box,
		strokes: createRedactionStrokes(
			{ type: "pen", width: 20, points: [0, 0, 40, 0] },
			box.effect,
		),
		mask: { ...box, shape: "mask", mask: "mask.png" },
	};
	const effects = [
		["blur", (radius: number): RedactionEffect => ({ type: "blur", radius })],
		[
			"pixelate",
			(size: number): RedactionEffect => ({ type: "pixelate", size }),
		],
	] as const;

	test.each(
		(["box", "strokes", "mask"] as const).flatMap((shape) =>
			effects.map(([name, of]) => [shape, name, of] as const),
		),
	)("a %s's %s grows with what it hides, and never shrinks", (shape, _, of) => {
		const effectAfter = (...scales: number[]) =>
			scales.reduce<Layer>(
				(layer, scale) => transformLayerAbout(layer, { ...half, scale }),
				{ ...redactions[shape], effect: of(8) },
			) as RedactionLayer;
		assert.deepEqual(effectAfter(4).effect, of(32));
		assert.deepEqual(effectAfter(0.5).effect, of(8));
		assert.deepEqual(effectAfter(4, 0.5).effect, of(32));
		assert.deepEqual(effectAfter(1).effect, of(8));
	});

	test("leaves a solid redaction's color alone", () => {
		const scaled = transformLayerAbout(box, { ...half, scale: 4 });
		assert.equal(scaled.type === "redaction" && scaled.effect, box.effect);
	});

	test("returns the same layer when nothing changes", () => {
		const shape = rectangle();
		assert.equal(
			transformLayerAbout(shape, { ...half, dx: 0, scale: 1 }),
			shape,
		);
	});
});

describe("setLayerControl", () => {
	test("promotes a straight line to curved on non-zero bend and preserves elbow routing", () => {
		const straight = arrow();
		const bent = setLayerControl(straight, { x: 15, y: -48 }) as ShapeLayer;
		assert.ok(bent && bent.shape === "arrow");
		assert.equal(bent.routing, "curved");
		assert.equal(bent.bend, -48);

		// Snapping back to 0 clears bend cleanly.
		const flattened = setLayerControl(bent, { x: 0, y: 0 }) as ShapeLayer;
		assert.ok(flattened && flattened.shape === "arrow");
		assert.equal("bend" in flattened, false);
		// No-op returns null.
		assert.equal(setLayerControl(flattened, { x: 0, y: 0 }), null);

		// Elbow keeps routing = "elbow" when bent.
		const elbow = createShapeLayer(
			"line",
			{ x: 0, y: 0, rotation: 0, width: 200, height: 0 },
			{ color: "#FF3B30", strokeWidth: 8, routing: "elbow", bend: -40 },
		);
		const adjusted = setLayerControl(elbow, { x: 0, y: 65 }) as ShapeLayer;
		assert.ok(adjusted && adjusted.shape === "line");
		assert.equal(adjusted.routing, "elbow");
		assert.equal(adjusted.bend, 65);

		// Attached side to side, its run moves across the canvas and not the line.
		const attached = createShapeLayer(
			"line",
			{ x: 0, y: 0, rotation: Math.PI / 4, width: 400, height: 0 },
			{
				color: "#FF3B30",
				strokeWidth: 8,
				routing: "elbow",
				startBinding: { layerId: "a", anchor: "right" },
			},
		);
		const pulled = setLayerControl(attached, {
			x: 50 * Math.SQRT1_2,
			y: -50 * Math.SQRT1_2,
		}) as ShapeLayer;
		assert.equal(pulled.shape === "line" && pulled.bend, 50);

		// With one corner there's nothing to pull.
		const cornered = createShapeLayer(
			"line",
			{ x: 0, y: 0, rotation: Math.PI / 4, width: 400, height: 0 },
			{
				color: "#FF3B30",
				strokeWidth: 8,
				routing: "elbow",
				startBinding: { layerId: "a", anchor: "right" },
				endBinding: { layerId: "b", anchor: "top" },
			},
		);
		assert.equal(setLayerControl(cornered, { x: 0, y: 65 }), null);

		// Non-line/non-callout layers without control handles return null.
		assert.equal(setLayerControl(rectangle(), { x: 10, y: 10 }), null);

		// Callout updates its 2D tail tip, holds it on a resize, and scales it on
		// a group transform.
		const callout = createShapeLayer(
			"callout",
			{ x: 500, y: 300, rotation: 0, width: 200, height: 120 },
			{ color: "#18191A", strokeWidth: 8 },
		);
		const movedTail = setLayerControl(callout, {
			x: 160.25,
			y: -95.5,
		}) as ShapeLayer;
		assert.ok(movedTail && movedTail.shape === "callout");
		assert.deepEqual(movedTail.tail, { x: 160.25, y: -95.5 });
		assert.equal(setLayerControl(movedTail, { x: 160.25, y: -95.5 }), null);

		const resizedCallout = resizeLayerBox(
			movedTail,
			movedTail.transform,
			400,
			240,
		) as ShapeLayer;
		assert.ok(resizedCallout && resizedCallout.shape === "callout");
		assert.deepEqual(resizedCallout.tail, { x: 160.25, y: -95.5 });

		const groupScaledCallout = transformLayerAbout(movedTail, {
			pivot: { x: 500, y: 300 },
			dx: 0,
			dy: 0,
			scale: 0.5,
			rotation: 0,
		}) as ShapeLayer;
		assert.ok(groupScaledCallout && groupScaledCallout.shape === "callout");
		assert.deepEqual(groupScaledCallout.tail, { x: 80.13, y: -47.75 });
	});
});

describe("moveLayerTransform", () => {
	const aimedLoupe = () =>
		createLoupeLayer(
			{ x: 400, y: 200, width: 200, height: 160 },
			{ source: { x: -180, y: 60 } },
		);
	const aimedCallout = () =>
		createShapeLayer(
			"callout",
			{ x: 500, y: 280, rotation: 0, width: 200, height: 120 },
			{ ...style, tail: { x: -150, y: 95 } },
		);

	test("holds an aimed loupe source and callout tail on their document spots when rotated or scaled", () => {
		for (const start of [aimedLoupe(), aimedCallout()]) {
			const pointBefore =
				start.type === "loupe"
					? start.source
					: start.shape === "callout"
						? start.tail
						: undefined;
			assert.ok(pointBefore);
			const spotBefore = toDocumentSpace(start.transform, pointBefore);

			const variants = [
				{ ...start.transform, rotation: Math.PI / 2 },
				{ ...start.transform, rotation: -0.73 },
				{ ...start.transform, scaleX: 1.75, scaleY: 1.75 },
				{
					x: start.transform.x + 42,
					y: start.transform.y - 28,
					scaleX: 1.6,
					scaleY: 1.6,
					rotation: 0.85,
				},
				// Negative scale (flipped transform) still holds the spot.
				{
					...start.transform,
					scaleX: -1.5,
					scaleY: 1.5,
					rotation: 0.4,
				},
			];

			for (const nextTransform of variants) {
				const moved = moveLayerTransform(start, nextTransform);
				const pointAfter =
					moved.type === "loupe"
						? moved.source
						: moved.type === "shape" && moved.shape === "callout"
							? moved.tail
							: undefined;
				assert.ok(pointAfter);
				const spotAfter = toDocumentSpace(moved.transform, pointAfter);
				assert.ok(Math.abs(spotAfter.x - spotBefore.x) <= 0.02);
				assert.ok(Math.abs(spotAfter.y - spotBefore.y) <= 0.02);
			}
		}
	});

	test("keeps an aimed spot stored even when scaling or moving puts the box center over it", () => {
		const loupe = aimedLoupe();
		assert.ok(loupe.source);
		const spot = toDocumentSpace(loupe.transform, loupe.source);
		const centered = moveLayerTransform(
			loupe,
			{ ...loupe.transform, x: spot.x, y: spot.y, scaleX: 2, scaleY: 2 },
			{ x: 0, y: 0 },
		) as LoupeLayer;
		assert.deepEqual(centered.source, { x: 0, y: 0 });

		const callout = aimedCallout();
		assert.ok(callout.shape === "callout" && callout.tail);
		const tip = toDocumentSpace(callout.transform, callout.tail);
		const calloutOverTip = moveLayerTransform(callout, {
			...callout.transform,
			x: tip.x,
			y: tip.y,
			rotation: 0.5,
		}) as ShapeLayer;
		assert.ok(calloutOverTip.shape === "callout");
		assert.deepEqual(calloutOverTip.tail, { x: 0, y: 0 });
	});

	test("holds from the shifted spot when holdSpotOffset is given, even without net scale or rotation", () => {
		const loupe = aimedLoupe();
		assert.ok(loupe.source);
		const spotBefore = toDocumentSpace(loupe.transform, loupe.source);
		// 1-finger drag (+50, -20) then 2-finger pinch/pan to (+70, +10), scale 1.5, rot 0.4
		const shifted = moveLayerTransform(
			loupe,
			{
				x: loupe.transform.x + 70,
				y: loupe.transform.y + 10,
				scaleX: 1.5,
				scaleY: 1.5,
				rotation: 0.4,
			},
			{ x: 50, y: -20 },
		) as LoupeLayer;
		assert.ok(shifted.source);
		const spotAfter = toDocumentSpace(shifted.transform, shifted.source);
		assert.ok(Math.abs(spotAfter.x - (spotBefore.x + 50)) <= 0.02);
		assert.ok(Math.abs(spotAfter.y - (spotBefore.y - 20)) <= 0.02);

		// Pure 2-finger pan with zero scale/rotation still holds the spot.
		const twoFingerPan = moveLayerTransform(
			loupe,
			{ ...loupe.transform, x: loupe.transform.x + 60 },
			{ x: 0, y: 0 },
		) as LoupeLayer;
		assert.ok(twoFingerPan.source);
		const panSpot = toDocumentSpace(
			twoFingerPan.transform,
			twoFingerPan.source,
		);
		assert.ok(Math.abs(panSpot.x - spotBefore.x) <= 0.02);
		assert.ok(Math.abs(panSpot.y - spotBefore.y) <= 0.02);

		// Returning to the starting transform after a non-zero holdSpotOffset still saves the moved spot.
		const returned = moveLayerTransform(
			loupe,
			{ ...loupe.transform },
			{ x: 50, y: 0 },
		) as LoupeLayer;
		assert.notEqual(returned, loupe);
		assert.deepEqual(returned.source, {
			x: loupe.source.x + 50,
			y: loupe.source.y,
		});
	});

	test("leaves pure drag, unaimed loupe, default-tail callout, and no-op unchanged", () => {
		const loupe = aimedLoupe();
		const dragged = moveLayerTransform(loupe, {
			...loupe.transform,
			x: loupe.transform.x + 80,
			y: loupe.transform.y - 30,
		}) as LoupeLayer;
		assert.deepEqual(dragged.source, loupe.source);
		assert.equal(moveLayerTransform(loupe, { ...loupe.transform }), loupe);
		assert.equal(
			moveLayerTransform(loupe, { ...loupe.transform }, { x: 0, y: 0 }),
			loupe,
		);

		const unaimed = createLoupeLayer({
			x: 400,
			y: 200,
			width: 200,
			height: 160,
		});
		const turnedUnaimed = moveLayerTransform(unaimed, {
			...unaimed.transform,
			scaleX: 1.5,
			scaleY: 1.5,
			rotation: 0.7,
		}) as LoupeLayer;
		assert.equal(turnedUnaimed.source, undefined);

		const defaultCallout = createShapeLayer(
			"callout",
			{ x: 500, y: 280, rotation: 0, width: 200, height: 120 },
			style,
		);
		const turnedDefault = moveLayerTransform(defaultCallout, {
			...defaultCallout.transform,
			scaleX: 1.4,
			scaleY: 1.4,
			rotation: 0.6,
		}) as ShapeLayer;
		assert.ok(turnedDefault.shape === "callout");
		assert.equal(turnedDefault.tail, undefined);
	});
});

describe("reorderLayer", () => {
	// The photo plus text layers named a, b, c, bottom to top.
	const stack = (): EditorDocument["layers"] => {
		const document = landscape();
		return [
			...document.layers,
			...["a", "b", "c"].map((id) => ({
				...createTextLayer(document, id),
				id,
			})),
		];
	};
	const ids = (layers: EditorDocument["layers"]) =>
		layers.map((layer) => layer.id);

	test("moves a layer up or down the stack", () => {
		assert.deepEqual(ids(reorderLayer(stack(), "a", 3)), [
			"photo",
			"b",
			"c",
			"a",
		]);
		assert.deepEqual(ids(reorderLayer(stack(), "c", 1)), [
			"photo",
			"c",
			"a",
			"b",
		]);
	});

	test("moves the photo like any layer", () => {
		assert.deepEqual(ids(reorderLayer(stack(), "b", 0)), [
			"b",
			"photo",
			"a",
			"c",
		]);
		assert.deepEqual(ids(reorderLayer(stack(), "photo", 2)), [
			"a",
			"b",
			"photo",
			"c",
		]);
	});

	test("clamps past either end", () => {
		assert.deepEqual(ids(reorderLayer(stack(), "c", -5)), [
			"c",
			"photo",
			"a",
			"b",
		]);
		assert.deepEqual(ids(reorderLayer(stack(), "a", 99)), [
			"photo",
			"b",
			"c",
			"a",
		]);
	});

	test("returns the same array when nothing moves", () => {
		const layers = stack();
		assert.equal(reorderLayer(layers, "b", 2), layers);
		assert.equal(reorderLayer(layers, "missing", 1), layers);
	});

	test("never mutates the input", () => {
		const layers = stack();
		const before = [...layers];
		reorderLayer(layers, "a", 3);
		assert.deepEqual(layers, before);
	});
});

describe("sharedStyle", () => {
	const canvas = { width: 1500, height: 1000 };
	const mark = (color: string, width = 10) =>
		createDrawingLayer({
			type: "pen",
			color,
			width,
			points: [0, 0, 50, 50],
		});
	const box = (effect: RedactionEffect) =>
		createRedactionBox({ x: 0, y: 0, width: 10, height: 10 }, effect);
	const blur: RedactionEffect = { type: "blur", radius: 20 };

	test("gives the color, effect, width, font, and align every unlocked layer shares", () => {
		const text = { ...createTextLayer(landscape(), "hi"), color: "#FF3B30" };
		assert.deepEqual(
			sharedStyle(
				[
					mark("#FF3B30"),
					{ ...rectangle(), strokeWidth: 8 },
					text,
					box(blur),
					box(blur),
				],
				canvas,
			),
			{
				color: "#FF3B30",
				effect: blur,
				width: 1,
				font: text.font,
				align: text.align,
			},
		);
	});

	test("is null where they differ, ignoring locked layers", () => {
		const locked = { ...mark("#000000"), locked: true };
		assert.deepEqual(
			sharedStyle(
				[
					mark("#FF3B30"),
					mark("#34C759", 35),
					locked,
					box(blur),
					box({ type: "solid", color: "#000000" }),
				],
				canvas,
			),
			{
				color: null,
				effect: null,
				width: null,
				font: undefined,
				align: undefined,
			},
		);
		assert.deepEqual(sharedStyle([mark("#FF3B30"), locked], canvas), {
			color: "#FF3B30",
			effect: undefined,
			width: 1,
			font: undefined,
			align: undefined,
		});
	});

	test("is undefined where no layer has one", () => {
		const text = createTextLayer(landscape(), "hi");
		assert.deepEqual(sharedStyle([box(blur), text], canvas), {
			color: text.color,
			effect: blur,
			width: undefined,
			font: text.font,
			align: text.align,
		});
	});

	test("reports shared or mixed font and alignment across multi-selected text layers", () => {
		const doc = landscape();
		const first = createTextLayer(doc, "One", { font: "sans", align: "left" });
		const second = createTextLayer(doc, "Two", { font: "sans", align: "left" });
		const mixed = createTextLayer(doc, "Three", {
			font: "serif",
			align: "right",
		});
		const lockedMixed = { ...mixed, id: "locked-text", locked: true };

		assert.deepEqual(sharedStyle([first, second, lockedMixed], canvas), {
			color: "#FFFFFF",
			effect: undefined,
			width: undefined,
			font: "sans",
			align: "left",
		});

		assert.deepEqual(sharedStyle([first, mixed], canvas), {
			color: "#FFFFFF",
			effect: undefined,
			width: undefined,
			font: null,
			align: null,
		});
	});

	test("takes each stroke's nearest size for its own tip and the layer's scale", () => {
		const pen = (width: number) => mark("#FF3B30", width).strokes[0];
		const highlight = {
			type: "pen" as const,
			color: "#FFD60A",
			width: 20,
			tip: "marker" as const,
			points: [0, 0, 50, 50],
		};
		const twoTips = {
			...mark("#FF3B30"),
			strokes: [pen(10), highlight],
			transform: { ...identityTransform, scaleX: 2, scaleY: 2 },
		};
		const shape = (strokeWidth: number) => ({ ...rectangle(), strokeWidth });
		assert.equal(sharedStyle([twoTips, shape(13)], canvas).width, 2);
		assert.equal(sharedStyle([twoTips, mark("#FF3B30", 21)], canvas).width, 2);
		assert.equal(sharedStyle([twoTips, shape(9)], canvas).width, null);
		assert.equal(
			sharedStyle([{ ...twoTips, strokes: [pen(10), pen(30)] }], canvas).width,
			null,
		);
	});
});

describe("isLayer's opacity", () => {
	const box = createRedactionBox(
		{ x: 0, y: 0, width: 40, height: 20 },
		{ type: "solid", color: "#000000" },
	);

	test("accepts a fade from 0 to 1, or none", () => {
		for (const opacity of [0, 0.5, 1, undefined]) {
			assert.equal(isLayer({ ...rectangle(), opacity }), true, `${opacity}`);
		}
	});

	test("rejects a fade out of range or not a number", () => {
		for (const opacity of [-0.1, 1.1, Number.NaN, "0.5"]) {
			assert.equal(isLayer({ ...rectangle(), opacity }), false, `${opacity}`);
		}
	});

	test("rejects any fade on a redaction", () => {
		assert.equal(isLayer(box), true);
		assert.equal(isLayer({ ...box, opacity: 1 }), false);
	});
});

describe("blend helpers and isLayer's blend", () => {
	const doc = landscape();
	const photo = doc.layers[0] as ImageLayer;
	const shape = rectangle();
	const text = createTextLayer(doc, "Hi");
	const drawing = createDrawingLayer({
		type: "pen",
		color: "#FF3B30",
		width: 8,
		points: [0, 0, 20, 10],
	});

	test("recognizes supported modes and layer types", () => {
		for (const mode of nonNormalBlendModes) {
			assert.equal(isNonNormalBlendMode(mode), true, mode);
			assert.equal(isLayerBlendMode(mode), true, mode);
		}
		assert.equal(isLayerBlendMode("normal"), true);
		assert.equal(isNonNormalBlendMode("normal"), false);
		assert.equal(isNonNormalBlendMode("colorDodge"), false);
		assert.equal(isLayerBlendMode("colorDodge"), false);
		for (const type of ["image", "shape", "text", "drawing"]) {
			assert.equal(supportsBlendMode(type), true, type);
		}
		for (const type of ["redaction", "spotlight", "loupe", "other"]) {
			assert.equal(supportsBlendMode(type), false, type);
		}
	});

	test("accepts valid blends on supporting layers and rejects invalid or unsupported ones", () => {
		for (const layer of [photo, shape, text, drawing]) {
			assert.equal(isLayer({ ...layer, blend: "screen" }), true, layer.type);
			assert.equal(isLayer({ ...layer, blend: "softLight" }), true, layer.type);
			assert.equal(isLayer(layer), true, layer.type);
			assert.equal(isLayer({ ...layer, blend: "normal" }), false, layer.type);
			assert.equal(
				isLayer({ ...layer, blend: "colorDodge" }),
				false,
				layer.type,
			);
			assert.equal(isLayer({ ...layer, blend: 3 }), false, layer.type);
			assert.equal(layerBlendMode({ ...layer, blend: "screen" }), "screen");
			assert.equal(layerBlendMode({ ...layer, blend: "normal" }), "normal");
			assert.equal(layerBlendMode({ ...layer, blend: "colorDodge" }), "normal");
		}
		const redaction = createRedactionBox(
			{ x: 0, y: 0, width: 40, height: 20 },
			{ type: "solid", color: "#000000" },
		);
		const spotlight = createSpotlightLayer({
			x: 100,
			y: 100,
			width: 200,
			height: 150,
		});
		const loupe = createLoupeLayer({ x: 100, y: 100, width: 120, height: 120 });
		for (const layer of [redaction, spotlight, loupe]) {
			assert.equal(isLayer(layer), true, layer.type);
			assert.equal(isLayer({ ...layer, blend: "multiply" }), false, layer.type);
			assert.equal(layerBlendMode(layer), "normal", layer.type);
		}
	});
});

describe("isLayer name and isImageLayer flippedY", () => {
	test("accepts optional name and rejects non-string names", () => {
		const shape = rectangle();
		assert.equal(isLayer(shape), true);
		assert.equal(isLayer({ ...shape, name: "Banner" }), true);
		assert.equal(isLayer({ ...shape, name: 123 }), false);
		assert.equal(isLayer({ ...shape, name: null }), false);
	});

	test("accepts legacy images without flippedY and validates boolean flippedY", () => {
		const photo = landscape().layers[0] as ImageLayer;
		assert.equal(isImageLayer(photo), true);
		assert.equal(isImageLayer({ ...photo, flippedY: true }), true);
		assert.equal(isImageLayer({ ...photo, flippedY: false }), true);
		assert.equal(isImageLayer({ ...photo, flippedY: "yes" }), false);
	});
});

describe("flipLayer and isFlippableLayer", () => {
	test("reports flippable layer kinds exhaustively", () => {
		const doc = landscape();
		const photo = doc.layers[0];
		const text = createTextLayer(doc, "Hi");
		const draw = createDrawingLayer({
			type: "pen",
			color: "#FF3B30",
			width: 8,
			points: [0, 0, 20, 10],
		});
		const redact = createRedactionBox(
			{ x: 0, y: 0, width: 40, height: 20 },
			{ type: "solid", color: "#000000" },
		);
		const spotlight = createSpotlightLayer({
			x: 100,
			y: 100,
			width: 200,
			height: 150,
		});
		const loupe = createLoupeLayer({ x: 100, y: 100, width: 120, height: 120 });

		assert.equal(isFlippableLayer(photo), true);
		assert.equal(isFlippableLayer(rectangle()), true);
		assert.equal(isFlippableLayer(draw), true);
		assert.equal(isFlippableLayer(redact), true);
		assert.equal(isFlippableLayer(text), false);
		assert.equal(isFlippableLayer(spotlight), false);
		assert.equal(isFlippableLayer(loupe), false);
		assert.equal(flipLayer(text, "horizontal"), text);
		assert.equal(flipLayer(spotlight, "vertical"), spotlight);
		assert.equal(flipLayer(loupe, "horizontal"), loupe);
	});

	test("toggles image flipped (H) and flippedY (V, omitting false)", () => {
		const photo = landscape().layers[0] as ImageLayer;
		const h = flipLayer(photo, "horizontal") as ImageLayer;
		assert.equal(h.flipped, true);
		assert.equal(h.flippedY, undefined);

		const v = flipLayer(photo, "vertical") as ImageLayer;
		assert.equal(v.flipped, false);
		assert.equal(v.flippedY, true);

		const vBack = flipLayer(v, "vertical") as ImageLayer;
		assert.equal(vBack.flippedY, undefined);
		assert.equal("flippedY" in vBack, false);
	});

	test("mirrors callout tail and line/arrow tips, bend, and rotation", () => {
		const callout = createShapeLayer(
			"callout",
			{ x: 400, y: 300, rotation: 0, width: 200, height: 100 },
			{ ...style, tail: { x: -40, y: 80 } },
		);
		const calloutH = flipLayer(callout, "horizontal") as ShapeLayer;
		assert.deepEqual(calloutH.shape === "callout" && calloutH.tail, {
			x: 40,
			y: 80,
		});
		const calloutV = flipLayer(callout, "vertical") as ShapeLayer;
		assert.deepEqual(calloutV.shape === "callout" && calloutV.tail, {
			x: -40,
			y: -80,
		});

		const curvedArrow = createShapeLayer(
			"arrow",
			{ x: 500, y: 300, rotation: Math.PI / 4, width: 400, height: 0 },
			{ ...style, routing: "curved", bend: -60 },
		);
		const arrowH = flipLayer(curvedArrow, "horizontal") as ShapeLayer;
		assert.equal(arrowH.shape === "arrow" && arrowH.startTip, "arrow");
		assert.equal(arrowH.shape === "arrow" && arrowH.endTip, "none");
		assert.equal(arrowH.shape === "arrow" && arrowH.bend, -60);
		assert.ok(Math.abs(arrowH.transform.rotation + Math.PI / 4) < 1e-9);
		// Flipping twice restores the exact original arrow.
		assert.deepEqual(flipLayer(arrowH, "horizontal"), curvedArrow);

		const arrowV = flipLayer(curvedArrow, "vertical") as ShapeLayer;
		assert.equal(arrowV.shape === "arrow" && arrowV.startTip, undefined);
		assert.equal(arrowV.shape === "arrow" && arrowV.endTip, undefined);
		assert.equal(arrowV.shape === "arrow" && arrowV.bend, 60);
		assert.ok(Math.abs(arrowV.transform.rotation + Math.PI / 4) < 1e-9);
		assert.deepEqual(flipLayer(arrowV, "vertical"), curvedArrow);
	});

	test("flips vertically asymmetric shapes (triangle, odd polygon/star) cleanly", () => {
		const tri = createShapeLayer(
			"triangle",
			{ x: 200, y: 200, rotation: 0, width: 100, height: 100 },
			style,
		);
		const triV = flipLayer(tri, "vertical");
		assert.ok(Math.abs(Math.abs(triV.transform.rotation) - Math.PI) < 1e-9);
		assert.equal(flipLayer(triV, "vertical").transform.rotation, 0);

		const star5 = createShapeLayer(
			"star",
			{ x: 200, y: 200, rotation: 0, width: 100, height: 100 },
			{ ...style, points: 5 },
		);
		const starV = flipLayer(star5, "vertical");
		assert.ok(Math.abs(Math.abs(starV.transform.rotation) - Math.PI) < 1e-9);
	});

	test("mirrors drawing and redaction strokes along H and V", () => {
		const draw = createDrawingLayer({
			type: "pen",
			color: "#FF3B30",
			width: 10,
			points: [-20, -10, 20, 10],
		});
		const drawH = flipLayer(draw, "horizontal");
		assert.deepEqual(
			drawH.type === "drawing" && drawH.strokes[0].points,
			[20, -10, -20, 10],
		);
		const drawV = flipLayer(draw, "vertical");
		assert.deepEqual(
			drawV.type === "drawing" && drawV.strokes[0].points,
			[-20, 10, 20, -10],
		);
		const mirrored = mirrorLayer({
			...draw,
			transform: { ...draw.transform, rotation: 0.3 },
		});
		assert.ok(mirrored.type === "drawing");
		assert.deepEqual(mirrored.strokes[0].points, [20, -10, -20, 10]);
		assert.equal(mirrored.transform.rotation, 0.3);

		const strokes = createRedactionStrokes(
			{ type: "pen", width: 10, points: [-15, -5, 15, 5] },
			{ type: "solid", color: "#000000" },
		);
		const redactV = flipLayer(strokes, "vertical");
		assert.deepEqual(
			redactV.type === "redaction" &&
				redactV.shape === "strokes" &&
				redactV.strokes[0].points,
			[-15, 5, 15, -5],
		);
	});
});

describe("the lowest layer that shows beside the canvas", () => {
	const area = { x: 10, y: 10, width: 50, height: 50 };
	const photo = landscape().layers[0];
	const text = createTextLayer(landscape(), "M", {
		color: "#000000",
		backgroundColor: null,
	});
	const layers: Record<Layer["type"], [layer: Layer, beside: boolean][]> = {
		image: [
			[photo, false],
			[{ ...photo, locked: false }, true],
		],
		spotlight: [[createSpotlightLayer(area), false]],
		redaction: [
			[createRedactionBox(area, { type: "blur", radius: 12 }) as Layer, false],
		],
		text: [[text, true]],
		drawing: [
			[
				createDrawingLayer({
					type: "pen",
					color: "#000000",
					width: 4,
					points: [0, 0, 9, 9],
				}),
				true,
			],
		],
		shape: [
			[rectangle(), true],
			[{ ...rectangle(), locked: true }, true],
			[arrow(), true],
		],
		loupe: [[createLoupeLayer(area), true]],
	};

	test.each(Object.entries(layers))("counts a layer of type %s", (_, kinds) => {
		for (const [layer, beside] of kinds) {
			assert.equal(firstBesideCanvas([layer]), beside ? 0 : 1);
			assert.equal(firstBesideCanvas([photo, layer]), beside ? 1 : 2);
			assert.equal(firstBesideCanvas([{ ...layer, hidden: true }]), 1);
		}
	});
});
