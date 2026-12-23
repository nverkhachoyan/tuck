/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { createDocumentFromImage } from "../../../document/document";
import { createDrawingLayer } from "../../../layers/drawing/drawing";
import type { ImageLayer } from "../../../layers/image/image";
import {
	createRedactionBox,
	createRedactionStrokes,
} from "../../../layers/redaction/redaction";
import { createShapeLayer } from "../../../layers/shape/shape";
import { createTextLayer } from "../../../layers/text/text";
import { layerControl, resizeMode } from "../layerTargets";

const landscape = () =>
	createDocumentFromImage("file:///photo.jpg", 1200, 900, true);

describe("layerControl", () => {
	const attached = (endAnchor: "left" | "top") =>
		createShapeLayer(
			"arrow",
			{ x: 0, y: 0, rotation: Math.atan2(200, 400), width: 447.2, height: 0 },
			{
				color: "#FF3B30",
				strokeWidth: 8,
				routing: "elbow",
				bend: 80,
				startBinding: { layerId: "a", anchor: "right" },
				endBinding: { layerId: "b", anchor: endAnchor },
			},
		);

	test("sits on an elbow's middle run, off the line between its ends", () => {
		const { mode, point } = layerControl(attached("left"));
		assert.equal(mode, "bend");
		assert.ok(Math.abs(point.x - 80 * (400 / Math.hypot(400, 200))) < 1e-6);
		assert.ok(Math.abs(point.y + 80 * (200 / Math.hypot(400, 200))) < 1e-6);
	});

	test("is left out where an elbow has no run to move", () => {
		assert.equal(layerControl(attached("top")).mode, "none");
	});
});

describe("resizeMode", () => {
	test("returns textWidth for text layers and falls back to stretch only for legacy resizable text", () => {
		const doc = landscape();
		const autoText = createTextLayer(doc, "Hello");
		const fixedText = { ...autoText, widthMode: "fixed" as const };
		const explicitFalse = { ...autoText, resizable: false };
		const legacyStretched = { ...autoText, resizable: true };

		assert.equal(resizeMode(autoText), "textWidth");
		assert.equal(resizeMode(fixedText), "textWidth");
		assert.equal(resizeMode(explicitFalse), "textWidth");
		assert.equal(resizeMode(legacyStretched), "stretch");
	});

	test("maps images, shapes, redactions, and drawings to their resize modes", () => {
		const doc = landscape();
		const photo = doc.layers[0] as ImageLayer;
		assert.equal(resizeMode(photo), "none");
		assert.equal(resizeMode({ ...photo, resizable: true }), "stretch");

		const rect = createShapeLayer(
			"rectangle",
			{ x: 0, y: 0, rotation: 0, width: 100, height: 60 },
			{ color: "#FF3B30", strokeWidth: 8 },
		);
		const arrow = createShapeLayer(
			"arrow",
			{ x: 0, y: 0, rotation: 0, width: 100, height: 0 },
			{ color: "#FF3B30", strokeWidth: 8 },
		);
		assert.equal(resizeMode(rect), "box");
		assert.equal(resizeMode(arrow), "endpoints");

		const redactionBox = createRedactionBox(
			{ x: 0, y: 0, width: 80, height: 40 },
			{ type: "solid", color: "#000000" },
		);
		const redactionStrokes = createRedactionStrokes(
			{ type: "pen", width: 16, points: [0, 0, 40, 40] },
			{ type: "solid", color: "#000000" },
		);
		assert.equal(resizeMode(redactionBox), "box");
		assert.equal(resizeMode(redactionStrokes), "none");

		const drawing = createDrawingLayer({
			type: "pen",
			color: "#FF3B30",
			width: 8,
			points: [0, 0, 40, 40],
		});
		assert.equal(resizeMode(drawing), "none");
	});
});
