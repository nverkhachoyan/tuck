/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { GRADIENT_PRESETS } from "../../../document/background";
import {
	createBlankDocument,
	createDocumentFromImage,
	type EditorDocument,
	hasEdits,
} from "../../../document/document";
import {
	documentFraming,
	framingAnchor,
	framingsEqual,
	reframeDocument,
} from "../../../document/framing";
import {
	type Point,
	type Transform,
	toDocumentSpace,
	toLayerSpace,
} from "../../../document/geometry";
import {
	createDrawingLayer,
	type DrawingLayer,
} from "../../../layers/drawing/drawing";
import { createLoupeLayer, type LoupeLayer } from "../../../layers/loupe/loupe";
import { createRedactionBox } from "../../../layers/redaction/redaction";
import {
	defaultLayerBox,
	lineEndpoints,
} from "../../../layers/shape/connectorBindings";
import { createShapeLayer, type LineShape } from "../../../layers/shape/shape";
import { createTextLayer } from "../../../layers/text/text";
import {
	boxWithRatio,
	type CropState,
	cropAngle,
	cropFraming,
	cropPixels,
	cropSpaceLine,
	cropSpacePoint,
	cropSpaceTransform,
	cropsEqual,
	cropViewBounds,
	flipCrop,
	isBoxOnPhoto,
	pickRatio,
	resetCrop,
	rotateLeft,
	sizeCrop,
	startCrop,
	straightenTo,
} from "../cropGeometry";

const near = (actual: number, expected: number, tolerance = 1e-9) =>
	assert.ok(
		Math.abs(actual - expected) < tolerance,
		`expected ${actual} to be ${expected}`,
	);

const photo = { width: 4000, height: 3000 };
const landscape = () =>
	createDocumentFromImage("file:///photo.jpg", 4000, 3000, true);

// Applies a finished crop the way the crop tool's Done does.
function applyCrop(document: EditorDocument, state: CropState) {
	const framing = cropFraming(state, photo, 1, document.background);
	return reframeDocument(document, framing, false);
}

describe("cropping a photo that was shrunk on its canvas", () => {
	test("keeps the photo's scale, so its blur hides as much", () => {
		const original = landscape();
		const [image] = original.layers;
		const scale = 0.25;
		const small: EditorDocument = {
			...original,
			layers: [
				{
					...image,
					transform: { ...image.transform, scaleX: scale, scaleY: scale },
				},
				createRedactionBox(
					{ x: 1900, y: 1400, width: 200, height: 200 },
					{ type: "blur", radius: 8 },
				),
			],
		};
		const start = startCrop(small);
		const state = pickRatio(start, 1, null).crop;
		const cropped = reframeDocument(
			small,
			cropFraming(state, photo, scale, small.background),
			false,
		);
		const [photoAfter, blur] = cropped.layers;
		assert.equal(cropped.width, 3000);
		assert.equal(photoAfter.transform.scaleX, scale);
		assert.equal(blur.transform.scaleX, 1);
		assert.deepEqual(blur.type === "redaction" && blur.effect, {
			type: "blur",
			radius: 8,
		});
	});

	test("previews the blur enlarged as much as the photo", () => {
		const placement = {
			transform: { x: 500, y: 500, scaleX: 0.25, scaleY: 0.25, rotation: 0 },
			flipped: false,
			headerHeight: 0,
		};
		const { scaleX } = cropSpaceTransform(
			{ x: 500, y: 500, scaleX: 1, scaleY: 1, rotation: 0 },
			placement,
			resetCrop(photo),
			true,
		);
		assert.equal(scaleX, 4);
	});
});

describe("startCrop", () => {
	test("starts a new document at the whole photo", () => {
		assert.deepEqual(startCrop(landscape()), resetCrop(photo));
	});

	test("reproduces a crop that was applied", () => {
		const state: CropState = {
			...rotateLeft(resetCrop(photo)),
			box: { x: -1000, y: -1500, width: 2000, height: 2500 },
		};
		assert.deepEqual(startCrop(applyCrop(landscape(), state)), state);
	});

	test("starts a canvas without a photo at the whole canvas", () => {
		const canvas = { width: 1080, height: 1920 };
		const document = createBlankDocument(1080, 1920, null);
		assert.deepEqual(startCrop(document), resetCrop(canvas));

		// Turned, the canvas stands in afresh: nothing is left to remember.
		document.layers.push(createTextLayer(document, "HI"));
		const framing = cropFraming(
			rotateLeft(startCrop(document)),
			canvas,
			1,
			null,
		);
		const turned = reframeDocument(document, framing, false);
		assert.equal(turned.width, 1920);
		assert.equal(turned.height, 1080);
		assert.deepEqual(
			startCrop(turned),
			resetCrop({ width: 1920, height: 1080 }),
		);
	});
});

describe("cropPixels", () => {
	test("measures the box in canvas pixels on a scaled photo", () => {
		const state = {
			...resetCrop(photo),
			box: { x: -1000, y: -500, width: 2000, height: 1000 },
		};
		assert.deepEqual(cropPixels(state, photo, 0.5), {
			x: 500,
			y: 500,
			width: 1000,
			height: 500,
		});
	});
});

describe("cropFraming", () => {
	test("leaves an untouched crop as the original photo", () => {
		const document = landscape();
		const framing = cropFraming(startCrop(document), photo, 1, null);
		assert.ok(framingsEqual(framing, documentFraming(document)));
	});

	test("sizes the canvas to the box, with the photo placed under it", () => {
		const framing = cropFraming(
			{
				...resetCrop(photo),
				box: { x: 0, y: -1500, width: 2000, height: 1000 },
			},
			photo,
			1,
			null,
		);
		assert.equal(framing.width, 2000);
		assert.equal(framing.height, 1000);
		assert.equal(framing.transform.x, 0);
		assert.equal(framing.transform.y, 1500);
	});

	test.each([
		["no flip", {}],
		["a vertical flip", { flippedY: true }],
		["both flips", { flipped: true, flippedY: true }],
	])("keeps %s through a crop, with a redaction over its spot", (_, flips) => {
		const document = landscape();
		Object.assign(document.layers[0], flips);
		const redaction = createRedactionBox(
			{ x: 800, y: 400, width: 400, height: 200 },
			{ type: "solid", color: "#000000" },
		);
		document.layers.push(redaction);
		const anchor = framingAnchor(document);
		const { crop } = pickRatio(startCrop(document), 1, null);
		const cropped = reframeDocument(
			document,
			cropFraming(crop, anchor, 1, null),
			false,
		);
		assert.equal(cropped.width, 3000);
		const kept = documentFraming(cropped);
		assert.equal(kept.flipped, anchor.flipped);
		assert.equal(kept.flippedY, anchor.flippedY);
		const { x, y } = cropped.layers[1].transform;
		assert.deepEqual([x, y], [500, 500]);

		const shown = cropSpaceTransform(redaction.transform, anchor, crop, true);
		assert.deepEqual([shown.x, shown.y], [-1000, -1000]);
	});

	test("rounds a crop on the photo inward to whole pixels", () => {
		const framing = cropFraming(
			{
				...resetCrop(photo),
				box: { x: -1999.6, y: -1500, width: 3999.2, height: 3000 },
			},
			photo,
			1,
			null,
		);
		// From 0.4 to 3999.6 in the photo's pixels: 1 to 3999.
		assert.equal(framing.width, 3998);
		assert.equal(framing.transform.x, 1999);
	});

	test("rounds a canvas reaching past the photo to the nearest pixel", () => {
		const framing = cropFraming(
			{
				...resetCrop(photo),
				box: { x: -2000, y: -1800.4, width: 4000, height: 3600.8 },
			},
			photo,
			1,
			"#FFFFFF",
		);
		// Each edge rounds on its own: from -300.4 to 3300.4 is -300 to 3300.
		assert.equal(framing.height, 3600);
		assert.equal(framing.transform.y, 1800);
		assert.equal(framing.background, "#FFFFFF");
	});
});

describe("rotateLeft and flipCrop", () => {
	test("four turns, or two flips, come back to where they started", () => {
		const start: CropState = {
			...resetCrop(photo),
			straighten: 0.1,
			box: { x: -300, y: -200, width: 500, height: 400 },
		};
		let turned = start;
		for (let i = 0; i < 4; i++) turned = rotateLeft(turned);
		assert.deepEqual(turned, start);
		assert.deepEqual(flipCrop(flipCrop(start)), start);
	});

	test("a turn left takes the top-left corner to the bottom-left", () => {
		const document = applyCrop(landscape(), rotateLeft(resetCrop(photo)));
		assert.equal(document.width, 3000);
		assert.equal(document.height, 4000);
		assert.deepEqual(documentFraming(document).transform, {
			x: 1500,
			y: 2000,
			scaleX: 1,
			scaleY: 1,
			rotation: -Math.PI / 2,
		});
	});

	test("turning and flipping back leaves no edit", () => {
		let state = resetCrop(photo);
		for (let i = 0; i < 4; i++) state = rotateLeft(state);
		// Flipped, a turn left is a turn right.
		state = rotateLeft(flipCrop(rotateLeft(flipCrop(state))));
		assert.equal(hasEdits(applyCrop(landscape(), state)), false);
	});
});

describe("straightenTo", () => {
	test("shrinks a box on the photo to keep it there", () => {
		const start = resetCrop(photo);
		const straightened = straightenTo(start, 0.1, photo);
		assert.ok(straightened.box.width < photo.width);
		assert.ok(isBoxOnPhoto(straightened.box, photo, cropAngle(straightened)));
		// Only just: any bigger and a corner would come off.
		const bigger = {
			...straightened.box,
			width: straightened.box.width * 1.01,
		};
		assert.ok(!isBoxOnPhoto(bigger, photo, cropAngle(straightened), 0));
	});

	test("comes back exactly to where the dial was grabbed", () => {
		const start = straightenTo(resetCrop(photo), 0.1, photo);
		const there = straightenTo(start, -0.3, photo);
		assert.ok(cropsEqual(straightenTo(start, 0.1, photo), start));
		assert.ok(there.box.width < start.box.width);
	});

	test("turns an expanded canvas without shrinking it", () => {
		const start: CropState = {
			...resetCrop(photo),
			box: { x: -2000, y: -2000, width: 4000, height: 4000 },
		};
		const straightened = straightenTo(start, 0.2, photo);
		near(straightened.box.width, 4000);
		near(straightened.box.height, 4000);
	});
});

describe("boxWithRatio", () => {
	test("is the largest box of the ratio inside, centered", () => {
		assert.deepEqual(boxWithRatio(resetCrop(photo).box, 1), {
			x: -1500,
			y: -1500,
			width: 3000,
			height: 3000,
		});
		const wide = boxWithRatio(resetCrop(photo).box, 16 / 9);
		assert.equal(wide.width, 4000);
		near(wide.height, 2250);
	});
});

describe("pickRatio", () => {
	test("fits each ratio in the box the first was picked in", () => {
		const start = resetCrop(photo);
		const square = pickRatio(start, 1, null);
		const tall = pickRatio(square.crop, 9 / 16, square);
		const original = pickRatio(tall.crop, 4 / 3, tall);
		assert.deepEqual(original.crop, start);
	});

	test("starts from the crop again once it's changed", () => {
		const square = pickRatio(resetCrop(photo), 1, null);
		const box = { x: 0, y: 0, width: 1000, height: 1000 };
		const wide = pickRatio({ ...square.crop, box }, 2, square);
		assert.equal(wide.crop.box.width, 1000);
		assert.deepEqual(wide.from, box);
	});
});

describe("cropViewBounds", () => {
	test("covers the turned photo and the box", () => {
		const turned = rotateLeft(resetCrop(photo));
		assert.deepEqual(cropViewBounds(turned, photo), {
			x: -1500,
			y: -2000,
			width: 3000,
			height: 4000,
		});
		const expanded = {
			...turned,
			box: { x: -1500, y: -2600, width: 3000, height: 4600 },
		};
		assert.equal(cropViewBounds(expanded, photo).y, -2600);
	});

	test("covers photo corners added by straightening", () => {
		const state = { ...resetCrop(photo), straighten: Math.PI / 4 };
		const bounds = cropViewBounds(state, photo);
		const side = (photo.width + photo.height) / Math.sqrt(2);
		near(bounds.x, -side / 2);
		near(bounds.y, -side / 2);
		near(bounds.width, side);
		near(bounds.height, side);
	});
});

describe("sizeCrop", () => {
	const whole = { width: 4000, height: 3000 };
	const typed = (
		state: CropState,
		size: { width?: number; height?: number },
		{ scale = 1, current = whole, ratio = null as number | null } = {},
	) => {
		const next = sizeCrop(state, size, { photo, scale, current, ratio });
		const { x, y, width, height } = cropPixels(next, photo, scale);
		return { x: x + 0, y: y + 0, width, height };
	};

	test("sizes the canvas to exactly what's typed, about the middle", () => {
		assert.deepEqual(typed(resetCrop(photo), { width: 1000 }), {
			x: 1500,
			y: 0,
			width: 1000,
			height: 3000,
		});
		const scaled = { scale: 0.37, current: { width: 1480, height: 1110 } };
		const { width, height } = typed(resetCrop(photo), { width: 333 }, scaled);
		assert.deepEqual([width, height], [333, 1110]);
	});

	test("keeps a chosen ratio", () => {
		const { width, height } = typed(
			resetCrop(photo),
			{ height: 900 },
			{ ratio: 4 / 3 },
		);
		assert.deepEqual([width, height], [1200, 900]);
	});

	test("stays on the photo while it fits, and grows past it evenly", () => {
		const corner: CropState = {
			...resetCrop(photo),
			box: { x: -2000, y: -1500, width: 500, height: 500 },
		};
		const current = { width: 500, height: 500 };
		assert.equal(typed(corner, { width: 1000 }, { current }).x, 0);
		assert.deepEqual(typed(resetCrop(photo), { width: 5000 }), {
			x: -500,
			y: 0,
			width: 5000,
			height: 3000,
		});
	});

	test("keeps to the canvas's limits", () => {
		assert.equal(typed(resetCrop(photo), { width: 1 }).width, 16);
		assert.equal(typed(resetCrop(photo), { width: 99999 }).width, 8192);
		const square = typed(resetCrop(photo), { width: 9000 }, { ratio: 1 });
		assert.deepEqual([square.width, square.height], [5000, 5000]);
	});
});

describe("cropFraming's background", () => {
	test("keeps a gradient when the box reaches past the photo", () => {
		const screenshot = { width: 800, height: 600 };
		const past = {
			...resetCrop(screenshot),
			box: { x: -500, y: -400, width: 1000, height: 800 },
		};
		const ocean = GRADIENT_PRESETS[3].background;
		const framing = cropFraming(past, screenshot, 1, ocean);
		assert.deepEqual(framing.background, ocean);
		assert.equal(framing.width, 1000);
		assert.equal(framing.height, 800);
	});
});

describe("cropSpaceTransform", () => {
	const at = (x: number, y: number, scale: number, rotation = 0) => ({
		x,
		y,
		scaleX: scale,
		scaleY: scale,
		rotation,
	});
	const anchor = {
		transform: at(500, 400, 0.5),
		flipped: false,
		headerHeight: 0,
	};
	const crop = startCrop(createDocumentFromImage("photo", 1000, 800, true));

	test("puts a layer in the photo's pixels, from its middle", () => {
		assert.deepEqual(
			cropSpaceTransform(at(600, 450, 0.25), anchor, crop, true),
			at(200, 100, 0.5),
		);
	});
});

// A loupe, itself turned and scaled, magnifying a detail of a 1000×600 photo
// that sits at (-300, -100) from the photo's middle.
function documentWithLoupe(): EditorDocument {
	const document = createDocumentFromImage("photo", 1000, 600, true);
	const loupe = createLoupeLayer({ x: 500, y: 300, width: 200, height: 120 });
	loupe.transform = {
		...loupe.transform,
		scaleX: 1.5,
		scaleY: 1.5,
		rotation: 0.4,
	};
	loupe.source = toLayerSpace(loupe.transform, { x: 200, y: 200 });
	document.layers.push(loupe);
	return document;
}

// Where the photo draws the detail: it mirrors in its own space.
const detailOn = (transform: Transform, flipped: boolean): Point =>
	toDocumentSpace(transform, { x: flipped ? 300 : -300, y: -100 });

describe("a loupe's source under the crop", () => {
	const document = documentWithLoupe();
	const anchor = framingAnchor(document);
	const loupe = document.layers[1] as LoupeLayer;
	const size = { width: 1000, height: 600 };
	const start = startCrop(document);
	const straightened = straightenTo(start, 0.2, size);
	const crops: [string, CropState][] = [
		[
			"moved and trimmed",
			{ ...start, box: { x: -420, y: -250, width: 600, height: 400 } },
		],
		["flipped", flipCrop(start)],
		["turned a quarter", rotateLeft(start)],
		["straightened", straightened],
		["straightened, turned and flipped", flipCrop(rotateLeft(straightened))],
	];

	for (const [name, crop] of crops) {
		for (const turnLayers of [true, false]) {
			test(`stays on its detail, ${name}, turn layers ${turnLayers}`, () => {
				const applied = reframeDocument(
					document,
					cropFraming(crop, size, 1, document.background),
					turnLayers,
				);
				const [photoAfter, loupeAfter] = applied.layers;
				const after = loupeAfter as LoupeLayer;
				assert.ok(after.source);
				const spot = toDocumentSpace(after.transform, after.source);
				const detail = detailOn(photoAfter.transform, crop.flipped);
				// The saved source is rounded to hundredths of a layer unit.
				near(spot.x, detail.x, 0.02);
				near(spot.y, detail.y, 0.02);

				const shown = toDocumentSpace(
					cropSpaceTransform(loupe.transform, anchor, crop, turnLayers),
					cropSpacePoint(
						loupe.source as Point,
						loupe.transform,
						anchor,
						crop,
						turnLayers,
					),
				);
				const centered = {
					x: 0,
					y: 0,
					scaleX: 1,
					scaleY: 1,
					rotation: cropAngle(crop),
				};
				const inCrop = detailOn(centered, crop.flipped);
				near(shown.x, inCrop.x);
				near(shown.y, inCrop.y);
			});
		}
	}
});

describe("a line in the crop preview", () => {
	const start = resetCrop(photo);
	const document = landscape();
	const anchor = framingAnchor(document);
	const target = createTextLayer(document, "HERE");
	target.transform = { ...target.transform, x: 800, y: 600 };
	const arrow = createShapeLayer(
		"arrow",
		{ x: 2500, y: 2000, width: 900, height: 0, rotation: 0.5 },
		{
			color: "#FF0000",
			strokeWidth: 12,
			routing: "curved",
			bend: 200,
			label: "Here",
			startTip: "bar",
			startBinding: { layerId: target.id, anchor: "right" },
		},
	) as LineShape;
	document.layers.push(target, arrow);
	const box = { halfWidth: 150, halfHeight: 40 };
	const boxOf = (layer: (typeof document.layers)[number]) =>
		layer.type === "text" ? box : defaultLayerBox(layer);

	const crops: [string, CropState][] = [
		["flipped", flipCrop(start)],
		["turned a quarter", rotateLeft(start)],
		["straightened", straightenTo(start, 0.2, photo)],
		["turned and flipped", flipCrop(rotateLeft(start))],
	];

	for (const [name, crop] of crops) {
		for (const turnLayers of [true, false]) {
			test(`is as saved, ${name}, turn layers ${turnLayers}`, () => {
				const applied = reframeDocument(
					document,
					cropFraming(crop, photo, 1, document.background),
					turnLayers,
					boxOf,
				);
				const saved = applied.layers[2] as LineShape;
				const shown = cropSpaceLine(
					arrow,
					anchor,
					crop,
					{ transform: target.transform, box, turn: turnLayers },
					null,
				);
				assert.deepEqual(
					[shown.startBinding, shown.endBinding],
					[saved.startBinding, saved.endBinding],
				);
				assert.deepEqual(
					[shown.startTip, shown.endTip],
					[saved.startTip, saved.endTip],
				);
				assert.equal(shown.bend, saved.bend);
				near(shown.length, saved.length, 1e-6);
				const photoInCrop = {
					x: 0,
					y: 0,
					scaleX: 1,
					scaleY: 1,
					rotation: cropAngle(crop),
				};
				for (const end of ["start", "end"] as const) {
					const onSaved = toLayerSpace(
						applied.layers[0].transform,
						lineEndpoints(saved)[end],
					);
					const onShown = toLayerSpace(photoInCrop, lineEndpoints(shown)[end]);
					near(onShown.x, onSaved.x, 1e-6);
					near(onShown.y, onSaved.y, 1e-6);
				}
			});
		}
	}
});

describe("a drawing in the crop preview", () => {
	const start = resetCrop(photo);
	const document = landscape();
	const anchor = framingAnchor(document);
	const unrotated = createDrawingLayer({
		type: "pen",
		color: "#FF3B30",
		width: 14,
		points: [600, 400, 950, 520, 860, 440, 950, 520, 850, 560],
	});
	const rotated: DrawingLayer = {
		...createDrawingLayer({
			type: "pen",
			tip: "ink",
			color: "#0A84FF",
			width: 20,
			points: [1100, 800, 1500, 950, 1300, 1100],
		}),
		transform: {
			...unrotated.transform,
			x: 1300,
			y: 950,
			rotation: 0.4,
		},
	};
	document.layers.push(unrotated, rotated);

	const straightened = straightenTo(start, 0.2, photo);
	const crops: [string, CropState][] = [
		["flipped", flipCrop(start)],
		["turned a quarter", rotateLeft(start)],
		["straightened", straightened],
		["turned and flipped", flipCrop(rotateLeft(start))],
		["straightened, turned and flipped", flipCrop(rotateLeft(straightened))],
	];

	for (const [name, crop] of crops) {
		for (const turnLayers of [true, false]) {
			test(`matches saved document, ${name}, turn layers ${turnLayers}`, () => {
				const applied = reframeDocument(
					document,
					cropFraming(crop, photo, 1, document.background),
					turnLayers,
				);
				const photoInCrop = {
					x: 0,
					y: 0,
					scaleX: 1,
					scaleY: 1,
					rotation: cropAngle(crop),
				};
				const mirrorX = crop.flipped !== anchor.flipped ? -1 : 1;

				for (const index of [1, 2]) {
					const before = document.layers[index] as DrawingLayer;
					const saved = applied.layers[index] as DrawingLayer;
					const shownTransform = cropSpaceTransform(
						before.transform,
						anchor,
						crop,
						turnLayers,
						true,
					);
					near(shownTransform.rotation, saved.transform.rotation, 1e-6);

					const beforePoints = before.strokes[0].points;
					const savedPoints = saved.strokes[0].points;
					for (let i = 0; i < beforePoints.length; i += 2) {
						// Live CropCanvas applies `shownTransform` followed by `{ scaleX: mirrorX }`.
						const shownInCrop = toDocumentSpace(shownTransform, {
							x: beforePoints[i] * mirrorX,
							y: beforePoints[i + 1],
						});
						const savedInDoc = toDocumentSpace(saved.transform, {
							x: savedPoints[i],
							y: savedPoints[i + 1],
						});
						const onShown = toLayerSpace(photoInCrop, shownInCrop);
						const onSaved = toLayerSpace(
							applied.layers[0].transform,
							savedInDoc,
						);
						near(onShown.x, onSaved.x, 1e-6);
						near(onShown.y, onSaved.y, 1e-6);
					}
				}
			});
		}
	}
});
