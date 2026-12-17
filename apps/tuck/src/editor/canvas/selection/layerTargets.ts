import { makeMutable } from "react-native-reanimated";
import type { EditorDocument } from "../../document/document";
import { assertNever } from "../../document/values";
import type { Layer } from "../../layers/layer";
import { isLine, supportsCornerRadius } from "../../layers/shape/shape";
import { isFilledShape, shapeOutline } from "../../layers/shape/shapeGeometry";
import type { MaskStroke } from "../../layers/strokes";
import type { ResizeMode } from "./handleGeometry";
import {
	HIT_PADDING_PX,
	type LayerTarget,
	type ShapeFillHit,
	type Shared,
} from "./hitTest";
import { layerBounds } from "./layerBounds";

// `viewScale` is screen pixels per document unit and must be > 0.
export function layerTargets(
	document: EditorDocument,
	viewScale: number,
): LayerTarget[] {
	return document.layers
		.filter((layer) => !layer.hidden)
		.map((layer) => {
			const hitPadding = HIT_PADDING_PX / (viewScale * layer.transform.scaleX);
			return {
				id: layer.id,
				transform: layer.transform,
				box: layerBounds(layer),
				hitBox: layer.locked ? null : layerBounds(layer, hitPadding),
				hitPadding,
				strokes: layer.locked ? null : sharedStrokes(layer),
				fillShape: layer.locked ? null : layerFillShape(layer),
				clipped: isClippedToCanvas(layer),
				resizeMode: resizeMode(layer),
				anchored: isAnchored(layer),
			};
		});
}

// A locked image is the photo, drawn and hit only within the canvas.
export function isClippedToCanvas(layer: Layer): boolean {
	switch (layer.type) {
		case "image":
			return layer.locked;
		case "text":
		case "drawing":
		case "redaction":
		case "shape":
			return false;
		default:
			return assertNever(layer);
	}
}

function isAnchored(layer: Layer): boolean {
	switch (layer.type) {
		case "redaction":
			return true;
		case "image":
		case "text":
		case "drawing":
		case "shape":
			return false;
		default:
			return assertNever(layer);
	}
}

export function resizeMode(layer: Layer): ResizeMode {
	switch (layer.type) {
		case "redaction":
			return layer.shape === "box" ? "box" : "none";
		case "shape":
			return isLine(layer) ? "endpoints" : "box";
		case "image":
		case "text":
			return layer.resizable ? "stretch" : "none";
		case "drawing":
			return "none";
		default:
			return assertNever(layer);
	}
}

const shared = new WeakMap<object, Shared<unknown>>();

// Wraps immutable stroke arrays once so the UI thread reads them by reference
// rather than re-copying them on every document update.
export function shareOnce<T extends object>(value: T): Shared<T> {
	let handle = shared.get(value);
	if (!handle) {
		handle = makeMutable(value);
		shared.set(value, handle);
	}
	return handle as Shared<T>;
}

function sharedStrokes(layer: Layer): Shared<MaskStroke[]> | null {
	const strokes = layerStrokes(layer);
	return strokes ? shareOnce(strokes) : null;
}

function layerFillShape(layer: Layer): ShapeFillHit | null {
	if (layer.type !== "shape" || !isFilledShape(layer)) return null;
	return {
		shape: layer.shape,
		halfWidth: layer.width / 2,
		halfHeight: layer.height / 2,
		cornerRadius: supportsCornerRadius(layer.shape)
			? (layer.cornerRadius ?? 0)
			: 0,
		...(layer.sides !== undefined ? { sides: layer.sides } : {}),
		...(layer.points !== undefined ? { points: layer.points } : {}),
		...(layer.innerRatio !== undefined ? { innerRatio: layer.innerRatio } : {}),
	};
}

function layerStrokes(layer: Layer): MaskStroke[] | null {
	switch (layer.type) {
		case "drawing":
			return layer.strokes;
		case "redaction":
			return layer.shape === "strokes" ? layer.strokes : null;
		case "shape":
			return isFilledShape(layer) ? null : shapeOutline(layer);
		case "image":
		case "text":
			return null;
		default:
			return assertNever(layer);
	}
}
