import {
	addLayerOnTop,
	type EditorDocument,
	findLayer,
	replaceLayer,
} from "../../document/document";
import type { Rect } from "../../document/geometry";
import {
	createTextLayer,
	supportsFontWeight,
	type TextLayerEdit,
	type TextLayerStyle,
} from "./text";

/** On top, placed by `createTextLayer`. */
export function addTextLayer(
	document: EditorDocument,
	text: string,
	style?: Partial<TextLayerStyle>,
	area?: Rect,
): EditorDocument {
	return addLayerOnTop(document, createTextLayer(document, text, style, area));
}

export function updateTextLayer(
	document: EditorDocument,
	id: string,
	patch: TextLayerEdit,
): EditorDocument {
	const target = findLayer(document, id);
	if (target?.type !== "text") return document;
	const next = { ...target, ...patch };
	if (next.fontWeight === undefined || !supportsFontWeight(next.font)) {
		delete next.fontWeight;
	}
	const keys = Object.keys(patch) as (keyof TextLayerEdit)[];
	if (
		keys.every((key) => target[key] === next[key]) &&
		target.fontWeight === next.fontWeight
	) {
		return document;
	}
	return replaceLayer(document, target, next);
}
