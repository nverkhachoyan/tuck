/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { createDrawingLayer } from "../../layers/drawing/drawing";
import {
	createImageLayer,
	createStickerLayer,
	withImageStyle,
} from "../../layers/image/image";
import { withMask } from "../../layers/image/mask";
import { createRedactionBox } from "../../layers/redaction/redaction";
import { crispShadow, softShadow } from "../../layers/shadow";
import { createShapeLayer } from "../../layers/shape/shape";
import { createTextLayer } from "../../layers/text/text";
import type { DocumentBackground } from "../background";
import { createBlankDocument, type EditorDocument } from "../document";
import {
	BUILT_IN_SWATCH_COLORS,
	documentColors,
	isBuiltInSwatchColor,
	MAX_DOCUMENT_COLORS,
	normalizeHexColor,
} from "../documentColors";

const CANVAS = { width: 1080, height: 1080 };

function docWith(
	layers: EditorDocument["layers"],
	background: DocumentBackground = null,
): EditorDocument {
	return {
		...createBlankDocument(CANVAS.width, CANVAS.height, background),
		layers,
	};
}

describe("normalizeHexColor & isBuiltInSwatchColor", () => {
	test("normalizes valid 6-digit hex colors to uppercase and rejects invalid values", () => {
		assert.equal(normalizeHexColor("#bf5af2"), "#BF5AF2");
		assert.equal(normalizeHexColor("#123456"), "#123456");
		assert.equal(normalizeHexColor("#FFF"), null);
		assert.equal(normalizeHexColor("BF5AF2"), null);
		assert.equal(normalizeHexColor("#GGGGGG"), null);
		assert.equal(normalizeHexColor(null), null);
		assert.equal(normalizeHexColor(undefined), null);
		assert.equal(normalizeHexColor(42), null);
	});

	test("detects the 6 built-in swatches case-insensitively", () => {
		for (const swatch of BUILT_IN_SWATCH_COLORS) {
			assert.equal(isBuiltInSwatchColor(swatch), true);
			assert.equal(isBuiltInSwatchColor(swatch.toLowerCase()), true);
		}
		assert.equal(isBuiltInSwatchColor("#BF5AF2"), false);
		assert.equal(isBuiltInSwatchColor("not-a-hex"), false);
	});
});

describe("documentColors", () => {
	test("returns empty for a blank canvas or built-in-only layers", () => {
		assert.deepEqual(documentColors(docWith([], null)), []);
		assert.deepEqual(documentColors(docWith([], "#FFFFFF")), []);
		const text = createTextLayer(CANVAS, "Hi", {
			color: "#ff3b30",
			outlineColor: "#000000",
			backgroundColor: "#ffd60a",
			shadow: {
				color: "#000000",
				opacity: 0.4,
				blur: 10,
				offsetX: 0,
				offsetY: 2,
			},
		});
		assert.deepEqual(documentColors(docWith([text], "#0a84ff")), []);
	});

	test("extracts colors from text, shape, drawing, redaction, image, and canvas background", () => {
		const text = createTextLayer(CANVAS, "Note", {
			color: "#aa1122",
			outlineColor: "#bb2233",
			backgroundColor: "#cc3344",
			shadow: {
				color: "#dd4455",
				opacity: 0.5,
				blur: 8,
				offsetX: 0,
				offsetY: 2,
			},
		});
		const shape = createShapeLayer(
			"rectangle",
			{ x: 540, y: 540, rotation: 0, width: 300, height: 200 },
			{
				color: "#11aa22",
				strokeWidth: 8,
				fillMode: "filled",
				fill: "#22bb33",
				label: "Step",
				labelStyle: { color: "#33cc44" },
			},
		);
		const drawing = createDrawingLayer({
			type: "pen",
			color: "#4455ee",
			width: 12,
			points: [0, 0, 100, 100],
		});
		drawing.strokes.push({ type: "eraser", width: 20, points: [0, 0, 50, 50] });
		const redaction = createRedactionBox(
			{ x: 0, y: 0, width: 100, height: 100 },
			{ type: "solid", color: "#5566ff" },
		);
		const blurRedaction = createRedactionBox(
			{ x: 10, y: 10, width: 100, height: 100 },
			{ type: "blur", radius: 12 },
		);
		const image = createImageLayer(CANVAS, "file:///photo.jpg", 800, 600, true);

		const document = docWith(
			[image, text, shape, drawing, redaction, blurRedaction],
			"#123456",
		);
		const colors = documentColors(document);

		// All 10 unique custom colors exist across sources; capped at 8, ordered by
		// recency when counts tie (redaction > drawing > shape > text > background).
		assert.equal(colors.length, MAX_DOCUMENT_COLORS);
		assert.deepEqual(colors, [
			"#5566FF",
			"#4455EE",
			"#11AA22",
			"#22BB33",
			"#33CC44",
			"#AA1122",
			"#BB2233",
			"#CC3344",
		]);
		// Canvas background is included when within the 8-color cap.
		assert.deepEqual(documentColors(docWith([image], "#123456")), ["#123456"]);
	});

	test("skips hidden layers and outline-only shape fills", () => {
		const visible = createTextLayer(CANVAS, "Visible", { color: "#112233" });
		const hidden = {
			...createTextLayer(CANVAS, "Hidden", { color: "#998877" }),
			hidden: true,
		};
		const outlineBox = {
			...createShapeLayer(
				"rectangle",
				{ x: 540, y: 540, rotation: 0, width: 200, height: 100 },
				{ color: "#445566", strokeWidth: 6 },
			),
			// Simulate an unnormalized legacy box carrying an unused fill while outline-only.
			fill: "#AABBCC",
		};
		assert.deepEqual(documentColors(docWith([visible, hidden, outlineBox])), [
			"#445566",
			"#112233",
		]);
	});

	test("deduplicates case-insensitively and sorts by frequency then most recent layer", () => {
		const earlyPopular = createTextLayer(CANVAS, "One", { color: "#aa00aa" });
		const singleRecent = createTextLayer(CANVAS, "Two", { color: "#00aa99" });
		const secondPopular = createShapeLayer(
			"ellipse",
			{ x: 540, y: 540, rotation: 0, width: 120, height: 120 },
			{ color: "#AA00AA", strokeWidth: 6 },
		);
		// Multi-stroke drawing with 4 strokes of one color counts as 1 source, not 4.
		const multiStroke = createDrawingLayer({
			type: "pen",
			color: "#ff8800",
			width: 10,
			points: [0, 0, 10, 10],
		});
		for (let i = 0; i < 3; i++) {
			multiStroke.strokes.push({
				type: "pen",
				color: "#FF8800",
				width: 10,
				points: [i * 10, 0, i * 10 + 10, 10],
			});
		}

		const document = docWith(
			[earlyPopular, singleRecent, secondPopular, multiStroke],
			"#334455",
		);
		assert.deepEqual(documentColors(document), [
			"#AA00AA", // count 2
			"#FF8800", // count 1, topmost layer (index 3)
			"#00AA99", // count 1, layer index 1
			"#334455", // count 1, background (order 0)
		]);
	});

	test("supports custom exclude lists case-insensitively", () => {
		const text = createTextLayer(CANVAS, "Custom", {
			color: "#FFFFFF",
			outlineColor: "#bf5af2",
			backgroundColor: "#123456",
			shadow: null,
		});
		const document = docWith([text]);
		assert.deepEqual(documentColors(document, []), [
			"#FFFFFF",
			"#BF5AF2",
			"#123456",
		]);
		assert.deepEqual(documentColors(document, ["#ffffff", "#BF5AF2"]), [
			"#123456",
		]);
	});

	test("caps at 8 colors even when more than 8 custom colors exist", () => {
		const hexes = [
			"#110000",
			"#220000",
			"#330000",
			"#440000",
			"#550000",
			"#660000",
			"#770000",
			"#880000",
			"#990000",
			"#AA0000",
		];
		const layers = hexes.map((color) =>
			createTextLayer(CANVAS, color, { color }),
		);
		assert.deepEqual(documentColors(docWith(layers)), [
			"#AA0000",
			"#990000",
			"#880000",
			"#770000",
			"#660000",
			"#550000",
			"#440000",
			"#330000",
		]);
	});

	test("extracts custom shadow colors from visible box and line shapes", () => {
		const shadowedBox = createShapeLayer(
			"callout",
			{ x: 540, y: 540, rotation: 0, width: 300, height: 180 },
			{
				color: "#FFFFFF",
				strokeWidth: 8,
				shadow: softShadow("#5b3cc4"),
			},
		);
		const shadowedArrow = createShapeLayer(
			"arrow",
			{ x: 540, y: 540, rotation: 0, width: 320, height: 0 },
			{
				color: "#000000",
				strokeWidth: 10,
				shadow: crispShadow("#2e7d32"),
			},
		);
		const defaultBlackShadow = createShapeLayer(
			"badge",
			{ x: 200, y: 200, rotation: 0, width: 80, height: 80 },
			{
				color: "#FF3B30",
				strokeWidth: 6,
				shadow: softShadow("#000000"),
			},
		);
		const hiddenShadowed = {
			...createShapeLayer(
				"rectangle",
				{ x: 100, y: 100, rotation: 0, width: 120, height: 120 },
				{ color: "#FFFFFF", strokeWidth: 6, shadow: softShadow("#abcdef") },
			),
			hidden: true,
		};

		assert.deepEqual(
			documentColors(
				docWith([
					shadowedBox,
					shadowedArrow,
					defaultBlackShadow,
					hiddenShadowed,
				]),
			),
			["#2E7D32", "#5B3CC4"],
		);
	});

	test("extracts custom border and shadow colors from visible image layers and stickers", () => {
		const framedPhoto = withImageStyle(
			createImageLayer(CANVAS, "file:///photo.jpg", 1200, 900, true),
			{
				cornerRadius: 24,
				borderColor: "#e63946",
				borderWidth: 12,
				shadow: softShadow("#1d3557"),
			},
		);
		const shadowedSticker = withImageStyle(
			createStickerLayer(CANVAS, "file:///sticker.png", 512, 512, false),
			{
				shadow: crispShadow("#2a9d8f"),
			},
		);
		// Cutout keeps its shadow color, while ignored border colors are skipped.
		const cutImage = withMask(
			withImageStyle(
				createImageLayer(CANVAS, "file:///cut.jpg", 1000, 1000, true),
				{
					borderColor: "#998877",
					borderWidth: 8,
					shadow: softShadow("#f4a261"),
				},
			),
			"file:///mask.png",
		);
		const hiddenFramed = {
			...withImageStyle(
				createImageLayer(CANVAS, "file:///hidden.jpg", 800, 600, true),
				{
					borderColor: "#abcdef",
					borderWidth: 8,
					shadow: softShadow("#fedcba"),
				},
			),
			hidden: true,
		};

		assert.deepEqual(
			documentColors(
				docWith([framedPhoto, shadowedSticker, cutImage, hiddenFramed]),
			),
			["#F4A261", "#2A9D8F", "#E63946", "#1D3557"],
		);
	});

	test("extracts all non-built-in gradient stop colors from linear gradient backdrops", () => {
		const threeStop = docWith([], {
			type: "linear",
			angle: 135,
			colors: ["#ff6b6b", "#ffffff", "#ffd166"],
		});
		assert.deepEqual(documentColors(threeStop), ["#FF6B6B", "#FFD166"]);

		// A gradient sharing a color with a layer boosts that color's frequency count.
		const text = createTextLayer(CANVAS, "Headline", { color: "#38c6f4" });
		const withOcean = docWith([text], {
			type: "linear",
			angle: 90,
			colors: ["#2f6bff", "#38c6f4"],
		});
		assert.deepEqual(documentColors(withOcean), ["#38C6F4", "#2F6BFF"]);
	});
});
