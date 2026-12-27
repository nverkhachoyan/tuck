/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { nonNormalBlendModes } from "../../layers/base";
import { createDrawingLayer } from "../../layers/drawing/drawing";
import { assertNear, drawnAt } from "../../layers/image/__tests__/drawnAt";
import {
	createImageLayer,
	type ImageLayer,
	imageChromeHeight,
	imageCornerRadius,
	imageLocalToPixel,
	withImageStyle,
} from "../../layers/image/image";
import { type ImageCrop, imageCrop } from "../../layers/image/imageCrop";
import { setImageStyle } from "../../layers/image/imageEdits";
import { withMask } from "../../layers/image/mask";
import { imageShapeMasks } from "../../layers/image/shapeMask";
import { type Layer, mirrorLayer } from "../../layers/layer";
import { createLoupeLayer } from "../../layers/loupe/loupe";
import {
	createRedactionBox,
	createRedactionStrokes,
} from "../../layers/redaction/redaction";
import { matchingShadowPreset } from "../../layers/shadow";
import { createShapeLayer } from "../../layers/shape/shape";
import { drawingBox } from "../../layers/strokes";
import { createTextLayer } from "../../layers/text/text";
import {
	backgroundsEqual,
	DEFAULT_FRAME_BACKGROUND,
	GRADIENT_PRESETS,
} from "../background";
import {
	createBlankDocument,
	createDocumentFromImage,
	type EditorDocument,
} from "../document";
import {
	applyCanvasFrame,
	canvasPaddingForPreset,
	flipDocumentLayer,
	flipImage,
	matchingCanvasPaddingPreset,
	padCanvas,
	reframe,
	resizeCanvas,
	setBackground,
} from "../documentEdits";
import { documentFraming, reframeDocument } from "../framing";
import { type Point, type Rect, toLayerSpace } from "../geometry";

const boxOf = (layer: Layer) =>
	"strokes" in layer
		? drawingBox(layer)
		: "width" in layer
			? { halfWidth: layer.width / 2, halfHeight: layer.height / 2 }
			: { halfWidth: 50, halfHeight: 50 };

const photo = () =>
	createDocumentFromImage("file:///photo.jpg", 4000, 3000, true);

describe("reframe", () => {
	test("puts the document in the new framing", () => {
		const document = photo();
		const framing = { ...documentFraming(document), width: 2000 };
		const cropped = reframe(document, framing, false);
		assert.equal(cropped.width, 2000);
		assert.deepEqual(documentFraming(cropped), framing);
	});

	test("leaves the document be in the framing it has", () => {
		const document = photo();
		assert.equal(reframe(document, documentFraming(document), true), document);
	});
});

describe("resizeCanvas", () => {
	test("grows about the center, keeping what's on the canvas in the middle", () => {
		const resized = resizeCanvas(photo(), { width: 5000 });
		assert.equal(resized.width, 5000);
		assert.equal(resized.height, 3000);
		assert.equal(resized.layers[0].transform.x, 2500);
		assert.equal(resized.layers[0].transform.y, 1500);
	});

	test("moves the layers of a canvas without a photo", () => {
		const blank = createBlankDocument(1000, 1000, null);
		const text = createTextLayer(blank, "HI");
		const resized = resizeCanvas({ ...blank, layers: [text] }, { height: 500 });
		assert.equal(resized.layers[0].transform.y, text.transform.y - 250);
	});

	test("moves by whole pixels that don't add up over odd sizes", () => {
		const blank = createBlankDocument(1000, 1000, null);
		const text = createTextLayer(blank, "HI");
		for (const start of [photo(), { ...blank, layers: [text] }]) {
			const { x, y } = start.layers[0].transform;
			let document: EditorDocument = start;
			for (let step = 1; step <= 10; step++) {
				document = resizeCanvas(document, { width: start.width + step });
				const { transform } = document.layers[0];
				assert.equal(transform.x, x + Math.floor(step / 2));
				assert.equal(transform.y, y);
			}
			document = resizeCanvas(document, { width: start.width });
			assert.equal(document.layers[0].transform.x, x);
		}
	});

	test("rounds, and leaves the document be at the size it has", () => {
		const document = photo();
		assert.equal(resizeCanvas(document, { width: 3999.6 }), document);
		assert.equal(resizeCanvas(document, { width: 100.4 }).width, 100);
	});

	test("keeps each side and the area within the limits", () => {
		assert.equal(resizeCanvas(photo(), { width: 2 }).width, 16);
		assert.equal(resizeCanvas(photo(), { width: 99999 }).width, 8192);
		const square = createBlankDocument(5000, 5000, null);
		assert.equal(resizeCanvas(square, { width: 6000 }), square);
	});

	test("lets a canvas past the limits keep its size", () => {
		const large = createBlankDocument(8000, 6000, null);
		assert.equal(resizeCanvas(large, { width: 7900 }).width, 7900);
	});
});

describe("setBackground", () => {
	test("fills the canvas, and leaves the document be for the same fill", () => {
		const document = photo();
		const filled = setBackground(document, "#ffffff");
		assert.equal(filled.background, "#ffffff");
		assert.equal(setBackground(filled, "#ffffff"), filled);
		assert.equal(setBackground(document, null), document);

		const gradient = setBackground(document, {
			type: "linear",
			angle: 495,
			colors: ["#2f6bff", "#38c6f4"],
		});
		assert.deepEqual(gradient.background, {
			type: "linear",
			angle: 135,
			colors: ["#2F6BFF", "#38C6F4"],
		});
		assert.equal(
			setBackground(gradient, {
				type: "linear",
				angle: 135,
				colors: ["#2F6BFF", "#38C6F4"],
			}),
			gradient,
		);
	});
});

describe("padCanvas & applyCanvasFrame", () => {
	const screenshot = () =>
		createDocumentFromImage("file:///shot.png", 800, 600, true);

	test("expands padding idempotently around the base photo without compounding", () => {
		const base = screenshot();
		assert.equal(matchingCanvasPaddingPreset(base), "none");

		const padS = canvasPaddingForPreset(base, "s");
		const padM = canvasPaddingForPreset(base, "m");
		const padL = canvasPaddingForPreset(base, "l");
		assert.ok(padS > 0 && padS < padM && padM < padL);

		const withS = padCanvas(base, padS);
		assert.equal(withS.width, 800 + padS * 2);
		assert.equal(withS.height, 600 + padS * 2);
		assert.equal(matchingCanvasPaddingPreset(withS), "s");
		assert.equal(padCanvas(withS, padS), withS);

		const withL = padCanvas(withS, padL);
		assert.equal(withL.width, 800 + padL * 2);
		assert.equal(withL.height, 600 + padL * 2);
		assert.equal(matchingCanvasPaddingPreset(withL), "l");

		const backToNone = padCanvas(withL, 0);
		assert.equal(backToNone.width, 800);
		assert.equal(backToNone.height, 600);
		assert.equal(matchingCanvasPaddingPreset(backToNone), "none");
	});

	test("keeps every existing annotation locked over the same spot of the photo", () => {
		const base = screenshot();
		const text = createTextLayer(base, "Callout");
		text.transform = { ...text.transform, x: 250, y: 180 };
		const arrow = createShapeLayer(
			"arrow",
			{ x: 520, y: 410, rotation: 0.25, width: 160, height: 0 },
			{ color: "#FF3B30", strokeWidth: 8 },
		);
		const drawing = createDrawingLayer({
			type: "pen",
			color: "#0A84FF",
			width: 10,
			points: [100, 100, 200, 150],
		});
		const redaction = createRedactionBox(
			{ x: 300, y: 200, width: 120, height: 60 },
			{ type: "blur", radius: 12 },
		);
		const annotated: EditorDocument = {
			...base,
			layers: [...base.layers, text, arrow, drawing, redaction],
		};

		const rel = (document: EditorDocument) => {
			const [photoLayer, ...overlays] = document.layers;
			return overlays.map((layer) => ({
				dx: layer.transform.x - photoLayer.transform.x,
				dy: layer.transform.y - photoLayer.transform.y,
				rotation: layer.transform.rotation,
			}));
		};

		const beforeRel = rel(annotated);
		const paddedM = padCanvas(
			annotated,
			canvasPaddingForPreset(annotated, "m"),
		);
		assert.deepEqual(rel(paddedM), beforeRel);

		const paddedL = padCanvas(paddedM, canvasPaddingForPreset(paddedM, "l"));
		assert.deepEqual(rel(paddedL), beforeRel);

		const unpadded = padCanvas(paddedL, 0);
		assert.deepEqual(rel(unpadded), beforeRel);
	});

	test("clamps padding symmetrically at the 25MP canvas pixel limit", () => {
		const huge = createDocumentFromImage("file:///big.jpg", 4000, 4000, true);
		const padded = padCanvas(huge, 1000);
		assert.equal(padded.width, 5000);
		assert.equal(padded.height, 5000);
		assert.equal(padded.layers[0].transform.x, 2500);
		assert.equal(padded.layers[0].transform.y, 2500);
	});

	test("applyCanvasFrame adds padding, corner radius, soft shadow, and default gradient in one edit", () => {
		const base = screenshot();
		const text = createTextLayer(base, "Note");
		text.transform = { ...text.transform, x: 200, y: 150 };
		const doc: EditorDocument = { ...base, layers: [...base.layers, text] };

		const framed = applyCanvasFrame(doc);
		const padM = canvasPaddingForPreset(doc, "m");
		assert.equal(framed.width, 800 + padM * 2);
		assert.equal(framed.height, 600 + padM * 2);
		assert.equal(
			backgroundsEqual(framed.background, DEFAULT_FRAME_BACKGROUND),
			true,
		);
		const framedPhoto = framed.layers[0] as ImageLayer;
		assert.ok(imageCornerRadius(framedPhoto) >= 8);
		assert.equal(matchingShadowPreset(framedPhoto.shadow), "soft");
		assert.equal(framed.layers[1].transform.x, 200 + padM);
		assert.equal(framed.layers[1].transform.y, 150 + padM);

		// Applying again is a clean no-op.
		assert.equal(applyCanvasFrame(framed), framed);
	});

	test("applyCanvasFrame keeps an existing backdrop and handles cutouts and blank canvases", () => {
		const ocean = GRADIENT_PRESETS[3].background;
		const withBackdrop = setBackground(screenshot(), ocean);
		const framed = applyCanvasFrame(withBackdrop);
		assert.equal(backgroundsEqual(framed.background, ocean), true);

		const cut = screenshot();
		cut.layers[0] = withMask(cut.layers[0] as ImageLayer, "file:///mask.png");
		const framedCut = applyCanvasFrame(cut);
		const cutPhoto = framedCut.layers[0] as ImageLayer;
		assert.equal(imageCornerRadius(cutPhoto), 0);
		assert.equal(matchingShadowPreset(cutPhoto.shadow), "soft");

		const blank = createBlankDocument(1080, 1080, null);
		assert.equal(applyCanvasFrame(blank), blank);
	});
});

describe("padding and framing a photo the canvas crops", () => {
	const WIDTH = 600;
	const HEIGHT = 1000;
	const uncropped = (style: Partial<ImageLayer> = {}): EditorDocument => {
		const document = createDocumentFromImage(
			"file:///shot.png",
			WIDTH,
			HEIGHT,
			true,
		);
		const layer = document.layers[0] as ImageLayer;
		return { ...document, layers: [{ ...layer, ...style }] };
	};
	const base = (document: EditorDocument) => document.layers[0] as ImageLayer;

	// Canvas Crop: `rect` of the canvas becomes the canvas.
	const canvasCrop = (document: EditorDocument, rect: Rect): EditorDocument => {
		const framing = documentFraming(document);
		const { transform } = framing;
		return reframeDocument(
			document,
			{
				...framing,
				width: rect.width,
				height: rect.height,
				transform: {
					...transform,
					x: transform.x - rect.x,
					y: transform.y - rect.y,
				},
			},
			false,
		);
	};

	// The image pixel drawn at a spot of the canvas, or null off the photo.
	const pixelAt = (document: EditorDocument, point: Point): Point | null => {
		const layer = base(document);
		const pixel = imageLocalToPixel(
			layer,
			toLayerSpace(layer.transform, point),
		);
		const crop = imageCrop(layer) ?? { x: 0, y: 0, width: 1, height: 1 };
		const u = pixel.x / layer.width;
		const v = pixel.y / layer.height;
		const inside =
			u >= crop.x &&
			v >= crop.y &&
			u <= crop.x + crop.width &&
			v <= crop.y + crop.height;
		return inside ? pixel : null;
	};

	const assertCrop = (layer: ImageLayer, expected: ImageCrop) => {
		const crop = imageCrop(layer);
		assert.ok(crop, "the photo isn't cropped");
		for (const key of ["x", "y", "width", "height"] as const) {
			assert.ok(
				Math.abs(crop[key] - expected[key]) < 1e-9,
				`${key}: ${crop[key]}, not ${expected[key]}`,
			);
		}
	};

	/** Pads and frames `cropped`, checking the photo shows what the canvas did. */
	const assertStaysCropped = (cropped: EditorDocument) => {
		const { width, height } = cropped;
		const spots = [0.02, 0.5, 0.98].flatMap((u) =>
			[0.02, 0.5, 0.98].map((v) => ({ x: u * width, y: v * height })),
		);
		const check = (document: EditorDocument, pad: number) => {
			assert.equal(document.width, width + pad * 2);
			assert.equal(document.height, height + pad * 2);
			for (const spot of spots) {
				const before = pixelAt(cropped, spot);
				const after = pixelAt(document, { x: spot.x + pad, y: spot.y + pad });
				assert.ok(before && after);
				assertNear(after, before);
			}
			for (const [x, y] of [
				[-1, height / 2],
				[width + 1, height / 2],
				[width / 2, -1],
				[width / 2, height + 1],
			]) {
				assert.equal(pixelAt(document, { x: x + pad, y: y + pad }), null);
			}
		};
		let document = cropped;
		for (const preset of ["none", "l", "s", "m", "none"] as const) {
			const pad = canvasPaddingForPreset(document, preset);
			assert.equal(pad, canvasPaddingForPreset(cropped, preset));
			document = padCanvas(document, pad);
			check(document, pad);
			assert.equal(matchingCanvasPaddingPreset(document), preset);
			assert.equal(padCanvas(document, pad), document);
		}
		const framed = applyCanvasFrame(cropped);
		check(framed, canvasPaddingForPreset(cropped, "m"));
		assert.equal(matchingCanvasPaddingPreset(framed), "m");
		assert.equal(applyCanvasFrame(framed), framed);
	};

	test.each([
		["top", { x: 0, y: 149, width: 600, height: 851 }],
		["bottom", { x: 0, y: 0, width: 600, height: 700 }],
		["left", { x: 200, y: 0, width: 400, height: 1000 }],
		["right", { x: 0, y: 0, width: 350, height: 1000 }],
		["every side", { x: 50, y: 100, width: 400, height: 300 }],
	])("keeps the %s cropped off", (_, rect) => {
		const cropped = canvasCrop(uncropped(), rect);
		assertStaysCropped(cropped);
		assertCrop(base(padCanvas(cropped, 0)), {
			x: rect.x / WIDTH,
			y: rect.y / HEIGHT,
			width: rect.width / WIDTH,
			height: rect.height / HEIGHT,
		});
	});

	const turns = [0, 90, 180, 270];
	const mirrors = [
		{ flipped: false, flippedY: false },
		{ flipped: true, flippedY: false },
		{ flipped: false, flippedY: true },
		{ flipped: true, flippedY: true },
	];
	const placements = turns.flatMap((degrees) =>
		mirrors.flatMap((mirror) =>
			[undefined, { x: 0.1, y: 0.2, width: 0.7, height: 0.6 }].map((crop) => ({
				degrees,
				...mirror,
				crop,
			})),
		),
	);
	test.each(placements)(
		"keeps it off at $degrees°, flipped $flipped, flippedY $flippedY, crop $crop",
		(placement) => {
			const { transform, ...rest } = uncropped().layers[0] as ImageLayer;
			const rotation = (placement.degrees * Math.PI) / 180;
			const crop = placement.crop ?? { x: 0, y: 0, width: 1, height: 1 };
			const shownWidth = crop.width * WIDTH * 0.5;
			const shownHeight = crop.height * HEIGHT * 0.5;
			const upright = placement.degrees % 180 === 0;
			const width = upright ? shownWidth : shownHeight;
			const height = upright ? shownHeight : shownWidth;
			const full: EditorDocument = {
				...uncropped(),
				width,
				height,
				layers: [
					{
						...rest,
						flipped: placement.flipped,
						...(placement.flippedY ? { flippedY: true } : {}),
						...(placement.crop ? { crop: placement.crop } : {}),
						transform: {
							...transform,
							x: width / 2,
							y: height / 2,
							scaleX: 0.5,
							scaleY: 0.5,
							rotation,
						},
					},
				],
			};
			assert.equal(padCanvas(full, 0), full);
			assertStaysCropped(
				canvasCrop(full, {
					x: 30,
					y: 20,
					width: width - 40,
					height: height - 55,
				}),
			);
		},
	);

	test("keeps annotations over the same pixels from crop to frame to padding", () => {
		const document = uncropped();
		const loupe = createLoupeLayer(
			{ x: 100, y: 500, width: 200, height: 200 },
			{ source: { x: 40, y: 120 } },
		);
		const text = createTextLayer(document, "Note");
		text.transform = { ...text.transform, x: 250, y: 480 };
		const layers: Layer[] = [
			...document.layers,
			text,
			createShapeLayer(
				"arrow",
				{ x: 320, y: 610, rotation: 0.25, width: 160, height: 0 },
				{ color: "#FF3B30", strokeWidth: 8 },
			),
			createDrawingLayer({
				type: "pen",
				color: "#0A84FF",
				width: 10,
				points: [100, 400, 200, 450],
			}),
			createRedactionBox(
				{ x: 300, y: 300, width: 120, height: 60 },
				{ type: "blur", radius: 12 },
			),
			loupe,
		];
		const pixels = (at: EditorDocument) =>
			at.layers
				.slice(1)
				.map((layer) =>
					imageLocalToPixel(
						base(at),
						toLayerSpace(base(at).transform, layer.transform),
					),
				);
		const start = { ...document, layers };
		const expected = pixels(start);
		let at = canvasCrop(start, { x: 40, y: 149, width: 500, height: 851 });
		const steps = [
			applyCanvasFrame,
			(next: EditorDocument) =>
				padCanvas(next, canvasPaddingForPreset(next, "l")),
			(next: EditorDocument) => padCanvas(next, 0),
		];
		for (const step of steps) {
			at = step(at);
			pixels(at).forEach((pixel, index) => {
				assertNear(pixel, expected[index]);
			});
			assert.deepEqual((at.layers.at(-1) as typeof loupe).source, loupe.source);
		}
		assert.equal(at.width, 500);
		assert.equal(at.height, 851);
	});

	describe("in a window", () => {
		const chrome = { style: "browser", theme: "light", title: "a.b" } as const;
		const windowed = (rotation = 0, flippedY = false) =>
			padCanvas(
				{
					...uncropped({
						chrome,
						...(flippedY ? { flippedY } : {}),
						transform: { x: 1000, y: 1000, scaleX: 1, scaleY: 1, rotation },
					}),
					width: 2000,
					height: 2000,
				},
				0,
			);
		const bar = imageChromeHeight(base(uncropped({ chrome })));

		test.each([false, true])(
			"keeps the bar on top when it's still shown, flippedY %s",
			(flippedY) => {
				const full = windowed(0, flippedY);
				assert.equal(full.height, HEIGHT + bar);
				const cropped = canvasCrop(full, {
					x: 0,
					y: 0,
					width: WIDTH,
					height: bar + 400,
				});
				const clipped = padCanvas(cropped, 0);
				assert.equal(clipped.height, bar + 400);
				assert.deepEqual(base(clipped).chrome, chrome);
				assertCrop(base(clipped), {
					x: 0,
					y: flippedY ? 0.6 : 0,
					width: 1,
					height: 0.4,
				});
				assert.equal(padCanvas(clipped, 0), clipped);
			},
		);

		test.each([0, 90, 180, 270])(
			"drops a bar cropped off at %s°",
			(degrees) => {
				const full = windowed((degrees * Math.PI) / 180);
				const cut = bar + 60;
				const rect = {
					0: { x: 0, y: cut },
					90: { x: 0, y: 0 },
					180: { x: 0, y: 0 },
					270: { x: cut, y: 0 },
				}[degrees] as Point;
				const upright = degrees % 180 === 0;
				const cropped = canvasCrop(full, {
					...rect,
					width: full.width - (upright ? 0 : cut),
					height: full.height - (upright ? cut : 0),
				});
				assertStaysCropped(cropped);
				const clipped = base(padCanvas(cropped, 0));
				assert.equal(clipped.chrome, undefined);
				assertCrop(clipped, { x: 0, y: 0.06, width: 1, height: 0.94 });
			},
		);

		test("still makes room for a bar added to a photo that filled the canvas", () => {
			const document = uncropped();
			const added = setImageStyle(document, document.layers[0].id, { chrome });
			assert.equal(added.height, HEIGHT);
			const padded = padCanvas(added, 0);
			assert.equal(padded.height, HEIGHT + bar);
			assert.equal(base(padded).crop, undefined);
			assert.deepEqual(base(padded).chrome, chrome);
		});
	});

	const top = { x: 0, y: 300, width: 600, height: 700 };

	test.each<[string, EditorDocument]>([
		[
			"straightened",
			canvasCrop(
				uncropped({
					transform: {
						...uncropped().layers[0].transform,
						rotation: (12 * Math.PI) / 180,
					},
				}),
				top,
			),
		],
		["cut out", canvasCrop(uncropped({ mask: "file:///mask.png" }), top)],
		[
			"shape-masked",
			canvasCrop(
				{
					...uncropped(),
					layers: [withImageStyle(base(uncropped()), { shapeMask: "diamond" })],
				},
				top,
			),
		],
		[
			"all but cropped away",
			canvasCrop(uncropped(), { x: 595, y: 0, width: 600, height: 1000 }),
		],
		[
			"off the canvas",
			canvasCrop(uncropped(), { x: 0, y: 1100, width: 600, height: 500 }),
		],
	])("leaves a photo that's %s as it is", (_, cropped) => {
		for (const preset of ["none", "s", "m", "l"] as const) {
			const pad = canvasPaddingForPreset(cropped, preset);
			assert.equal(padCanvas(cropped, pad), cropped);
		}
		assert.equal(applyCanvasFrame(cropped), cropped);
		assert.equal(matchingCanvasPaddingPreset(cropped), null);
	});

	test("still pads a straightened photo that's all on the canvas", () => {
		const turned = {
			...uncropped({
				transform: { x: 1000, y: 1000, scaleX: 1, scaleY: 1, rotation: 0.2 },
			}),
			width: 2000,
			height: 2000,
		};
		const padded = padCanvas(turned, 100);
		assert.notEqual(padded, turned);
		assert.equal(base(padded).crop, undefined);
	});
});

describe("flipImage", () => {
	test("takes what's over the canvas's own photo along", () => {
		const document = photo();
		const box = createRedactionBox(
			{ x: 100, y: 200, width: 200, height: 100 },
			{ type: "solid", color: "#000000" },
		);
		const text = createTextLayer(document, "HI");
		const flipped = flipImage(
			{ ...document, layers: [...document.layers, box, text] },
			document.layers[0].id,
			boxOf,
		);
		const [image, redaction, kept] = flipped.layers;
		assert.equal(image.type === "image" && image.flipped, true);
		assert.equal(redaction.transform.x, 3800);
		assert.equal(redaction.transform.y, 250);
		assert.equal(kept.transform.rotation, text.transform.rotation);
	});

	test("mirrors another photo in its place, leaning the other way", () => {
		const document = photo();
		const added = createImageLayer(document, "file:///b.jpg", 400, 300, true);
		const turned = {
			...added,
			locked: false,
			transform: { ...added.transform, x: 900, rotation: 0.3 },
		};
		const both = { ...document, layers: [...document.layers, turned] };
		const [base, flipped] = flipImage(both, turned.id, boxOf).layers;
		assert.equal(base, document.layers[0]);
		assert.deepEqual(flipped, {
			...turned,
			flipped: true,
			transform: { ...turned.transform, rotation: -0.3 },
		});
		const locked = { ...turned, locked: true };
		const held = { ...document, layers: [...document.layers, locked] };
		assert.equal(flipImage(held, turned.id, boxOf), held);
	});

	const solid = { type: "solid", color: "#000000" } as const;
	const boxAt = (x: number, width = 100) =>
		createRedactionBox({ x, y: 900, width, height: 100 }, solid);
	// 1000 pixels square, in the middle of a 2000-pixel canvas.
	const added = (canvas = createBlankDocument(2000, 2000, null)) => ({
		...createImageLayer(canvas, "file:///b.png", 1000, 1000, true),
		locked: false,
	});
	const lefts = (document: EditorDocument) =>
		document.layers
			.filter((layer) => layer.type === "redaction")
			.map((layer) => layer.transform.x - boxOf(layer).halfWidth);

	test("takes the redactions over another photo along", () => {
		const image = added();
		const strokes = createRedactionStrokes(
			{ type: "pen", points: [600, 700, 650, 720, 800, 700], width: 10 },
			solid,
		);
		const document = {
			...createBlankDocument(2000, 2000, null),
			layers: [boxAt(700), image, boxAt(600), boxAt(450), boxAt(1600), strokes],
		};
		const flipped = flipImage(document, image.id, boxOf);
		assert.deepEqual(lefts(flipped).slice(0, 4), [700, 1300, 1450, 1600]);
		assert.deepEqual(flipped.layers[5], {
			...mirrorLayer(strokes),
			transform: { ...strokes.transform, x: 2000 - strokes.transform.x },
		});
		assert.deepEqual(flipImage(flipped, image.id, boxOf), document);
	});

	test("turns redactions with a leaning photo", () => {
		const image = added();
		image.transform = { ...image.transform, rotation: 0.3 };
		const box = boxAt(700);
		box.transform = { ...box.transform, rotation: 0.3 };
		const flipped = flipImage(
			{ ...createBlankDocument(2000, 2000, null), layers: [image, box] },
			image.id,
			boxOf,
		);
		assert.equal(flipped.layers.length, 2);
		assert.ok(Math.abs(flipped.layers[1].transform.x - 1250) < 1e-6);
		assert.ok(Math.abs(flipped.layers[1].transform.rotation + 0.3) < 1e-9);
	});

	test("keeps a redaction over what's beside or on the photo, and adds its mirror", () => {
		const base = createDocumentFromImage("file:///a.jpg", 2000, 2000, true);
		const image = added();
		const beside = boxAt(450);
		const group = { id: "group", name: "Group", layerIds: [beside.id] };
		const document = {
			...base,
			layers: [...base.layers, image, beside, boxAt(600)],
			groups: [group],
		};
		const flipped = flipImage(document, image.id, boxOf);
		assert.deepEqual(lefts(flipped), [450, 1450, 1300]);
		assert.deepEqual(flipped.groups?.[0].layerIds, [
			beside.id,
			flipped.layers[3].id,
		]);
		assert.deepEqual(
			lefts(flipImage(flipped, image.id, boxOf)),
			[450, 1450, 600],
		);

		const small = { ...added(), width: 200, height: 200 };
		const stacked = { ...base, layers: [image, small, boxAt(920)] };
		assert.deepEqual(lefts(flipImage(stacked, image.id, boxOf)), [920, 980]);
	});

	test("keeps a redaction over what shows through the photo", () => {
		const base = createDocumentFromImage("file:///a.jpg", 2000, 2000, true);
		for (const clear of [{ opaque: false }, { opacity: 0.5 }]) {
			const image = { ...added(), ...clear };
			const document = { ...base, layers: [...base.layers, image, boxAt(600)] };
			assert.deepEqual(
				lefts(flipImage(document, image.id, boxOf)),
				[600, 1300],
			);
		}
	});
});

describe("flipDocumentLayer", () => {
	test("flips the locked framing-anchor photo vertically and rebases overlays", () => {
		const base = createDocumentFromImage("file:///a.jpg", 1000, 800, true);
		const shape = createShapeLayer(
			"callout",
			{ x: 300, y: 200, rotation: 0, width: 120, height: 80 },
			{ color: "#FF3B30", strokeWidth: 8, tail: { x: -20, y: 60 } },
		);
		const document = { ...base, layers: [...base.layers, shape] };
		const flipped = flipDocumentLayer(document, "photo", "vertical", boxOf);
		const photo = flipped.layers[0] as ImageLayer;
		assert.equal(photo.flipped, false);
		assert.equal(photo.flippedY, true);
		// Overlay follows vertical mirror across canvas center y=400: 200 -> 600.
		assert.ok(Math.abs(flipped.layers[1].transform.y - 600) < 1e-6);

		// Flipping vertically again restores the base photo without flippedY.
		const back = flipDocumentLayer(flipped, "photo", "vertical", boxOf);
		assert.equal((back.layers[0] as ImageLayer).flippedY, undefined);
		assert.ok(Math.abs(back.layers[1].transform.y - 200) < 1e-6);
	});

	test("flips unlocked shapes and drawings in place, and ignores locked non-anchor layers", () => {
		const base = createDocumentFromImage("file:///a.jpg", 1000, 800, true);
		const arrow = createShapeLayer(
			"arrow",
			{ x: 500, y: 400, rotation: 0, width: 200, height: 0 },
			{ color: "#FF3B30", strokeWidth: 8 },
		);
		const lockedArrow = { ...arrow, id: "locked-arrow", locked: true };
		const document = { ...base, layers: [...base.layers, arrow, lockedArrow] };

		const flipped = flipDocumentLayer(document, arrow.id, "horizontal", boxOf);
		const after = flipped.layers[1];
		assert.equal(
			after.type === "shape" && after.shape === "arrow" && after.startTip,
			"arrow",
		);
		assert.equal(
			flipDocumentLayer(document, lockedArrow.id, "horizontal", boxOf),
			document,
		);
	});
});

describe("flipping a photo over another", () => {
	const solid = { type: "solid", color: "#000000" } as const;
	const axes = ["horizontal", "vertical"] as const;
	const boxAt = (x: number, y: number, size = 100) =>
		createRedactionBox({ x, y, width: size, height: size }, solid);
	// 1000 pixels square, over the middle of a 2000-pixel photo.
	const over = (extra: Partial<ImageLayer> = {}): ImageLayer => ({
		...createImageLayer(
			createBlankDocument(2000, 2000, null),
			"file:///b.png",
			1000,
			1000,
			true,
		),
		locked: false,
		...extra,
	});
	const stack = (image: ImageLayer, box: Layer): EditorDocument => {
		const base = createDocumentFromImage("file:///a.png", 2000, 2000, true);
		return { ...base, layers: [...base.layers, image, box] };
	};
	const redactions = (document: EditorDocument) =>
		document.layers.filter((layer) => layer.type === "redaction");

	// Inside the photo's square, by its top left corner.
	const inCorner = () => boxAt(520, 520);
	const mirroredCorner = {
		horizontal: { x: 1430, y: 570 },
		vertical: { x: 570, y: 1430 },
	};
	const assertStaysAndCopies = (image: ImageLayer, message?: string) => {
		for (const axis of axes) {
			const box = inCorner();
			const flipped = flipDocumentLayer(
				stack(image, box),
				image.id,
				axis,
				boxOf,
			);
			const [original, copy, ...more] = redactions(flipped);
			assert.equal(original, box, message);
			assert.notEqual(copy?.id, box.id, message);
			assertNear(copy.transform, mirroredCorner[axis]);
			assert.equal(more.length, 0, message);
		}
	};
	const assertMoves = (document: EditorDocument, image: ImageLayer) => {
		const [box] = redactions(document);
		for (const axis of axes) {
			const after = redactions(
				flipDocumentLayer(document, image.id, axis, boxOf),
			);
			assert.equal(after.length, 1);
			assert.equal(after[0].id, box.id);
			assert.notDeepEqual(after[0].transform, box.transform);
		}
	};

	test("keeps a redaction showing past a shape mask", () => {
		for (const shapeMask of imageShapeMasks) {
			assertStaysAndCopies(over({ shapeMask }), shapeMask);
		}
	});

	test("keeps a redaction showing past a rounded corner", () => {
		assertStaysAndCopies(over({ cornerRadius: 500 }));
	});

	test("keeps a redaction in the very corner of a slightly rounded photo", () => {
		const image = over({ cornerRadius: 13 });
		for (const axis of axes) {
			const box = boxAt(500, 500);
			const [original, ...copies] = redactions(
				flipDocumentLayer(stack(image, box), image.id, axis, boxOf),
			);
			assert.equal(original, box);
			assert.equal(copies.length, 1);
		}
	});

	test("keeps a redaction over what a blended or hidden photo shows", () => {
		for (const blend of nonNormalBlendModes) {
			assertStaysAndCopies(over({ blend }), blend);
		}
		assertStaysAndCopies(over({ hidden: true }), "hidden");
	});

	test("keeps a redaction over what a faded or cut-out photo shows", () => {
		assertStaysAndCopies(over({ opacity: 0.9 }));
		assertStaysAndCopies(withMask(over(), "file:///mask.png"));
	});

	test("keeps a redaction a leaning photo won't cover once flipped", () => {
		const transform = { ...over().transform, rotation: (12 * Math.PI) / 180 };
		const image = over({ transform });
		for (const axis of axes) {
			const box = boxAt(1512, 651, 20);
			const flipped = flipDocumentLayer(
				stack(image, box),
				image.id,
				axis,
				boxOf,
			);
			assert.equal(redactions(flipped).length, 2);
			assert.equal(redactions(flipped)[0], box);
		}
	});

	test("moves a redaction the photo covers", () => {
		for (const extra of [{}, { cornerRadius: 13 }]) {
			const image = over(extra);
			assertMoves(stack(image, boxAt(600, 600)), image);
		}
		const image = over();
		assertMoves(stack(image, inCorner()), image);
	});

	test("moves a redaction with nothing showing beneath", () => {
		const image = over({ shapeMask: "circle" });
		const box = inCorner();
		const blank = createBlankDocument(2000, 2000, null);
		assertMoves({ ...blank, layers: [image, box] }, image);
		const document = stack(image, box);
		document.layers[0] = { ...document.layers[0], hidden: true };
		assertMoves(document, image);
	});

	test("adds no more when a round photo is flipped back", () => {
		const image = over({ shapeMask: "circle" });
		for (const axis of axes) {
			const once = flipDocumentLayer(
				stack(image, inCorner()),
				image.id,
				axis,
				boxOf,
			);
			const twice = flipDocumentLayer(once, image.id, axis, boxOf);
			assert.deepEqual(redactions(twice), redactions(once));
			assert.equal(
				twice.layers[1].type === "image" && twice.layers[1].flipped,
				false,
			);
		}
	});
});

describe("flipping a photo with a window", () => {
	const chrome = { style: "macos", theme: "light" } as const;
	const black = { type: "solid", color: "#000000" } as const;
	const pixel = { x: 100, y: 100 };

	const boxOver = (photo: ImageLayer) => {
		const at = drawnAt(photo, pixel);
		return createRedactionBox(
			{ x: at.x - 20, y: at.y - 10, width: 40, height: 20 },
			black,
		);
	};
	const covered = (extra: Partial<ImageLayer>): EditorDocument => {
		const base = createDocumentFromImage("file:///a.png", 1280, 800, true);
		const image = { ...(base.layers[0] as ImageLayer), chrome, ...extra };
		return { ...base, layers: [image, boxOver(image)] };
	};
	const assertCovered = (document: EditorDocument) => {
		const [image, box] = document.layers;
		assertNear(box.transform, drawnAt(image as ImageLayer, pixel));
	};

	test("keeps the redaction over the same pixels", () => {
		for (const extra of [
			{ locked: true },
			{ locked: false },
			{
				locked: false,
				transform: { x: 600, y: 300, scaleX: 0.5, scaleY: 0.5, rotation: 0.4 },
			},
		]) {
			const before = covered(extra);
			for (const axis of ["vertical", "horizontal"] as const) {
				const flipped = flipDocumentLayer(before, "photo", axis, boxOf);
				assertCovered(flipped);
				const back = flipDocumentLayer(flipped, "photo", axis, boxOf);
				assertCovered(back);
				assertNear(back.layers[1].transform, before.layers[1].transform);
			}
		}
		for (const locked of [true, false]) {
			const flipped = flipDocumentLayer(
				covered({ locked }),
				"photo",
				"vertical",
				boxOf,
			);
			assertNear(flipped.layers[1].transform, { x: 100, y: 727 });
		}
	});

	test("takes another framed photo and its redaction along", () => {
		const base = covered({ locked: true });
		const other: ImageLayer = {
			...createImageLayer(base, "file:///b.png", 1280, 800, true),
			id: "other",
			chrome,
			transform: { x: 400, y: 300, scaleX: 0.25, scaleY: 0.25, rotation: 0.2 },
		};
		const before = {
			...base,
			layers: [base.layers[0], other, boxOver(other)],
		};
		const after = flipDocumentLayer(before, "photo", "vertical", boxOf);
		const [, follower, box] = after.layers;
		assertNear(box.transform, drawnAt(follower as ImageLayer, pixel));
		// The follower's pixels land where the anchor's flip puts that spot.
		const spot = drawnAt(other, pixel);
		assertNear(drawnAt(follower as ImageLayer, pixel), {
			x: spot.x,
			y: 854 - spot.y,
		});
	});
});
