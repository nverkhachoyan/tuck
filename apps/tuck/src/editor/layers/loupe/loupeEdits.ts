import {
	addLayerOnTop,
	type EditorDocument,
	findLayer,
	replaceLayer,
} from "../../document/document";
import type { Rect } from "../../document/geometry";
import {
	createLoupeLayer,
	type LoupeEdit,
	type LoupeStyle,
	restyleLoupe,
} from "./loupe";

/** Adds a loupe layer on top when `area` has positive width and height. */
export function addLoupe(
	document: EditorDocument,
	area: Rect,
	style?: Partial<LoupeStyle>,
): EditorDocument {
	if (area.width <= 0 || area.height <= 0) return document;
	return addLayerOnTop(document, createLoupeLayer(area, style));
}

export function setLoupeStyle(
	document: EditorDocument,
	id: string,
	patch: LoupeEdit,
): EditorDocument {
	const target = findLayer(document, id);
	if (target?.type !== "loupe") return document;
	return replaceLayer(document, target, restyleLoupe(target, patch));
}
