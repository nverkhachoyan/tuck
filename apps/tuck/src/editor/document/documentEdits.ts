import { clampCanvasSide } from "./canvasSize.ts";
import type { EditorDocument } from "./document.ts";
import {
	documentFraming,
	type Framing,
	framingsEqual,
	reframeDocument,
} from "./framing.ts";
import type { Size } from "./geometry.ts";

export function reframe(
	document: EditorDocument,
	framing: Framing,
	turnLayers: boolean,
): EditorDocument {
	if (framingsEqual(documentFraming(document), framing)) return document;
	return reframeDocument(document, framing, turnLayers);
}

/** Resized about its center, so what's on the canvas stays in the middle. */
export function resizeCanvas(
	document: EditorDocument,
	size: Partial<Size>,
): EditorDocument {
	const width = clampCanvasSide(
		size.width ?? document.width,
		document.width,
		document.height,
	);
	const height = clampCanvasSide(
		size.height ?? document.height,
		document.height,
		width,
	);
	const framing = documentFraming(document);
	const { transform } = framing;
	return reframe(
		document,
		{
			...framing,
			width,
			height,
			transform: {
				...transform,
				x: transform.x + Math.round((width - document.width) / 2),
				y: transform.y + Math.round((height - document.height) / 2),
			},
		},
		false,
	);
}

export function setBackground(
	document: EditorDocument,
	background: string | null,
): EditorDocument {
	if (document.background === background) return document;
	return { ...document, background };
}
