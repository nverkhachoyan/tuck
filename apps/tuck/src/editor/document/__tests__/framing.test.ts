/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	createDrawingLayer,
	type DrawingLayer,
	type Stroke,
} from "../../layers/drawing/drawing";
import {
	createImageLayer,
	createStickerLayer,
	type ImageLayer,
} from "../../layers/image/image";
import { flipLayer, type Layer } from "../../layers/layer";
import { createLoupeLayer, type LoupeLayer } from "../../layers/loupe/loupe";
import {
	createMaskedRedaction,
	createRedactionBox,
	createRedactionStrokes,
	type RedactionEffect,
} from "../../layers/redaction/redaction";
import {
	connectorPortPoint,
	defaultLayerBox,
	lineEndpoints,
} from "../../layers/shape/connectorBindings";
import { elbowRouteInLayer, lineFrame } from "../../layers/shape/elbowRoute";
import {
	type BoxShape,
	type ConnectorAnchor,
	createShapeLayer,
	type LineShape,
	lineEndTip,
	lineStartTip,
	type ShapeStyle,
} from "../../layers/shape/shape";
import { lineMidpoint } from "../../layers/shape/shapeGeometry";
import { createTextLayer } from "../../layers/text/text";
import { GRADIENT_PRESETS } from "../background";
import {
	createBlankDocument,
	createDocumentFromImage,
	type EditorDocument,
} from "../document";
import { flipDocumentLayer, padCanvas, resizeCanvas } from "../documentEdits";
import {
	documentFraming,
	type Framing,
	followsFrame,
	framingAnchor,
	framingsEqual,
	mirrorsWithFrame,
	rebaseTransform,
	reframeDocument,
	targetImageLayer,
	turnsWithPhoto,
	visibleImageLayer,
} from "../framing";
import {
	normalizeAngle,
	type Point,
	type Transform,
	toDocumentSpace,
	toLayerSpace,
} from "../geometry";

const near = (actual: number, expected: number) =>
	assert.ok(
		Math.abs(actual - expected) < 1e-9,
		`expected ${actual} to be ${expected}`,
	);

// A 4000×3000 photo with text near its top-left corner, tilted a little.
function documentWithText(): EditorDocument {
	const document = createDocumentFromImage(
		"file:///photo.jpg",
		4000,
		3000,
		true,
	);
	const text = createTextLayer(document, "TOP TEXT");
	text.transform = { ...text.transform, x: 1000, y: 500, rotation: 0.2 };
	document.layers.push(text);
	return document;
}

const photoLayer = (document: EditorDocument) =>
	document.layers[0] as ImageLayer;
const text = (document: EditorDocument): Layer => document.layers[1];

// The whole canvas turned a quarter turn counterclockwise: what was at the
// top-left ends up at the bottom-left.
function turnLeft(document: EditorDocument): Framing {
	const framing = documentFraming(document);
	const { x, y, rotation } = framing.transform;
	return {
		...framing,
		width: document.height,
		height: document.width,
		transform: {
			...framing.transform,
			x: y,
			y: document.width - x,
			rotation: normalizeAngle(rotation - Math.PI / 2),
		},
	};
}

describe("reframeDocument", () => {
	test("crops by moving the photo, keeping text over the same spot", () => {
		const document = documentWithText();
		// The right half of the photo.
		const framing: Framing = {
			...documentFraming(document),
			width: 2000,
			transform: { ...photoLayer(document).transform, x: 0 },
		};
		const cropped = reframeDocument(document, framing, false);
		assert.equal(cropped.width, 2000);
		assert.equal(cropped.height, 3000);
		assert.equal(photoLayer(cropped).transform.x, 0);
		assert.equal(text(cropped).transform.x, -1000);
		assert.equal(text(cropped).transform.y, 500);
	});

	test("turns text's position with the photo, but keeps it level", () => {
		const document = documentWithText();
		const turned = reframeDocument(document, turnLeft(document), false);
		assert.equal(turned.width, 3000);
		assert.equal(turned.height, 4000);
		assert.deepEqual(text(turned).transform, {
			...text(document).transform,
			x: 500,
			y: 3000,
		});
	});

	test("turns text too when asked", () => {
		const document = documentWithText();
		const turned = reframeDocument(document, turnLeft(document), true);
		near(text(turned).transform.rotation, 0.2 - Math.PI / 2);
	});

	test("always turns a redaction with the photo, so it keeps covering", () => {
		const document = documentWithText();
		const box = createRedactionBox(
			{ x: 900, y: 450, width: 200, height: 100 },
			{ type: "solid", color: "#000000" },
		);
		document.layers.push(box);
		const turned = reframeDocument(document, turnLeft(document), false);
		near(turned.layers[2].transform.rotation, -Math.PI / 2);
		near(text(turned).transform.rotation, 0.2);
	});

	test("comes back exactly after four quarter turns", () => {
		for (const turnLayers of [false, true]) {
			const document = documentWithText();
			let turned = document;
			for (let i = 0; i < 4; i++) {
				turned = reframeDocument(turned, turnLeft(turned), turnLayers);
			}
			assert.deepEqual(turned.layers[0], document.layers[0]);
			// Text that turned along is only as exact as adding its angle up.
			const { rotation, ...rest } = text(turned).transform;
			near(rotation, 0.2);
			assert.deepEqual(
				{ ...text(turned), transform: { ...rest, rotation: 0.2 } },
				text(document),
			);
		}
	});

	test("flipping mirrors where text sits, but never its letters", () => {
		const document = documentWithText();
		const framing = { ...documentFraming(document), flipped: true };
		for (const turnLayers of [false, true]) {
			const flipped = reframeDocument(document, framing, turnLayers);
			const { transform } = text(flipped);
			assert.equal(photoLayer(flipped).flipped, true);
			assert.equal(transform.x, 3000);
			assert.equal(transform.y, 500);
			assert.ok(transform.scaleX > 0 && transform.scaleY > 0);
			near(transform.rotation, turnLayers ? -0.2 : 0.2);
		}
	});

	test("flips a redaction's shape with the photo, so it keeps covering", () => {
		const document = documentWithText();
		const solid: RedactionEffect = { type: "solid", color: "#000000" };
		document.layers = [
			document.layers[0],
			createRedactionStrokes(
				{ type: "pen", width: 20, points: [100, 100, 100, 300, 500, 300] },
				solid,
			),
			createMaskedRedaction(
				photoLayer(document),
				"file:///mask.png",
				{ x: 100, y: 100, width: 400, height: 200 },
				solid,
			),
		];
		const framing = { ...documentFraming(document), flipped: true };
		const flipped = reframeDocument(document, framing, false);
		const [, strokes, masked] = flipped.layers;
		assert.ok(strokes.type === "redaction" && strokes.shape === "strokes");
		assert.equal(strokes.transform.x, 3700);
		assert.deepEqual(
			strokes.strokes[0].points,
			[200, -100, 200, 100, -200, 100],
		);
		assert.ok(masked.type === "redaction" && masked.shape === "mask");
		assert.equal(masked.transform.x, 3700);
		assert.equal(masked.flipped, true);
	});

	test("turns and flips an unlocked photo with the frame, but no sticker", () => {
		const document = documentWithText();
		document.layers[0].locked = false;
		document.layers.push(
			createStickerLayer(document, "file:///s.png", 40, 30, false),
		);
		const turned = reframeDocument(document, turnLeft(document), false);
		near(turned.layers[0].transform.rotation, -Math.PI / 2);
		near(turned.layers[2].transform.rotation, 0);
		const framing = { ...documentFraming(document), flipped: true };
		const flipped = reframeDocument(document, framing, false);
		assert.equal((flipped.layers[0] as ImageLayer).flipped, true);
		assert.equal((flipped.layers[2] as ImageLayer).flipped, false);
	});

	test("scales text along with the photo", () => {
		const document = documentWithText();
		const photo = photoLayer(document).transform;
		const framing = {
			...documentFraming(document),
			width: 2000,
			height: 1500,
			transform: { ...photo, x: 1000, y: 750, scaleX: 0.5, scaleY: 0.5 },
		};
		const halved = reframeDocument(document, framing, false);
		const before = text(document).transform;
		assert.deepEqual(text(halved).transform, {
			...before,
			x: 500,
			y: 250,
			scaleX: before.scaleX / 2,
			scaleY: before.scaleY / 2,
		});
	});

	test("sets the canvas's background, leaving layers alone", () => {
		const document = documentWithText();
		document.layers[0].transform.rotation = 0.3;
		const framing = { ...documentFraming(document), background: "#FFFFFF" };
		const filled = reframeDocument(document, framing, true);
		assert.equal(filled.background, "#FFFFFF");
		assert.equal(filled.layers, document.layers);
	});
});

describe("framingAnchor", () => {
	test("is the lowest visible locked image, wherever it is in the stack", () => {
		const document = documentWithText();
		assert.equal(framingAnchor(document).layer, document.layers[0]);
		const reordered = { ...document, layers: document.layers.toReversed() };
		assert.equal(framingAnchor(reordered).layer, document.layers[0]);
	});

	test("passes over unlocked images: added photos follow the canvas", () => {
		const document = documentWithText();
		const added = createImageLayer(
			document,
			"file:///added.jpg",
			400,
			300,
			true,
		);
		document.layers.unshift(added);
		assert.equal(framingAnchor(document).layer, document.layers[1]);

		const blank = createBlankDocument(1080, 1080, "#FFFFFF");
		blank.layers.push(
			createImageLayer(blank, "file:///added.jpg", 400, 300, true),
		);
		assert.equal(framingAnchor(blank).layer, null);
		blank.layers[0].locked = true;
		assert.equal(framingAnchor(blank).layer, blank.layers[0]);
	});

	test("is the canvas once the photo is unlocked", () => {
		const document = documentWithText();
		document.layers[0].locked = false;
		assert.equal(framingAnchor(document).layer, null);
	});

	test("is the canvas, centered on itself, with no visible image", () => {
		const document = documentWithText();
		document.layers[0].hidden = true;
		assert.deepEqual(framingAnchor(document), {
			layer: null,
			width: 4000,
			height: 3000,
			headerHeight: 0,
			transform: { x: 2000, y: 1500, scaleX: 1, scaleY: 1, rotation: 0 },
			flipped: false,
		});
	});
});

describe("reframing a canvas without a photo", () => {
	function blankWithText(): EditorDocument {
		const document = createBlankDocument(1080, 1920, "#FFFFFF");
		const caption = createTextLayer(document, "CAPTION");
		caption.transform = { ...caption.transform, x: 540, y: 200 };
		document.layers.push(caption);
		return document;
	}

	test("crops the canvas, keeping text over the same spot", () => {
		const document = blankWithText();
		// The top half.
		const framing: Framing = {
			...documentFraming(document),
			height: 960,
		};
		const cropped = reframeDocument(document, framing, false);
		assert.equal(cropped.height, 960);
		assert.deepEqual(cropped.layers[0].transform, {
			...document.layers[0].transform,
			y: 200,
		});
	});

	test("moves an unlocked photo along like any layer", () => {
		const document = blankWithText();
		const added = createImageLayer(
			document,
			"file:///added.jpg",
			400,
			300,
			true,
		);
		document.layers.push(added);
		// The bottom half.
		const current = documentFraming(document);
		const framing: Framing = {
			...current,
			height: 960,
			transform: { ...current.transform, y: 0 },
		};
		const cropped = reframeDocument(document, framing, false);
		assert.deepEqual(cropped.layers[1].transform, {
			...added.transform,
			y: 0,
		});
	});

	test("turns text's position with the canvas", () => {
		const document = blankWithText();
		const turned = reframeDocument(document, turnLeft(document), false);
		assert.equal(turned.width, 1920);
		assert.equal(turned.height, 1080);
		assert.equal(turned.layers[0].transform.x, 200);
		assert.equal(turned.layers[0].transform.y, 540);
		// The next framing starts from the turned canvas.
		assert.deepEqual(documentFraming(turned).transform, {
			x: 960,
			y: 540,
			scaleX: 1,
			scaleY: 1,
			rotation: 0,
		});
	});
});

// A loupe at (600, 400) of a 1000×600 photo, magnifying (200, 200).
function documentWithLoupe(source?: Point): EditorDocument {
	const document = createDocumentFromImage("photo", 1000, 600, true);
	const loupe = createLoupeLayer(
		{ x: 500, y: 300, width: 200, height: 200 },
		{ source },
	);
	document.layers.push(loupe);
	return document;
}

const loupeOf = (document: EditorDocument) => document.layers[1] as LoupeLayer;

function sampled(document: EditorDocument): Point {
	const { transform, source } = loupeOf(document);
	assert.ok(source);
	return toDocumentSpace(transform, source);
}

describe("reframing a loupe", () => {
	const detail = { x: -400, y: -200 };
	const noBoxes = () => ({ halfWidth: 0, halfHeight: 0 });

	test("keeps its source on the detail when the photo flips either way", () => {
		const document = documentWithLoupe(detail);
		const photoId = photoLayer(document).id;
		for (const [axis, at] of [
			["horizontal", { x: 800, y: 200 }],
			["vertical", { x: 200, y: 400 }],
		] as const) {
			const flipped = flipDocumentLayer(document, photoId, axis, noBoxes);
			assert.deepEqual(sampled(flipped), at);
		}
	});

	test("finds the detail under a window bar, which stays on top", () => {
		const document = documentWithLoupe(detail);
		const photo = photoLayer(document);
		document.layers[0] = {
			...photo,
			chrome: { style: "browser", theme: "light" },
		};
		const { headerHeight, transform } = framingAnchor(document);
		assert.ok(headerHeight > 0);
		// The photo's own point under the source, mirrored about its middle.
		const local = { x: 200 - transform.x, y: 200 - transform.y };
		const flipped = flipDocumentLayer(document, photo.id, "vertical", noBoxes);
		const after = sampled(flipped);
		near(after.x, 200);
		assert.ok(
			Math.abs(
				after.y - (photoLayer(flipped).transform.y + headerHeight - local.y),
			) < 0.01,
		);
	});

	test("turns its source with the photo, whether or not it turns itself", () => {
		const document = documentWithLoupe(detail);
		for (const turnLayers of [true, false]) {
			const turned = reframeDocument(document, turnLeft(document), turnLayers);
			assert.deepEqual(sampled(turned), { x: 200, y: 800 });
		}
	});

	test("leaves its source as it was in a plain crop", () => {
		const document = documentWithLoupe({ x: -400.33, y: -199.67 });
		const cropped = reframeDocument(
			document,
			{
				...documentFraming(document),
				width: 700,
				transform: { ...photoLayer(document).transform, x: 376.1, y: 290.7 },
			},
			false,
		);
		assert.deepEqual(loupeOf(cropped).source, loupeOf(document).source);
	});

	test("leaves a lens that samples its own middle without a source", () => {
		const document = documentWithLoupe();
		const turned = reframeDocument(document, turnLeft(document), true);
		assert.ok(!("source" in loupeOf(turned)));
	});

	test("changes nothing when nothing moves", () => {
		const document = documentWithLoupe(detail);
		const same = reframeDocument(document, documentFraming(document), true);
		assert.equal(same.layers, document.layers);
	});
});

// A browser window over a 4000×3000 photo, so a vertical flip has a bar to stay
// clear of.
function windowDocument(flipped: boolean, rotation: number): EditorDocument {
	const document = createDocumentFromImage(
		"file:///photo.jpg",
		4000,
		3000,
		true,
	);
	const photo = photoLayer(document);
	document.layers[0] = {
		...photo,
		chrome: { style: "browser", theme: "light" },
		flipped,
		transform: { ...photo.transform, rotation },
	};
	return document;
}

// A spot of the canvas in the photo's own unmirrored pixels, from its middle.
function onPhoto(document: EditorDocument, point: Point): Point {
	const { transform, headerHeight, flipped, flippedY } =
		framingAnchor(document);
	const local = toLayerSpace(transform, point);
	const y = local.y - headerHeight / 2;
	return { x: flipped ? -local.x : local.x, y: flippedY ? -y : y };
}

const nearPoint = (actual: Point, expected: Point, tolerance = 1e-6) =>
	assert.ok(
		Math.hypot(actual.x - expected.x, actual.y - expected.y) < tolerance,
		`expected (${actual.x}, ${actual.y}) to be (${expected.x}, ${expected.y})`,
	);

function line(
	style: Partial<ShapeStyle> = {},
	placement = { x: 1200, y: 900, rotation: 0.4 },
): LineShape {
	return createShapeLayer(
		"arrow",
		{ ...placement, width: 900, height: 0 },
		{ color: "#FF0000", strokeWidth: 12, ...style },
	) as LineShape;
}

const callout = (tail?: { x: number; y: number }) =>
	createShapeLayer(
		"callout",
		{ x: 2600, y: 1000, width: 600, height: 300, rotation: 0 },
		{ color: "#FF0000", strokeWidth: 12, tail },
	) as BoxShape;

// The line's middle and an elbow's corners, on the canvas.
function waypoints(layer: LineShape): Point[] {
	const half = layer.length / 2;
	const frame = lineFrame(layer);
	const inLayer =
		layer.routing === "elbow"
			? elbowRouteInLayer(half, layer.strokeWidth, layer.bend ?? 0, frame)
					.points
			: [lineMidpoint(half, layer.strokeWidth, layer, frame)];
	return inLayer.map((point) => toDocumentSpace(layer.transform, point));
}

const tailTip = (layer: BoxShape) =>
	toDocumentSpace(
		layer.transform,
		layer.tail ?? { x: -layer.width * 0.21, y: layer.height / 2 + 72 },
	);

describe("reframing lines and callouts", () => {
	const lines: [string, LineShape][] = [
		["straight", line({ startTip: "dot", endTip: "arrow", label: "Here" })],
		["curved", line({ routing: "curved", bend: -180 })],
		["labelled curve", line({ routing: "curved", bend: 140, label: "Here" })],
		[
			"upside down",
			line(
				{ startTip: "dot", label: "Here" },
				{ x: 2000, y: 1500, rotation: 2.8 },
			),
		],
		["labelled elbow", line({ routing: "elbow", bend: 90, label: "Here" })],
		["elbow", line({ routing: "elbow", bend: 120 })],
		[
			"steep elbow",
			line(
				{ routing: "elbow", bend: -90 },
				{
					x: 3000,
					y: 2000,
					rotation: 2.1,
				},
			),
		],
		["hidden", { ...line(), hidden: true }],
		["locked", { ...line({ routing: "curved", bend: 60 }), locked: true }],
	];
	const callouts = [callout(), callout({ x: 420.5, y: -260 })];

	// Every way to move the photo, with and without turning the other layers.
	function* moves() {
		for (const [flippedFrom, rotation] of [
			[false, 0],
			[true, 0.1],
		] as const) {
			const document = windowDocument(flippedFrom, rotation);
			document.layers.push(...lines.map(([, layer]) => layer), ...callouts);
			const from = documentFraming(document);
			for (const flipped of [false, true]) {
				for (const flippedY of [false, true]) {
					for (const quarters of [0, 1, 2, 3]) {
						// -0.2 is how the crop tool mirrors a photo straightened by 0.1.
						for (const straighten of [0, 0.17, -0.2]) {
							for (const scale of [1, 0.5]) {
								for (const turnLayers of [false, true]) {
									const framing: Framing = {
										...from,
										flipped,
										flippedY,
										transform: {
											x: 1700,
											y: 1900,
											scaleX: scale,
											scaleY: scale,
											rotation: normalizeAngle(
												rotation + (quarters * Math.PI) / 2 + straighten,
											),
										},
									};
									// Whether level and upright stay so on the canvas.
									const mirrors =
										(flipped !== flippedFrom) !== flippedY ? -1 : 1;
									const turns =
										(framing.transform.rotation - mirrors * rotation) /
										(Math.PI / 2);
									yield {
										document,
										after: reframeDocument(document, framing, turnLayers),
										level: Math.abs(turns - Math.round(turns)) < 1e-9,
										name: JSON.stringify({ framing, turnLayers }),
									};
								}
							}
						}
					}
				}
			}
		}
	}

	test("keeps both ends of every line on their spots, each with its tip", () => {
		for (const { document, after, name } of moves()) {
			lines.forEach(([kind, was], index) => {
				const now = after.layers[index + 1] as LineShape;
				const message = `${kind} ${name}`;
				const reversed = lineStartTip(now) !== lineStartTip(was);
				const [start, end] = reversed
					? (["end", "start"] as const)
					: (["start", "end"] as const);
				const before = lineEndpoints(was);
				const moved = lineEndpoints(now);
				nearPoint(
					onPhoto(after, moved[start]),
					onPhoto(document, before.start),
				);
				nearPoint(onPhoto(after, moved[end]), onPhoto(document, before.end));
				assert.equal(
					lineStartTip(now),
					reversed ? lineEndTip(was.shape, was) : lineStartTip(was),
					message,
				);
				assert.equal(
					lineEndTip(now.shape, now),
					reversed ? lineStartTip(was) : lineEndTip(was.shape, was),
					message,
				);
				const labelReadsAlong = was.label && was.routing !== "elbow";
				const upright = (layer: LineShape) =>
					Math.cos(layer.transform.rotation) > -1e-6;
				if (labelReadsAlong && upright(was)) assert.ok(upright(now), message);
				// Reversed only when it would otherwise read upside down.
				if (reversed) {
					assert.ok(labelReadsAlong && upright(was), message);
					assert.ok(Math.cos(now.transform.rotation) > 1e-6, message);
				}
				near(now.length, was.length);
				assert.equal(now.label, was.label);
				assert.ok(now.transform.scaleX > 0 && now.transform.scaleY > 0);
			});
		}
	});

	test("mirrors and turns a curve and an elbow with the photo", () => {
		for (const { document, after, level, name } of moves()) {
			lines.forEach(([kind, was], index) => {
				// Tilted, an elbow is routed again, level on the canvas.
				if (!level && was.routing === "elbow") return;
				const now = after.layers[index + 1] as LineShape;
				const expected = waypoints(was).map((p) => onPhoto(document, p));
				const actual = waypoints(now).map((p) => onPhoto(after, p));
				assert.equal(actual.length, expected.length, `${kind} ${name}`);
				actual.forEach((point, i) => {
					assert.ok(
						Math.hypot(point.x - expected[i].x, point.y - expected[i].y) < 1e-6,
						`${kind} ${name}`,
					);
				});
			});
		}
	});

	test("keeps a callout's tail on its spot, its box unmirrored", () => {
		for (const { document, after } of moves()) {
			callouts.forEach((was, index) => {
				const now = after.layers[1 + lines.length + index] as BoxShape;
				const spot = onPhoto(document, tailTip(was));
				// The saved tail is rounded to hundredths of a layer unit.
				nearPoint(onPhoto(after, tailTip(now)), spot, 0.02);
				assert.ok(now.transform.scaleX > 0 && now.transform.scaleY > 0);
			});
		}
	});

	test("saves no tail for a callout that turns along with the photo", () => {
		const document = documentWithText();
		document.layers.push(callout());
		const turned = reframeDocument(document, turnLeft(document), true);
		assert.equal((turned.layers[2] as BoxShape).tail, undefined);
		const kept = reframeDocument(document, turnLeft(document), false);
		assert.ok((kept.layers[2] as BoxShape).tail);
	});

	test("only moves them for a crop, a resize, or padding", () => {
		const document = documentWithText();
		document.layers[0].transform.rotation = 0.3;
		const attached = line({
			routing: "elbow",
			bend: 40,
			endBinding: { layerId: document.layers[1].id, anchor: "right" },
		});
		document.layers.push(
			attached,
			line(),
			callout(),
			callout({ x: 5, y: 400 }),
		);
		const framing = documentFraming(document);
		const { x, y } = framing.transform;
		const edits = [
			reframeDocument(
				document,
				{
					...framing,
					width: 2000,
					transform: { ...framing.transform, x: x - 900.5, y: y + 3 },
				},
				false,
			),
			resizeCanvas(document, { width: 4500 }),
			padCanvas(document, 100),
		];
		for (const edited of edits) {
			const dx = photoLayer(edited).transform.x - x;
			const dy = photoLayer(edited).transform.y - y;
			document.layers.slice(1).forEach((was, index) => {
				const now = edited.layers[index + 1];
				const { transform } = now;
				near(transform.x, was.transform.x + dx);
				near(transform.y, was.transform.y + dy);
				assert.deepEqual(
					{
						...now,
						transform: {
							...transform,
							x: was.transform.x,
							y: was.transform.y,
						},
					},
					was,
				);
			});
		}
	});
});

describe("reframing a labelled line", () => {
	const level = { x: 1200, y: 900, rotation: 0 };

	function reframed(
		was: LineShape,
		change: (document: EditorDocument) => Partial<Framing>,
	) {
		const document = documentWithText();
		document.layers.push(was);
		const after = reframeDocument(
			document,
			{ ...documentFraming(document), ...change(document) },
			false,
		);
		return { document, after, now: after.layers[2] as LineShape };
	}

	const flipped = () => ({ flipped: true });
	const flippedY = () => ({ flippedY: true });
	const turnedBy = (angle: number) => (document: EditorDocument) => {
		const { transform } = documentFraming(document);
		return {
			transform: {
				...transform,
				rotation: normalizeAngle(transform.rotation + angle),
			},
		};
	};

	test("runs the other way through a flip, so it still reads upright", () => {
		for (const style of [
			{ label: "Here" },
			{ label: "Here", routing: "curved", bend: -180 },
		] as const) {
			const was = line(style);
			const { document, after, now } = reframed(was, flipped);
			near(now.transform.rotation, -was.transform.rotation);
			assert.equal(now.startTip, "arrow");
			assert.equal(now.endTip, "none");
			// The curve stays on the side it was, which is what a mirror leaves.
			assert.equal(now.bend, was.bend);
			nearPoint(
				onPhoto(after, lineEndpoints(now).start),
				onPhoto(document, lineEndpoints(was).end),
			);
			nearPoint(
				onPhoto(after, waypoints(now)[0]),
				onPhoto(document, waypoints(was)[0]),
			);
		}
	});

	test("swaps tips of its own, whichever the shape has by default", () => {
		const arrow = reframed(
			line({ label: "Here", startTip: "bar", endTip: "dot" }),
			flipped,
		).now;
		assert.equal(arrow.startTip, "dot");
		assert.equal(arrow.endTip, "bar");
		const plain = createShapeLayer(
			"line",
			{ ...level, width: 900, height: 0 },
			{ color: "#FF0000", strokeWidth: 12, label: "Here", startTip: "chevron" },
		) as LineShape;
		const { now } = reframed(plain, flipped);
		assert.equal(now.startTip, undefined);
		assert.equal(now.endTip, "chevron");
	});

	test("takes its bindings with it", () => {
		const target = documentWithText().layers[1];
		const port = connectorPortPoint(target, "right", defaultLayerBox);
		const free = line({ label: "Here" }, { x: 0, y: 0, rotation: 0 });
		const was: LineShape = {
			...free,
			transform: { ...free.transform, x: port.x + 450, y: port.y },
			startBinding: { layerId: target.id, anchor: "right" },
		};
		const document = documentWithText();
		document.layers[1] = target;
		document.layers.push(was);
		const after = reframeDocument(
			document,
			{ ...documentFraming(document), flipped: true },
			false,
		);
		const now = after.layers[2] as LineShape;
		assert.equal(now.startBinding, undefined);
		assert.deepEqual(now.endBinding, { layerId: target.id, anchor: "left" });
		nearPoint(
			lineEndpoints(now).end,
			connectorPortPoint(after.layers[1], "left", defaultLayerBox),
		);
	});

	test("turns over for half a turn, not a quarter", () => {
		const was = line({ label: "Here" }, level);
		for (const quarter of [-Math.PI / 2, Math.PI / 2]) {
			const turned = reframed(was, turnedBy(quarter));
			assert.equal(turned.now.startTip, was.startTip);
			near(turned.now.transform.rotation, quarter);
		}
		const half = reframed(was, turnedBy(Math.PI)).now;
		assert.equal(half.startTip, "arrow");
		near(half.transform.rotation, 0);
		// And one quarter turn at a time.
		const once = reframed(was, turnedBy(-Math.PI / 2)).after;
		const twice = reframeDocument(
			once,
			{ ...documentFraming(once), ...turnedBy(-Math.PI / 2)(once) },
			false,
		).layers[2] as LineShape;
		assert.equal(twice.startTip, "arrow");
		near(twice.transform.rotation, 0);
	});

	test("stays as it runs when a vertical mirror leaves it upright", () => {
		const was = line({ label: "Here" });
		const { now } = reframed(was, flippedY);
		assert.equal(now.startTip, was.startTip);
		near(now.transform.rotation, -was.transform.rotation);
		// Both mirrors at once are half a turn.
		const both = reframed(was, () => ({ flipped: true, flippedY: true })).now;
		assert.equal(both.startTip, "arrow");
		near(both.transform.rotation, was.transform.rotation);
	});

	test("leaves a label that was already upside down", () => {
		const was = line({ label: "Here" }, { ...level, rotation: 2.8 });
		const { now } = reframed(was, turnedBy(0.17));
		assert.equal(now.startTip, was.startTip);
		near(now.transform.rotation, 2.97);
	});

	test("never reverses an unlabelled line or an elbow", () => {
		for (const style of [
			{},
			{ label: "  " },
			{ label: "Here", routing: "elbow", bend: 120 },
		] as const) {
			const was = line(style);
			const { now } = reframed(was, flipped);
			assert.equal(now.startTip, was.startTip);
			assert.equal(now.endTip, was.endTip);
			near(now.transform.rotation, Math.PI - was.transform.rotation);
		}
	});
});

describe("reframing an attached line", () => {
	// A text measures differently from the estimate.
	const boxOf = (layer: Layer) =>
		layer.type === "text"
			? { halfWidth: 250, halfHeight: 60 }
			: defaultLayerBox(layer);

	function attached(
		anchor: ConnectorAnchor,
		target = documentWithText().layers[1],
	) {
		const document = documentWithText();
		document.layers[1] = target;
		const free = line({
			startBinding: { layerId: target.id, anchor },
		});
		const { end } = lineEndpoints(free);
		const start = connectorPortPoint(target, anchor, boxOf);
		document.layers.push({
			...free,
			length: Math.hypot(end.x - start.x, end.y - start.y),
			transform: {
				...free.transform,
				x: (start.x + end.x) / 2,
				y: (start.y + end.y) / 2,
				rotation: Math.atan2(end.y - start.y, end.x - start.x),
			},
		});
		return document;
	}

	// The side it's on after `change`, having checked it sits on that port.
	function sideAfter(
		document: EditorDocument,
		change: Partial<Framing> | Framing,
		turnLayers = false,
	) {
		const after = reframeDocument(
			document,
			{ ...documentFraming(document), ...change },
			turnLayers,
			boxOf,
		);
		const now = after.layers[2] as LineShape;
		const anchor = now.startBinding?.anchor as ConnectorAnchor;
		nearPoint(
			lineEndpoints(now).start,
			connectorPortPoint(after.layers[1], anchor, boxOf),
		);
		return anchor;
	}

	const straightened = (document: EditorDocument, angle: number) => {
		const { transform } = documentFraming(document);
		return { transform: { ...transform, rotation: angle } };
	};

	test("moves to the side that now faces the same part of the photo", () => {
		for (const turnLayers of [false, true]) {
			const document = attached("right");
			assert.equal(sideAfter(document, { flipped: true }, turnLayers), "left");
			assert.equal(
				sideAfter(document, { flippedY: true }, turnLayers),
				"right",
			);
			assert.equal(
				sideAfter(document, straightened(document, 0.15), turnLayers),
				"right",
			);
			assert.equal(
				sideAfter(document, turnLeft(document), turnLayers),
				turnLayers ? "right" : "top",
			);
		}
	});

	test("stays at the center of one attached there", () => {
		const document = attached("center");
		assert.equal(sideAfter(document, { flipped: true }), "center");
		assert.equal(sideAfter(document, turnLeft(document)), "center");
	});

	test("finds the side on a shape and on a photo that mirrors itself", () => {
		const box = createShapeLayer(
			"rectangle",
			{ x: 1000, y: 500, width: 500, height: 200, rotation: 0 },
			{ color: "#FF0000", strokeWidth: 12 },
		);
		assert.equal(sideAfter(attached("left", box), { flipped: true }), "right");
		const document = documentWithText();
		const placed = createImageLayer(document, "file:///b.jpg", 400, 300, true);
		assert.equal(
			sideAfter(attached("left", placed), { flipped: true }),
			"right",
		);
	});

	test("doesn't jump to an estimated box while its side stays the same", () => {
		const document = attached("right");
		const after = reframeDocument(
			document,
			{ ...documentFraming(document), ...straightened(document, 0.15) },
			false,
		);
		const now = after.layers[2] as LineShape;
		nearPoint(
			lineEndpoints(now).start,
			connectorPortPoint(after.layers[1], "right", boxOf),
		);
	});

	test("mirrors an attached elbow's route, across either axis", () => {
		const target = documentWithText().layers[1];
		target.transform.rotation = 0;
		for (const change of [{ flipped: true }, { flippedY: true }]) {
			const document = attached("right", target);
			document.layers[2] = {
				...(document.layers[2] as LineShape),
				routing: "elbow",
				bend: 700,
			};
			// Turned along, the target stays symmetric about the mirror.
			const after = reframeDocument(
				document,
				{ ...documentFraming(document), ...change },
				true,
				boxOf,
			);
			const was = waypoints(document.layers[2] as LineShape);
			const now = waypoints(after.layers[2] as LineShape);
			assert.equal(now.length, was.length);
			now.forEach((point, i) => {
				nearPoint(onPhoto(after, point), onPhoto(document, was[i]));
			});
		}
	});
});

describe("rebaseTransform", () => {
	test("leaves a layer alone when the photo doesn't move", () => {
		const photo = { transform: photoLayer(documentWithText()).transform };
		const placement = { ...photo, flipped: false, headerHeight: 0 };
		const transform: Transform = {
			x: 12,
			y: 34,
			scaleX: 2,
			scaleY: 2,
			rotation: 0.5,
		};
		assert.deepEqual(
			rebaseTransform(transform, placement, placement, true),
			transform,
		);
	});
});

describe("framingsEqual", () => {
	test("notices any change", () => {
		const framing = documentFraming(documentWithText());
		assert.ok(framingsEqual(framing, { ...framing }));
		assert.ok(!framingsEqual(framing, { ...framing, width: 1 }));
		assert.ok(!framingsEqual(framing, { ...framing, flipped: true }));
		assert.ok(!framingsEqual(framing, { ...framing, background: "#000000" }));
		assert.ok(
			!framingsEqual(framing, {
				...framing,
				transform: { ...framing.transform, rotation: 1 },
			}),
		);
	});
});

describe("targetImageLayer", () => {
	test("prefers a selected visible image layer", () => {
		const document = documentWithText();
		const sticker = createImageLayer(
			document,
			"file:///sticker.png",
			200,
			200,
			false,
		);
		document.layers.push(sticker);
		assert.equal(targetImageLayer(document, sticker), sticker);
	});

	test("ignores a selected sticker image layer and keeps the photo anchor", () => {
		const document = documentWithText();
		const sticker = {
			...createImageLayer(document, "file:///sticker.png", 200, 200, false),
			sticker: true,
		};
		document.layers.push(sticker);
		assert.equal(targetImageLayer(document, sticker), photoLayer(document));
	});

	test("ignores a selected hidden image layer", () => {
		const document = documentWithText();
		const sticker = {
			...createImageLayer(document, "file:///sticker.png", 200, 200, false),
			hidden: true,
		};
		document.layers.push(sticker);
		assert.equal(targetImageLayer(document, sticker), photoLayer(document));
	});

	test("falls back to the locked framing photo when text is selected", () => {
		const document = documentWithText();
		assert.equal(
			targetImageLayer(document, text(document)),
			photoLayer(document),
		);
	});

	test("falls back to the first visible image when none is locked", () => {
		const blank = createBlankDocument(800, 600, "#FFFFFF");
		const first = createImageLayer(blank, "file:///1.jpg", 400, 300, true);
		const second = createImageLayer(blank, "file:///2.jpg", 400, 300, true);
		blank.layers.push(first, second);
		assert.equal(targetImageLayer(blank, undefined), first);
	});

	test("returns null when the document has no visible images", () => {
		const blank = createBlankDocument(800, 600, "#FFFFFF");
		const heading = createTextLayer(blank, "Hello");
		blank.layers.push(heading);
		assert.equal(targetImageLayer(blank, heading), null);
		assert.equal(targetImageLayer(blank, undefined), null);
	});
});

describe("visibleImageLayer", () => {
	test("finds a visible image by id and ignores hidden or non-image layers", () => {
		const document = documentWithText();
		const photo = photoLayer(document);
		assert.equal(visibleImageLayer(document, photo.id), photo);
		assert.equal(visibleImageLayer(document, text(document).id), undefined);
		photo.hidden = true;
		assert.equal(visibleImageLayer(document, photo.id), undefined);
	});
});

describe("gradient framings", () => {
	test("framingsEqual compares gradient angles and stops by value and reframeDocument preserves gradients", () => {
		const document = documentWithText();
		const base = documentFraming(document);
		const ocean = GRADIENT_PRESETS[3].background;
		const wrapped = {
			...base,
			background: {
				type: "linear" as const,
				angle: -225,
				colors: ["#2f6bff", "#38c6f4"] as const,
			},
		};
		assert.equal(framingsEqual({ ...base, background: ocean }, wrapped), true);
		assert.equal(
			framingsEqual(
				{ ...base, background: ocean },
				{ ...base, background: GRADIENT_PRESETS[4].background },
			),
			false,
		);
		assert.equal(framingsEqual({ ...base, background: ocean }, base), false);

		const reframed = reframeDocument(
			document,
			{ ...base, background: ocean },
			false,
		);
		assert.deepEqual(reframed.background, ocean);
	});
});

describe("reframing drawings", () => {
	// Asymmetric hand-drawn arrow pointing up-right near an off-center detail.
	const handArrow = (
		extra: Partial<Extract<Stroke, { type: "pen" }>> = {},
		layerExtra: Partial<DrawingLayer> = {},
	): DrawingLayer => ({
		...createDrawingLayer({
			type: "pen",
			color: "#FF3B30",
			width: 16,
			points: [600, 400, 900, 500, 820, 430, 900, 500, 810, 540],
			...extra,
		}),
		...layerExtra,
	});

	const strokeDocumentPoints = (layer: DrawingLayer, index = 0): Point[] => {
		const points = layer.strokes[index].points;
		const out: Point[] = [];
		for (let i = 0; i < points.length; i += 2) {
			out.push(
				toDocumentSpace(layer.transform, {
					x: points[i],
					y: points[i + 1],
				}),
			);
		}
		return out;
	};

	const onPhotoPoint = (document: EditorDocument, point: Point): Point => {
		const anchor = framingAnchor(document);
		const local = toLayerSpace(anchor.transform, point);
		return {
			x: anchor.flipped ? -local.x : local.x,
			y: anchor.flippedY ? anchor.headerHeight - local.y : local.y,
		};
	};

	const nearPt = (actual: Point, expected: Point) => {
		near(actual.x, expected.x);
		near(actual.y, expected.y);
	};

	test("mirrorsWithFrame includes drawings while followsFrame and turnsWithPhoto keep turnLayers control", () => {
		const draw = handArrow();
		assert.equal(followsFrame(draw), false);
		assert.equal(mirrorsWithFrame(draw), true);
		assert.equal(turnsWithPhoto(draw, false), false);
		assert.equal(turnsWithPhoto(draw, true), true);
	});

	test("mirrors pen, marker, highlighter, neon, and eraser strokes on H and V flip while keeping styles", () => {
		const document = createDocumentFromImage(
			"file:///photo.jpg",
			4000,
			3000,
			true,
		);
		const tapered = handArrow({ widths: [60, 100, 80, 100, 50] });
		const withEraser: DrawingLayer = {
			...tapered,
			strokes: [
				...tapered.strokes,
				{ type: "eraser", width: 24, points: [-50, 10, 40, -20] },
			],
		};
		const marker = handArrow({ tip: "ink", ends: "rounded", opacity: 0.6 });
		const highlighter = handArrow({ tip: "marker", ends: "square" });
		const neon = handArrow({ tip: "neon", opacity: 0.85 });
		const rotated: DrawingLayer = {
			...handArrow(),
			transform: { ...handArrow().transform, rotation: 0.45 },
		};
		const alreadyFlipped = flipLayer(
			{
				...handArrow(),
				transform: { ...handArrow().transform, rotation: -0.3 },
			},
			"horizontal",
		) as DrawingLayer;
		const locked = handArrow({}, { locked: true });
		const hidden = handArrow({}, { hidden: true });
		const drawings = [
			withEraser,
			marker,
			highlighter,
			neon,
			rotated,
			alreadyFlipped,
			locked,
			hidden,
		];
		document.layers.push(...drawings);
		document.groups = [
			{ id: "g1", name: "Markup", layerIds: [withEraser.id, marker.id] },
		];

		for (const axis of ["horizontal", "vertical"] as const) {
			const flipped = flipDocumentLayer(
				document,
				"photo",
				axis,
				defaultLayerBox,
			);
			assert.deepEqual(flipped.groups, document.groups);

			drawings.forEach((before, index) => {
				const after = flipped.layers[index + 1] as DrawingLayer;
				assert.equal(after.type, "drawing");
				assert.equal(after.locked, before.locked);
				assert.equal(after.hidden, before.hidden);
				assert.equal(after.blend, before.blend);
				assert.equal(after.strokes.length, before.strokes.length);
				assert.ok(after.transform.scaleX > 0 && after.transform.scaleY > 0);
				for (let s = 0; s < before.strokes.length; s++) {
					const bStroke = before.strokes[s];
					const aStroke = after.strokes[s];
					assert.equal(aStroke.type, bStroke.type);
					assert.equal(aStroke.width, bStroke.width);
					if (bStroke.type === "pen" && aStroke.type === "pen") {
						assert.equal(aStroke.color, bStroke.color);
						assert.equal(aStroke.tip, bStroke.tip);
						assert.equal(aStroke.ends, bStroke.ends);
						assert.equal(aStroke.opacity, bStroke.opacity);
						assert.deepEqual(aStroke.widths, bStroke.widths);
					}
					const beforePts = strokeDocumentPoints(before, s).map((p) =>
						onPhotoPoint(document, p),
					);
					const afterPts = strokeDocumentPoints(after, s).map((p) =>
						onPhotoPoint(flipped, p),
					);
					beforePts.forEach((pt, i) => {
						nearPt(afterPts[i], pt);
					});
				}
			});

			// Flipping twice returns to the original drawing.
			const back = flipDocumentLayer(flipped, "photo", axis, defaultLayerBox);
			drawings.forEach((before, index) => {
				const restored = back.layers[index + 1] as DrawingLayer;
				assert.deepEqual(restored.strokes, before.strokes);
				near(restored.transform.x, before.transform.x);
				near(restored.transform.y, before.transform.y);
				near(restored.transform.rotation, before.transform.rotation);
			});
		}
	});

	test("mirrors both axes when flipped horizontally and vertically together", () => {
		const document = createDocumentFromImage(
			"file:///photo.jpg",
			4000,
			3000,
			true,
		);
		const drawing: DrawingLayer = {
			...handArrow(),
			transform: { ...handArrow().transform, rotation: 0.35 },
		};
		document.layers.push(drawing);
		for (const turnLayers of [false, true]) {
			const flipped = reframeDocument(
				document,
				{ ...documentFraming(document), flipped: true, flippedY: true },
				turnLayers,
			);
			const after = flipped.layers[1] as DrawingLayer;
			const beforePts = strokeDocumentPoints(drawing).map((p) =>
				onPhotoPoint(document, p),
			);
			const afterPts = strokeDocumentPoints(after).map((p) =>
				onPhotoPoint(flipped, p),
			);
			beforePts.forEach((pt, i) => {
				nearPt(afterPts[i], pt);
			});
			near(after.transform.rotation, 0.35);
		}
	});

	test("keeps existing turnLayers behavior on turn and straighten without flip", () => {
		const document = createDocumentFromImage(
			"file:///photo.jpg",
			4000,
			3000,
			true,
		);
		const drawing: DrawingLayer = {
			...handArrow(),
			transform: { ...handArrow().transform, rotation: 0.2 },
		};
		document.layers.push(drawing);

		const turnedOff = reframeDocument(document, turnLeft(document), false);
		const drawOff = turnedOff.layers[1] as DrawingLayer;
		assert.deepEqual(drawOff.strokes, drawing.strokes);
		near(drawOff.transform.rotation, 0.2);

		const turnedOn = reframeDocument(document, turnLeft(document), true);
		const drawOn = turnedOn.layers[1] as DrawingLayer;
		assert.deepEqual(drawOn.strokes, drawing.strokes);
		near(drawOn.transform.rotation, 0.2 - Math.PI / 2);
		const beforePts = strokeDocumentPoints(drawing).map((p) =>
			onPhotoPoint(document, p),
		);
		const afterPts = strokeDocumentPoints(drawOn).map((p) =>
			onPhotoPoint(turnedOn, p),
		);
		beforePts.forEach((pt, i) => {
			nearPt(afterPts[i], pt);
		});
	});

	test("handles flip combined with turn and straighten in one crop session", () => {
		const document = createDocumentFromImage(
			"file:///photo.jpg",
			4000,
			3000,
			true,
		);
		const drawing: DrawingLayer = {
			...handArrow(),
			transform: { ...handArrow().transform, rotation: 0.25 },
		};
		document.layers.push(drawing);
		const framing: Framing = {
			...documentFraming(document),
			flipped: true,
			transform: {
				...photoLayer(document).transform,
				rotation: normalizeAngle(-Math.PI / 2 + 0.18),
			},
		};

		// With turnLayers on, every point stays pinned to the rotated + flipped photo.
		const turnedOn = reframeDocument(document, framing, true);
		const drawOn = turnedOn.layers[1] as DrawingLayer;
		const beforePts = strokeDocumentPoints(drawing).map((p) =>
			onPhotoPoint(document, p),
		);
		const afterPts = strokeDocumentPoints(drawOn).map((p) =>
			onPhotoPoint(turnedOn, p),
		);
		beforePts.forEach((pt, i) => {
			nearPt(afterPts[i], pt);
		});

		// With turnLayers off, strokes mirror and rotation reflects without taking the turn.
		const turnedOff = reframeDocument(document, framing, false);
		const drawOff = turnedOff.layers[1] as DrawingLayer;
		near(drawOff.transform.rotation, -0.25);
		assert.deepEqual(
			drawOff.strokes[0].points,
			(flipLayer(drawing, "horizontal") as DrawingLayer).strokes[0].points,
		);
	});

	test("mirrors drawings on whole-canvas flip (no locked photo) but not on per-photo flip of an unlocked photo", () => {
		const blank = createBlankDocument(1200, 900, "#FFFFFF");
		const addedPhoto = createImageLayer(
			blank,
			"file:///added.jpg",
			600,
			450,
			true,
		);
		const drawing = handArrow();
		blank.layers.push(addedPhoto, drawing);

		// Whole-canvas flip (Crop with no locked photo): mirrors the drawing.
		const wholeFlipped = reframeDocument(
			blank,
			{ ...documentFraming(blank), flipped: true },
			false,
		);
		const afterWhole = wholeFlipped.layers[1] as DrawingLayer;
		assert.deepEqual(
			afterWhole.strokes[0].points,
			(flipLayer(drawing, "horizontal") as DrawingLayer).strokes[0].points,
		);

		// Per-photo flip of an unlocked added photo: leaves the drawing untouched.
		const perPhoto = flipDocumentLayer(
			blank,
			addedPhoto.id,
			"horizontal",
			defaultLayerBox,
		);
		assert.equal(perPhoto.layers[1], drawing);
	});
});
