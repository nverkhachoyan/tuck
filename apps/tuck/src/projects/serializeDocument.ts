import type { EditorDocument } from "@/editor/core";

type Layer = EditorDocument["layers"][number];
type DrawingLayer = Extract<Layer, { type: "drawing" }>;
type Stroke = DrawingLayer["strokes"][number];
type RedactionLayer = Extract<Layer, { type: "redaction" }>;
type RedactionStrokesLayer = Extract<RedactionLayer, { shape: "strokes" }>;
type MaskStroke = RedactionStrokesLayer["strokes"][number];

// Immutable layers and strokes repeat unchanged across saves, so caching their
// JSON avoids re-stringifying megabytes of stroke coordinates on every autosave.
const layerJson = new WeakMap<Layer, string>();
const strokeJson = new WeakMap<Stroke | MaskStroke, string>();

function serializeStroke(stroke: Stroke | MaskStroke): string {
	let json = strokeJson.get(stroke);
	if (json === undefined) {
		json = JSON.stringify(stroke);
		strokeJson.set(stroke, json);
	}
	return json;
}

function serializeLayer(layer: Layer): string {
	let json = layerJson.get(layer);
	if (json !== undefined) return json;
	if (
		(layer.type === "drawing" ||
			(layer.type === "redaction" && layer.shape === "strokes")) &&
		layer.strokes.length > 0
	) {
		const { strokes, ...rest } = layer;
		const head = JSON.stringify(rest);
		json = `${head.slice(0, -1)},"strokes":[${strokes.map(serializeStroke).join(",")}]}`;
	} else {
		json = JSON.stringify(layer);
	}
	layerJson.set(layer, json);
	return json;
}

/**
 * Serializes `document` to JSON, reusing cached JSON for unchanged layers and
 * strokes so large drawings don't block the JS thread during autosave.
 */
export function serializeDocument(document: EditorDocument): string {
	const { layers, ...rest } = document;
	const head = JSON.stringify(rest);
	return `${head.slice(0, -1)},"layers":[${layers.map(serializeLayer).join(",")}]}`;
}
