import { clampCanvasSide } from "./canvasSize.ts";
import { type EditorDocument, findLayer, replaceLayer } from "./document.ts";
import {
	documentFraming,
	type Framing,
	framingAnchor,
	framingsEqual,
	reframeDocument,
} from "./framing.ts";
import { normalizeAngle, type Size } from "./geometry.ts";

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

/**
 * Mirrors image `id` left to right. The photo the canvas is framed around takes
 * the layers over it along, as it does in Crop; any other stays in its place.
 */
export function flipImage(
	document: EditorDocument,
	id: string,
): EditorDocument {
	const target = findLayer(document, id);
	if (target?.type !== "image") return document;
	const flipped = !target.flipped;
	const transform = {
		...target.transform,
		rotation: normalizeAngle(0 - target.transform.rotation),
	};
	if (framingAnchor(document).layer === target) {
		const x = document.width - transform.x;
		return reframeDocument(
			document,
			{
				...documentFraming(document),
				flipped,
				transform: { ...transform, x },
			},
			false,
		);
	}
	if (target.locked) return document;
	return replaceLayer(document, target, { ...target, flipped, transform });
}

export function setBackground(
	document: EditorDocument,
	background: string | null,
): EditorDocument {
	if (document.background === background) return document;
	return { ...document, background };
}
