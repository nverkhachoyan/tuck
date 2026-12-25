/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	createBlankDocument,
	type EditorDocument,
} from "../../document/document";
import { createDrawingLayer, type DrawingLayer } from "../drawing/drawing";
import {
	createImageLayer,
	createStickerLayer,
	type ImageLayer,
	withImageStyle,
} from "../image/image";
import { withMask } from "../image/mask";
import { pasteLayerStyle } from "../layerEdits";
import { applyLayerStyle, copyLayerStyle } from "../layerStyle";
import { createLoupeLayer, type LoupeLayer } from "../loupe/loupe";
import {
	createRedactionBox,
	type RedactionLayer,
} from "../redaction/redaction";
import { crispShadow, softShadow } from "../shadow";
import { defaultLayerBox } from "../shape/connectorBindings";
import {
	type BoxShape,
	createShapeLayer,
	type LineShape,
} from "../shape/shape";
import {
	createSpotlightLayer,
	type SpotlightLayer,
} from "../spotlight/spotlight";
import { createTextLayer, type TextLayer } from "../text/text";

const CANVAS = { width: 1000, height: 800 };

function docWith(...layers: EditorDocument["layers"]): EditorDocument {
	return { ...createBlankDocument(CANVAS.width, CANVAS.height, null), layers };
}

describe("layerStyle same-type copy & apply", () => {
	test("text -> text copies all visual style fields without touching text, geometry, or name", () => {
		const source: TextLayer = {
			...createTextLayer(CANVAS, "Source caption", {
				font: "sans",
				fontWeight: "bold",
				color: "#FF3B30",
				outlineColor: "#18191A",
				outlineWidth: 0.25,
				backgroundColor: "#FFD21F",
				backgroundStyle: "block",
				backgroundRadius: 0.35,
				backgroundOpacity: 0.7,
				align: "left",
				lineHeight: 1.5,
				letterSpacing: 0.12,
				textCase: "uppercase",
				shadow: crispShadow("#222222"),
			}),
			name: "Source Title",
			opacity: 0.85,
		};
		const target: TextLayer = {
			...createTextLayer(CANVAS, "Keep my text", {
				font: "classic",
				color: "#FFFFFF",
				outlineColor: null,
				backgroundColor: null,
				shadow: null,
				align: "right",
			}),
			name: "Target Title",
			fontSize: 42,
			maxWidth: 320,
			widthMode: "fixed",
			transform: { x: 120, y: 240, scaleX: 1.4, scaleY: 1.4, rotation: 0.2 },
		};

		const copied = copyLayerStyle(source);
		const applied = applyLayerStyle(target, copied) as TextLayer;

		assert.equal(applied.text, "Keep my text");
		assert.equal(applied.name, "Target Title");
		assert.equal(applied.fontSize, 42);
		assert.equal(applied.maxWidth, 320);
		assert.equal(applied.widthMode, "fixed");
		assert.deepEqual(applied.transform, target.transform);

		assert.equal(applied.font, "sans");
		assert.equal(applied.fontWeight, "bold");
		assert.equal(applied.color, "#FF3B30");
		assert.equal(applied.outlineColor, "#18191A");
		assert.equal(applied.outlineWidth, 0.25);
		assert.equal(applied.backgroundColor, "#FFD21F");
		assert.equal(applied.backgroundStyle, "block");
		assert.equal(applied.backgroundRadius, 0.35);
		assert.equal(applied.backgroundOpacity, 0.7);
		assert.equal(applied.align, "left");
		assert.equal(applied.lineHeight, 1.5);
		assert.equal(applied.letterSpacing, 0.12);
		assert.equal(applied.textCase, "uppercase");
		assert.deepEqual(applied.shadow, crispShadow("#222222"));
		assert.equal(applied.opacity, 0.85);

		// Re-applying identical style is a reference-equal no-op.
		assert.equal(applyLayerStyle(applied, copied), applied);
	});

	test("shape box -> box copies box visual fields without touching shape kind, size, label, or tail", () => {
		const source = {
			...createShapeLayer(
				"rectangle",
				{ x: 200, y: 200, rotation: 0, width: 150, height: 100 },
				{
					color: "#0A84FF",
					strokeWidth: 8,
					strokeStyle: "dashed",
					fillMode: "tinted",
					fill: "#FFD21F",
					cornerRadius: 20,
					label: "Source label",
					labelStyle: { font: "serif", color: "#18191A", align: "left" },
					shadow: softShadow("#000000"),
				},
			),
			name: "Source Rect",
			opacity: 0.75,
		} as BoxShape;

		const target = {
			...createShapeLayer(
				"callout",
				{ x: 500, y: 400, rotation: 0.1, width: 260, height: 140 },
				{
					color: "#FFFFFF",
					strokeWidth: 3,
					tail: { x: -40, y: 110 },
					label: "Keep callout text",
				},
			),
			name: "Target Callout",
		} as BoxShape;

		const copied = copyLayerStyle(source);
		const applied = applyLayerStyle(target, copied) as BoxShape;

		assert.equal(applied.shape, "callout");
		assert.equal(applied.width, 260);
		assert.equal(applied.height, 140);
		assert.deepEqual(applied.tail, { x: -40, y: 110 });
		assert.equal(applied.label, "Keep callout text");
		assert.equal(applied.name, "Target Callout");
		assert.deepEqual(applied.transform, target.transform);

		assert.equal(applied.color, "#0A84FF");
		assert.equal(applied.strokeWidth, 8);
		assert.equal(applied.strokeStyle, "dashed");
		assert.equal(applied.fillMode, "tinted");
		assert.equal(applied.fill, "#FFD21F");
		assert.equal(applied.cornerRadius, 20);
		assert.deepEqual(applied.labelStyle, {
			font: "serif",
			color: "#18191A",
			align: "left",
		});
		assert.deepEqual(applied.shadow, softShadow("#000000"));
		assert.equal(applied.opacity, 0.75);
	});

	test("copy/paste style never carries photoSlot and does not add labelStyle to a slot", () => {
		const slotSource = createShapeLayer(
			"rectangle",
			{ x: 100, y: 100, rotation: 0, width: 200, height: 120 },
			{
				color: "#0A84FF",
				strokeWidth: 8,
				cornerRadius: 16,
				photoSlot: true,
			},
		) as BoxShape;
		const normal = createShapeLayer(
			"rectangle",
			{ x: 400, y: 400, rotation: 0, width: 180, height: 100 },
			{
				color: "#FF3B30",
				strokeWidth: 4,
				label: "Caption",
				labelStyle: { font: "serif", color: "#FFFFFF" },
			},
		) as BoxShape;
		const slotTarget = createShapeLayer(
			"rectangle",
			{ x: 700, y: 300, rotation: 0, width: 200, height: 120 },
			{ color: "#000000", strokeWidth: 4, photoSlot: true },
		) as BoxShape;

		const copiedSlot = copyLayerStyle(slotSource);
		assert.equal("photoSlot" in copiedSlot, false);
		const styledNormal = applyLayerStyle(normal, copiedSlot) as BoxShape;
		assert.equal("photoSlot" in styledNormal, false);
		assert.equal(styledNormal.color, "#0A84FF");
		assert.equal(styledNormal.cornerRadius, 16);

		const copiedNormal = copyLayerStyle(normal);
		assert.equal("photoSlot" in copiedNormal, false);
		const styledSlot = applyLayerStyle(slotTarget, copiedNormal) as BoxShape;
		assert.equal(styledSlot.photoSlot, true);
		assert.equal("label" in styledSlot, false);
		assert.equal("labelStyle" in styledSlot, false);
		assert.equal(styledSlot.color, "#FF3B30");

		const restyledSlot = applyLayerStyle(styledSlot, copiedSlot) as BoxShape;
		assert.equal(restyledSlot.photoSlot, true);
		assert.equal("labelStyle" in restyledSlot, false);
		assert.equal(restyledSlot.color, "#0A84FF");
	});

	test("shape line -> line copies tips and routing without touching length, bend, or label", () => {
		const source = createShapeLayer(
			"arrow",
			{ x: 100, y: 100, rotation: 0, width: 200, height: 0 },
			{
				color: "#FF3B30",
				strokeWidth: 10,
				strokeStyle: "dotted",
				startTip: "dot",
				endTip: "chevron",
				routing: "curved",
				bend: -50,
				shadow: crispShadow(),
			},
		) as LineShape;

		const target = createShapeLayer(
			"line",
			{ x: 400, y: 300, rotation: 0.5, width: 350, height: 0 },
			{
				color: "#000000",
				strokeWidth: 4,
				routing: "elbow",
				bend: 32,
				label: "Connector",
			},
		) as LineShape;

		const applied = applyLayerStyle(
			target,
			copyLayerStyle(source),
		) as LineShape;
		assert.equal(applied.shape, "line");
		assert.equal(applied.length, 350);
		assert.equal(applied.bend, 32);
		assert.equal(applied.label, "Connector");
		assert.deepEqual(applied.transform, target.transform);

		assert.equal(applied.color, "#FF3B30");
		assert.equal(applied.strokeWidth, 10);
		assert.equal(applied.strokeStyle, "dotted");
		assert.equal(applied.startTip, "dot");
		assert.equal(applied.endTip, "chevron");
		assert.equal(applied.routing, "curved");
		assert.deepEqual(applied.shadow, crispShadow());
	});

	test("shape box -> line transfers shared stroke/color/shadow/opacity without corrupting line fields", () => {
		const box = createShapeLayer(
			"rectangle",
			{ x: 100, y: 100, rotation: 0, width: 100, height: 100 },
			{
				color: "#34C759",
				strokeWidth: 7,
				strokeStyle: "dashed",
				fillMode: "filled",
				shadow: softShadow(),
			},
		);
		const line = createShapeLayer(
			"arrow",
			{ x: 300, y: 300, rotation: 0, width: 180, height: 0 },
			{ color: "#000000", strokeWidth: 3, endTip: "chevron" },
		) as LineShape;

		const applied = applyLayerStyle(line, copyLayerStyle(box)) as LineShape;
		assert.equal(applied.color, "#34C759");
		assert.equal(applied.strokeWidth, 7);
		assert.equal(applied.strokeStyle, "dashed");
		assert.deepEqual(applied.shadow, softShadow());
		assert.equal(applied.endTip, "chevron");
	});

	test("drawing -> drawing copies markStyle + layer opacity without touching stroke points", () => {
		const source: DrawingLayer = {
			...createDrawingLayer({
				type: "pen",
				color: "#FFD21F",
				width: 24,
				tip: "marker",
				ends: "rounded",
				points: [0, 0, 100, 0],
			}),
			opacity: 0.6,
		};
		const target: DrawingLayer = {
			...createDrawingLayer({
				type: "pen",
				color: "#18191A",
				width: 6,
				points: [10, 20, 90, 80],
			}),
			name: "Sketch",
		};

		const copied = copyLayerStyle(source);
		const applied = applyLayerStyle(target, copied) as DrawingLayer;

		assert.equal(applied.name, "Sketch");
		assert.equal(applied.blend, "multiply");
		assert.equal(applied.opacity, 0.6);
		const stroke = applied.strokes[0];
		assert.equal(stroke.type, "pen");
		if (stroke.type === "pen") {
			assert.equal(stroke.color, "#FFD21F");
			assert.equal(stroke.width, 24);
			assert.equal(stroke.tip, "marker");
			assert.equal(stroke.ends, "rounded");
			assert.deepEqual(stroke.points, target.strokes[0].points);
		}
	});

	test("redaction -> redaction copies effect without touching box size, name, or adding opacity", () => {
		const source = createRedactionBox(
			{ x: 0, y: 0, width: 100, height: 50 },
			{ type: "pixelate", size: 18 },
		);
		const target = {
			...createRedactionBox(
				{ x: 50, y: 50, width: 220, height: 90 },
				{ type: "blur", radius: 12 },
			),
			name: "License plate",
		};

		const copied = copyLayerStyle(source);
		const applied = applyLayerStyle(target, copied) as RedactionLayer;
		assert.deepEqual(applied.effect, { type: "pixelate", size: 18 });
		assert.equal(applied.name, "License plate");
		assert.equal(applied.opacity, undefined);
		if (applied.shape === "box") {
			assert.equal(applied.width, 220);
			assert.equal(applied.height, 90);
		}
		assert.equal(applyLayerStyle(applied, copied), applied);
	});

	test("image -> image copies adjustments, framing, shadow, opacity; skips cornerRadius/border on stickers and never copies uri/flipped/flippedY/name", () => {
		const source: ImageLayer = {
			...createImageLayer(CANVAS, "file:///source.jpg", 800, 600, true),
			name: "Hero",
			flipped: true,
			flippedY: true,
			adjustments: {
				brightness: 0.2,
				contrast: 0.15,
				saturation: -0.1,
				temperature: 0.3,
			},
			cornerRadius: 24,
			borderColor: "#FFFFFF",
			borderWidth: 8,
			shadow: softShadow(),
			opacity: 0.9,
		};
		const photoTarget: ImageLayer = {
			...createImageLayer(CANVAS, "file:///target.jpg", 400, 400, true),
			name: "Inset",
			flipped: false,
		};
		const stickerTarget: ImageLayer = createStickerLayer(
			CANVAS,
			"file:///sticker.png",
			200,
			200,
			false,
		);

		const copied = copyLayerStyle(source);

		const appliedPhoto = applyLayerStyle(photoTarget, copied) as ImageLayer;
		assert.equal(appliedPhoto.uri, "file:///target.jpg");
		assert.equal(appliedPhoto.name, "Inset");
		assert.equal(appliedPhoto.flipped, false);
		assert.equal(appliedPhoto.flippedY, undefined);
		assert.deepEqual(appliedPhoto.adjustments, source.adjustments);
		assert.equal(appliedPhoto.cornerRadius, 24);
		assert.equal(appliedPhoto.borderColor, "#FFFFFF");
		assert.equal(appliedPhoto.borderWidth, 8);
		assert.deepEqual(appliedPhoto.shadow, softShadow());
		assert.equal(appliedPhoto.opacity, 0.9);

		const appliedSticker = applyLayerStyle(stickerTarget, copied) as ImageLayer;
		assert.equal(appliedSticker.uri, "file:///sticker.png");
		assert.equal(appliedSticker.cornerRadius, undefined);
		assert.equal(appliedSticker.borderColor, undefined);
		assert.equal(appliedSticker.borderWidth, undefined);
		assert.deepEqual(appliedSticker.adjustments, source.adjustments);
		assert.deepEqual(appliedSticker.shadow, softShadow());
		assert.equal(appliedSticker.opacity, 0.9);
	});

	test("image chrome transfers on copy/paste style, clears from plain images, and is ignored on stickers and cutouts", () => {
		const source = withImageStyle(
			createImageLayer(CANVAS, "file:///source.jpg", 800, 600, true),
			{ chrome: { style: "browser", theme: "dark", title: "Docs" } },
		);
		const target = createImageLayer(
			CANVAS,
			"file:///target.jpg",
			400,
			400,
			true,
		);

		const copied = copyLayerStyle(source);
		const applied = applyLayerStyle(target, copied) as ImageLayer;
		assert.deepEqual(applied.chrome, {
			style: "browser",
			theme: "dark",
			title: "Docs",
		});
		assert.equal(applied.cornerRadius, source.cornerRadius);

		const plain = createImageLayer(CANVAS, "file:///plain.jpg", 500, 500, true);
		const cleared = applyLayerStyle(
			applied,
			copyLayerStyle(plain),
		) as ImageLayer;
		assert.equal("chrome" in cleared, false);

		const sticker = applyLayerStyle(
			createStickerLayer(CANVAS, "file:///sticker.png", 200, 200, false),
			copied,
		) as ImageLayer;
		assert.equal("chrome" in sticker, false);
		assert.equal(sticker.cornerRadius, undefined);

		const cut = applyLayerStyle(
			withMask(target, "file:///mask.png"),
			copied,
		) as ImageLayer;
		assert.equal("chrome" in cut, false);
		assert.equal(cut.cornerRadius, undefined);
	});

	test("a window bar's scale stays with its photo through copy/paste style", () => {
		const photo = createImageLayer(CANVAS, "file:///a.jpg", 800, 600, true);
		const source: ImageLayer = {
			...photo,
			chrome: { style: "browser", theme: "dark", title: "Docs", scale: 3 },
		};
		const target: ImageLayer = {
			...photo,
			chrome: { style: "macos", theme: "light", scale: 0.3 },
		};
		const window = { style: "browser", theme: "dark", title: "Docs" };

		const copied = copyLayerStyle(source);
		assert.deepEqual(copied.type === "image" && copied.chrome, window);
		const plain = applyLayerStyle(photo, copied) as ImageLayer;
		assert.deepEqual(plain.chrome, window);
		const scaled = applyLayerStyle(target, copied) as ImageLayer;
		assert.deepEqual(scaled.chrome, { ...window, scale: 0.3 });

		const cleared = applyLayerStyle(
			target,
			copyLayerStyle(photo),
		) as ImageLayer;
		assert.equal("chrome" in cleared, false);
	});

	test("pasting a masked style brings its window, not the target's", () => {
		const source = withImageStyle(
			createImageLayer(CANVAS, "file:///source.jpg", 800, 600, true),
			{
				chrome: { style: "browser", theme: "dark", title: "Docs" },
				shapeMask: "circle",
			},
		);
		const target = withImageStyle(
			createImageLayer(CANVAS, "file:///target.jpg", 400, 400, true),
			{ chrome: { style: "macos", theme: "light", title: "Old" } },
		);
		const applied = applyLayerStyle(
			target,
			copyLayerStyle(source),
		) as ImageLayer;
		assert.equal(applied.shapeMask, "circle");
		assert.deepEqual(applied.chrome, {
			style: "browser",
			theme: "dark",
			title: "Docs",
		});
	});

	test("image shapeMask transfers on copy/paste style and respects mutual exclusion with chrome", () => {
		const source = withImageStyle(
			createImageLayer(CANVAS, "file:///source.jpg", 800, 600, true),
			{ shapeMask: "circle" },
		);
		const chromedTarget = withImageStyle(
			createImageLayer(CANVAS, "file:///target.jpg", 400, 400, true),
			{ chrome: { style: "macos", theme: "light" } },
		);

		const copied = copyLayerStyle(source);
		assert.equal(copied.type === "image" && copied.shapeMask, "circle");
		const applied = applyLayerStyle(chromedTarget, copied) as ImageLayer;
		assert.equal(applied.shapeMask, "circle");
		assert.equal("chrome" in applied, false);
		assert.equal(applyLayerStyle(applied, copied), applied);

		const chromeSource = withImageStyle(
			createImageLayer(CANVAS, "file:///chrome.jpg", 800, 600, true),
			{ chrome: { style: "browser", theme: "dark", title: "Docs" } },
		);
		const appliedChrome = applyLayerStyle(
			applied,
			copyLayerStyle(chromeSource),
		) as ImageLayer;
		assert.equal("shapeMask" in appliedChrome, false);
		assert.deepEqual(appliedChrome.chrome, {
			style: "browser",
			theme: "dark",
			title: "Docs",
		});

		const plain = createImageLayer(CANVAS, "file:///plain.jpg", 500, 500, true);
		const plainStyle = copyLayerStyle(plain);
		assert.equal(plainStyle.type === "image" && plainStyle.shapeMask, null);
		const cleared = applyLayerStyle(applied, plainStyle) as ImageLayer;
		assert.equal("shapeMask" in cleared, false);
		assert.equal("chrome" in cleared, false);

		const sticker = applyLayerStyle(
			createStickerLayer(CANVAS, "file:///sticker.png", 200, 200, false),
			copied,
		) as ImageLayer;
		assert.equal("shapeMask" in sticker, false);

		const cut = applyLayerStyle(
			withMask(chromedTarget, "file:///mask.png"),
			copied,
		) as ImageLayer;
		assert.equal("shapeMask" in cut, false);
		assert.equal("chrome" in cut, false);
	});

	test("spotlight -> spotlight copies dim/cornerRadius/border/opacity without touching shape, size, or name", () => {
		const source: SpotlightLayer = {
			...createSpotlightLayer(
				{ x: 0, y: 0, width: 200, height: 120 },
				{
					shape: "rect",
					cornerRadius: 18,
					dimColor: "#112233",
					dimOpacity: 0.72,
					borderColor: "#FFD21F",
					borderWidth: 5,
				},
			),
			opacity: 0.8,
		};
		const targetRect: SpotlightLayer = {
			...createSpotlightLayer(
				{ x: 100, y: 100, width: 320, height: 220 },
				{ shape: "rect" },
			),
			name: "Target Spot",
		};
		const targetEllipse: SpotlightLayer = createSpotlightLayer(
			{ x: 100, y: 100, width: 240, height: 240 },
			{ shape: "ellipse" },
		);

		const copied = copyLayerStyle(source);
		const appliedRect = applyLayerStyle(targetRect, copied) as SpotlightLayer;
		assert.equal(appliedRect.shape, "rect");
		assert.equal(appliedRect.width, 320);
		assert.equal(appliedRect.height, 220);
		assert.equal(appliedRect.name, "Target Spot");
		assert.equal(appliedRect.dimColor, "#112233");
		assert.equal(appliedRect.dimOpacity, 0.72);
		assert.equal(appliedRect.cornerRadius, 18);
		assert.equal(appliedRect.borderColor, "#FFD21F");
		assert.equal(appliedRect.borderWidth, 5);
		assert.equal(appliedRect.opacity, 0.8);

		const appliedEllipse = applyLayerStyle(
			targetEllipse,
			copied,
		) as SpotlightLayer;
		assert.equal(appliedEllipse.shape, "ellipse");
		assert.equal(appliedEllipse.cornerRadius, undefined);
		assert.equal(appliedEllipse.dimColor, "#112233");
		assert.equal(appliedEllipse.borderColor, "#FFD21F");
	});

	test("loupe -> loupe copies zoom/cornerRadius/connector/border/shadow/opacity without touching shape, size, or source", () => {
		const source: LoupeLayer = {
			...createLoupeLayer(
				{ x: 0, y: 0, width: 160, height: 160 },
				{
					shape: "rect",
					cornerRadius: 22,
					zoom: 3.2,
					source: { x: 80, y: -40 },
					connector: false,
					borderColor: "#FFD21F",
					borderWidth: 6,
					shadow: crispShadow(),
				},
			),
			opacity: 0.9,
		};
		const target: LoupeLayer = {
			...createLoupeLayer(
				{ x: 200, y: 200, width: 220, height: 180 },
				{
					shape: "circle",
					source: { x: -60, y: 50 },
				},
			),
			name: "Detail zoom",
		};

		const copied = copyLayerStyle(source);
		const applied = applyLayerStyle(target, copied) as LoupeLayer;
		assert.equal(applied.shape, "circle");
		assert.equal(applied.width, 220);
		assert.equal(applied.height, 180);
		assert.deepEqual(applied.source, { x: -60, y: 50 });
		assert.equal(applied.name, "Detail zoom");
		assert.equal(applied.cornerRadius, undefined);
		assert.equal(applied.zoom, 3.2);
		assert.equal(applied.connector, false);
		assert.equal(applied.borderColor, "#FFD21F");
		assert.equal(applied.borderWidth, 6);
		assert.deepEqual(applied.shadow, crispShadow());
		assert.equal(applied.opacity, 0.9);
	});
});

describe("layerStyle blend copy and apply", () => {
	test("same-type image, text, and shape copy blend and normal clears it", () => {
		const imageSource: ImageLayer = {
			...createImageLayer(CANVAS, "file:///source.jpg", 600, 400, true),
			blend: "screen",
		};
		const imageTarget = createImageLayer(
			CANVAS,
			"file:///target.jpg",
			300,
			300,
			true,
		);
		const imageStyle = copyLayerStyle(imageSource);
		const appliedImage = applyLayerStyle(imageTarget, imageStyle) as ImageLayer;
		assert.equal(appliedImage.blend, "screen");
		assert.equal(applyLayerStyle(appliedImage, imageStyle), appliedImage);
		const clearedImage = applyLayerStyle(
			appliedImage,
			copyLayerStyle(imageTarget),
		) as ImageLayer;
		assert.equal("blend" in clearedImage, false);

		const textSource: TextLayer = {
			...createTextLayer(CANVAS, "Source"),
			blend: "darken",
		};
		const textTarget = createTextLayer(CANVAS, "Target");
		const appliedText = applyLayerStyle(
			textTarget,
			copyLayerStyle(textSource),
		) as TextLayer;
		assert.equal(appliedText.blend, "darken");
		const clearedText = applyLayerStyle(
			appliedText,
			copyLayerStyle(textTarget),
		) as TextLayer;
		assert.equal("blend" in clearedText, false);

		const shapeSource = {
			...createShapeLayer(
				"rectangle",
				{ x: 100, y: 100, rotation: 0, width: 100, height: 80 },
				{ color: "#FF3B30", strokeWidth: 4 },
			),
			blend: "overlay",
		} as BoxShape;
		const shapeTarget = createShapeLayer(
			"rectangle",
			{ x: 200, y: 150, rotation: 0, width: 120, height: 90 },
			{ color: "#000000", strokeWidth: 6 },
		);
		const appliedShape = applyLayerStyle(
			shapeTarget,
			copyLayerStyle(shapeSource),
		) as BoxShape;
		assert.equal(appliedShape.blend, "overlay");
	});

	test("drawing copy delivers a custom blend after the mark style, and normal clears it", () => {
		const markerSource: DrawingLayer = createDrawingLayer({
			type: "pen",
			color: "#FFD21F",
			width: 20,
			tip: "marker",
			points: [0, 0, 50, 0],
		});
		assert.equal(markerSource.blend, "multiply");
		const normalSource: DrawingLayer = createDrawingLayer({
			type: "pen",
			color: "#18191A",
			width: 6,
			points: [10, 20, 90, 80],
		});
		const screenSource: DrawingLayer = {
			...createDrawingLayer({
				type: "pen",
				color: "#34C759",
				width: 8,
				points: [0, 0, 40, 40],
			}),
			blend: "screen",
		};
		const target: DrawingLayer = {
			...createDrawingLayer({
				type: "pen",
				color: "#000000",
				width: 4,
				points: [0, 0, 20, 20],
			}),
			blend: "lighten",
		};

		const screenApplied = applyLayerStyle(
			target,
			copyLayerStyle(screenSource),
		) as DrawingLayer;
		assert.equal(screenApplied.blend, "screen");

		const markerApplied = applyLayerStyle(
			screenApplied,
			copyLayerStyle(markerSource),
		) as DrawingLayer;
		assert.equal(markerApplied.blend, "multiply");

		const cleared = applyLayerStyle(
			screenApplied,
			copyLayerStyle(normalSource),
		) as DrawingLayer;
		assert.equal("blend" in cleared, false);
	});

	test("cross-type copies blend between supporting types and leaves unsupported targets alone", () => {
		const shape = {
			...createShapeLayer(
				"rectangle",
				{ x: 100, y: 100, rotation: 0, width: 100, height: 80 },
				{ color: "#0A84FF", strokeWidth: 4 },
			),
			blend: "multiply",
		} as BoxShape;
		const image: ImageLayer = {
			...createImageLayer(CANVAS, "file:///image.jpg", 400, 300, true),
			blend: "lighten",
		};
		const text = createTextLayer(CANVAS, "Target");
		const appliedText = applyLayerStyle(
			text,
			copyLayerStyle(shape),
		) as TextLayer;
		assert.equal(appliedText.blend, "multiply");

		const appliedImage = applyLayerStyle(
			image,
			copyLayerStyle(shape),
		) as ImageLayer;
		assert.equal(appliedImage.blend, "multiply");

		const appliedImageToText = applyLayerStyle(
			appliedText,
			copyLayerStyle(image),
		) as TextLayer;
		assert.equal(appliedImageToText.blend, "lighten");

		const shapeWithoutBlend = createShapeLayer(
			"rectangle",
			{ x: 100, y: 100, rotation: 0, width: 100, height: 80 },
			{ color: "#0A84FF", strokeWidth: 4 },
		);
		const cleared = applyLayerStyle(
			appliedImage,
			copyLayerStyle(shapeWithoutBlend),
		) as ImageLayer;
		assert.equal("blend" in cleared, false);

		const redaction = createRedactionBox(
			{ x: 0, y: 0, width: 60, height: 40 },
			{ type: "blur", radius: 8 },
		);
		const spotlight = createSpotlightLayer({
			x: 100,
			y: 100,
			width: 200,
			height: 120,
		});
		const loupe = createLoupeLayer({
			x: 100,
			y: 100,
			width: 120,
			height: 120,
		});
		const shapeStyle = copyLayerStyle(shape);
		for (const target of [redaction, spotlight, loupe]) {
			const applied = applyLayerStyle(target, shapeStyle);
			assert.equal("blend" in applied, false, target.type);
			assert.equal(applied.blend, undefined, target.type);
		}
	});
});

describe("layerStyle cross-type transfer", () => {
	test("text -> shape transfers color, shadow, and opacity without touching shape geometry/label", () => {
		const text: TextLayer = {
			...createTextLayer(CANVAS, "Headline", {
				color: "#BF5AF2",
				shadow: crispShadow("#111111"),
			}),
			opacity: 0.7,
		};
		const shape = createShapeLayer(
			"rectangle",
			{ x: 100, y: 100, rotation: 0, width: 200, height: 100 },
			{ color: "#FFFFFF", strokeWidth: 5, fillMode: "tinted", label: "Box" },
		) as BoxShape;

		const applied = applyLayerStyle(shape, copyLayerStyle(text)) as BoxShape;
		assert.equal(applied.color, "#BF5AF2");
		assert.deepEqual(applied.shadow, crispShadow("#111111"));
		assert.equal(applied.opacity, 0.7);
		assert.equal(applied.strokeWidth, 5);
		assert.equal(applied.fillMode, "tinted");
		assert.equal(applied.label, "Box");
	});

	test("shape -> text transfers color, shadow, and opacity without touching font/text", () => {
		const shape = {
			...createShapeLayer(
				"ellipse",
				{ x: 100, y: 100, rotation: 0, width: 120, height: 120 },
				{ color: "#0A84FF", strokeWidth: 6, shadow: null },
			),
			opacity: 0.65,
		};
		const text = createTextLayer(CANVAS, "Keep me", {
			font: "serif",
			color: "#FFFFFF",
			shadow: softShadow(),
		});

		const applied = applyLayerStyle(text, copyLayerStyle(shape)) as TextLayer;
		assert.equal(applied.text, "Keep me");
		assert.equal(applied.font, "serif");
		assert.equal(applied.color, "#0A84FF");
		assert.equal(applied.shadow, undefined);
		assert.equal(applied.opacity, 0.65);
	});

	test("drawing -> shape transfers color and opacity without wiping shape shadow", () => {
		const drawing: DrawingLayer = {
			...createDrawingLayer({
				type: "pen",
				color: "#34C759",
				width: 10,
				points: [0, 0, 50, 50],
			}),
			opacity: 0.8,
		};
		const shape = createShapeLayer(
			"rectangle",
			{ x: 100, y: 100, rotation: 0, width: 100, height: 100 },
			{ color: "#000000", strokeWidth: 4, shadow: softShadow() },
		);

		const applied = applyLayerStyle(shape, copyLayerStyle(drawing)) as BoxShape;
		assert.equal(applied.color, "#34C759");
		assert.equal(applied.opacity, 0.8);
		assert.deepEqual(applied.shadow, softShadow());
	});

	test("blur redaction -> shape is a no-op; solid redaction -> shape transfers color only", () => {
		const blur = createRedactionBox(
			{ x: 0, y: 0, width: 50, height: 50 },
			{ type: "blur", radius: 10 },
		);
		const solid = createRedactionBox(
			{ x: 0, y: 0, width: 50, height: 50 },
			{ type: "solid", color: "#FF3B30" },
		);
		const shape = {
			...createShapeLayer(
				"rectangle",
				{ x: 100, y: 100, rotation: 0, width: 100, height: 100 },
				{ color: "#000000", strokeWidth: 4, shadow: softShadow() },
			),
			opacity: 0.5,
		};

		assert.equal(applyLayerStyle(shape, copyLayerStyle(blur)), shape);

		const fromSolid = applyLayerStyle(shape, copyLayerStyle(solid)) as BoxShape;
		assert.equal(fromSolid.color, "#FF3B30");
		assert.deepEqual(fromSolid.shadow, softShadow());
		assert.equal(fromSolid.opacity, 0.5);
	});

	test("text -> solid redaction updates color; text -> blur redaction is a no-op", () => {
		const text = createTextLayer(CANVAS, "Hi", { color: "#0A84FF" });
		const solid = createRedactionBox(
			{ x: 0, y: 0, width: 80, height: 40 },
			{ type: "solid", color: "#000000" },
		);
		const blur = createRedactionBox(
			{ x: 0, y: 0, width: 80, height: 40 },
			{ type: "blur", radius: 12 },
		);

		const style = copyLayerStyle(text);
		const appliedSolid = applyLayerStyle(solid, style) as RedactionLayer;
		assert.deepEqual(appliedSolid.effect, { type: "solid", color: "#0A84FF" });
		assert.equal(appliedSolid.opacity, undefined);
		assert.equal(applyLayerStyle(blur, style), blur);
	});
});

describe("pasteLayerStyle (document edit)", () => {
	test("applies across multi-selection while skipping locked layers and returning document on no-op", () => {
		const source = createTextLayer(CANVAS, "Source", {
			color: "#FF3B30",
			shadow: crispShadow(),
		});
		const unlockedText = createTextLayer(CANVAS, "Unlocked", {
			color: "#FFFFFF",
			shadow: null,
		});
		const lockedText: TextLayer = {
			...createTextLayer(CANVAS, "Locked", {
				color: "#FFFFFF",
				shadow: null,
			}),
			locked: true,
		};
		const unlockedShape = createShapeLayer(
			"rectangle",
			{ x: 100, y: 100, rotation: 0, width: 100, height: 100 },
			{ color: "#000000", strokeWidth: 4 },
		);

		const document = docWith(source, unlockedText, lockedText, unlockedShape);
		const style = copyLayerStyle(source);

		// All-locked selection is a reference-equal no-op.
		assert.equal(
			pasteLayerStyle(document, [lockedText.id], style, defaultLayerBox),
			document,
		);

		// Multi-selection updates unlocked targets in one document update.
		const next = pasteLayerStyle(
			document,
			[unlockedText.id, lockedText.id, unlockedShape.id],
			style,
			defaultLayerBox,
		);
		assert.notEqual(next, document);
		assert.equal((next.layers[1] as TextLayer).color, "#FF3B30");
		assert.equal((next.layers[2] as TextLayer).color, "#FFFFFF");
		assert.equal((next.layers[3] as BoxShape).color, "#FF3B30");
		assert.deepEqual((next.layers[3] as BoxShape).shadow, crispShadow());
	});
});

describe("image crop is not part of copied style", () => {
	test("copying from a cropped image omits crop and applying style keeps the target's crop", () => {
		const crop = { x: 0.1, y: 0.1, width: 0.5, height: 0.5 };
		const targetCrop = { x: 0.25, y: 0.25, width: 0.25, height: 0.25 };
		const source: ImageLayer = {
			...createImageLayer(CANVAS, "file:///source.jpg", 800, 600, true),
			crop,
		};
		const copied = copyLayerStyle(source);
		assert.equal("crop" in copied, false);
		const target: ImageLayer = {
			...createImageLayer(CANVAS, "file:///target.jpg", 800, 600, true),
			crop: targetCrop,
		};
		const applied = applyLayerStyle(target, copied) as ImageLayer;
		assert.deepEqual(applied.crop, targetCrop);
	});
});
