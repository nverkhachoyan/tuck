import {
	addLayerOnTop,
	type EditorDocument,
	findLayer,
	replaceLayer,
} from "../../document/document";
import type { Rect } from "../../document/geometry";
import {
	createSpotlightLayer,
	restyleSpotlight,
	type SpotlightEdit,
	type SpotlightStyle,
} from "./spotlight";

/** Adds a spotlight layer on top when `area` has positive width and height. */
export function addSpotlight(
	document: EditorDocument,
	area: Rect,
	style?: Partial<SpotlightStyle>,
): EditorDocument {
	if (area.width <= 0 || area.height <= 0) return document;
	return addLayerOnTop(document, createSpotlightLayer(area, style));
}

export function setSpotlightStyle(
	document: EditorDocument,
	id: string,
	patch: SpotlightEdit,
): EditorDocument {
	const target = findLayer(document, id);
	if (target?.type !== "spotlight") return document;
	return replaceLayer(document, target, restyleSpotlight(target, patch));
}
