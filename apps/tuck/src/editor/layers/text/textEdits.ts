import {
	addLayerOnTop,
	type EditorDocument,
	findLayer,
	replaceLayer,
} from "../../document/document";
import type { Rect } from "../../document/geometry";
import { shadowsEqual } from "../shadow";
import {
	createTextLayer,
	normalizeTextLayer,
	type TextLayer,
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

function textEditsEqual(a: TextLayer, b: TextLayer): boolean {
	return (
		a.text === b.text &&
		a.font === b.font &&
		a.fontWeight === b.fontWeight &&
		a.color === b.color &&
		a.outlineColor === b.outlineColor &&
		a.outlineWidth === b.outlineWidth &&
		a.backgroundColor === b.backgroundColor &&
		a.backgroundStyle === b.backgroundStyle &&
		a.backgroundRadius === b.backgroundRadius &&
		a.backgroundOpacity === b.backgroundOpacity &&
		a.align === b.align &&
		a.lineHeight === b.lineHeight &&
		a.letterSpacing === b.letterSpacing &&
		a.textCase === b.textCase &&
		shadowsEqual(a.shadow, b.shadow)
	);
}

export function updateTextLayer(
	document: EditorDocument,
	id: string,
	patch: TextLayerEdit,
): EditorDocument {
	const target = findLayer(document, id);
	if (target?.type !== "text") return document;
	if (Object.keys(patch).length === 0) return document;
	const next = normalizeTextLayer({ ...target, ...patch });
	if (textEditsEqual(target, next)) {
		return document;
	}
	return replaceLayer(document, target, next);
}
