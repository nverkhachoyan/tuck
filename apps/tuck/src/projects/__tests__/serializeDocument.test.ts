/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	createBlankDocument,
	createDrawingLayer,
	createRedactionStrokes,
	createShapeLayer,
	createTextLayer,
	type EditorDocument,
} from "@/editor/core";
import { serializeDocument } from "../serializeDocument";

describe("serializeDocument", () => {
	test("matches JSON.stringify across all layer kinds and incremental drawing updates", () => {
		const base = createBlankDocument(1080, 1920, "#ffffff");
		const strokeA = {
			type: "pen" as const,
			color: "#E63946",
			width: 10,
			points: [0, 0, 10, 20, 30, 40],
			widths: [60, 75, 80],
		};
		const strokeB = {
			type: "pen" as const,
			color: "#1D3557",
			width: 12,
			points: [5, 5, 25, 35],
		};
		const drawing = createDrawingLayer(strokeA);
		const redaction = createRedactionStrokes(
			{ type: "pen", width: 24, points: [10, 10, 50, 50] },
			{ type: "blur", radius: 18 },
		);
		const shape = createShapeLayer(
			"rectangle",
			{
				x: 100,
				y: 100,
				width: 200,
				height: 120,
				rotation: 0,
			},
			{ color: "#2A9D8F", strokeWidth: 6 },
		);
		const text = createTextLayer({ width: 1080, height: 1920 }, "Hello");

		const doc1: EditorDocument = {
			...base,
			layers: [shape, text, drawing, redaction],
		};
		const json1 = serializeDocument(doc1);
		assert.deepEqual(JSON.parse(json1), JSON.parse(JSON.stringify(doc1)));
		// Deterministic across repeated calls (cache hit path).
		assert.equal(serializeDocument(doc1), json1);

		// Appending a stroke to an existing drawing reuses cached previous strokes and layers.
		const doc2: EditorDocument = {
			...doc1,
			layers: [
				shape,
				text,
				{ ...drawing, strokes: [...drawing.strokes, strokeB] },
				redaction,
			],
		};
		const json2 = serializeDocument(doc2);
		assert.deepEqual(JSON.parse(json2), JSON.parse(JSON.stringify(doc2)));
		assert.notEqual(json2, json1);
	});
});
