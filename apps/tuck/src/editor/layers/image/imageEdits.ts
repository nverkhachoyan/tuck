import {
	type EditorDocument,
	findLayer,
	replaceLayer,
	withLayers,
} from "../../document/document";
import { framingAnchor } from "../../document/framing";
import {
	type Box,
	type Size,
	type Transform,
	toDocumentSpace,
	toLayerSpace,
} from "../../document/geometry";
import type { Layer } from "../layer";
import { strengthenRedactions } from "../redaction/redactionEdits";
import {
	recomputeBoundLines,
	recomputeImageEnds,
} from "../shape/connectorBindings";
import type { Adjustments } from "./adjustments";
import {
	type CutStroke,
	canCropImage,
	holdImagePixels,
	type ImageFill,
	type ImageLayer,
	type ImageStyleEdit,
	imageChromeHeight,
	imageFrameBounds,
	withAdjustments,
	withImageCrop,
	withImageStyle,
} from "./image";
import type { ImageCrop } from "./imageCrop";
import { addMaskStroke, isCutOut, withInvertedCut, withMask } from "./mask";

// In image pixels: a smaller gap at the canvas's edge is floating-point error.
const COVER_TOLERANCE = 0.01;

function coversCanvas({ width, height }: Size, layer: ImageLayer): boolean {
	const card = imageFrameBounds(layer);
	return [
		{ x: 0, y: 0 },
		{ x: width, y: 0 },
		{ x: width, y: height },
		{ x: 0, y: height },
	].every((corner) => {
		const local = toLayerSpace(layer.transform, corner);
		return (
			Math.abs(local.x) <= card.width / 2 + COVER_TOLERANCE &&
			Math.abs(local.y) <= card.height / 2 + COVER_TOLERANCE
		);
	});
}

/**
 * Replaces `target` with `next`, its pixels staying where they were on the
 * canvas, so what hides or marks them still does. The canvas's own photo (the
 * framing anchor, or one covering the canvas) instead keeps its card where it
 * is when the window bar changes, or the bar would be off the canvas, and every
 * layer moves along with its pixels. Arrows attached to it follow a bar change.
 */
export function replacePhoto(
	document: EditorDocument,
	target: ImageLayer,
	next: ImageLayer,
): EditorDocument {
	if (next === target) return document;
	const replaced = replaceLayer(
		document,
		target,
		holdImagePixels(target, next),
	);
	const barChange = imageChromeHeight(next) - imageChromeHeight(target);
	if (barChange === 0) return replaced;
	if (
		framingAnchor(document).layer !== target &&
		!coversCanvas(document, target)
	) {
		return recomputeImageEnds(replaced, target.id);
	}
	const moved = toDocumentSpace(target.transform, { x: 0, y: barChange / 2 });
	const dx = moved.x - target.transform.x;
	const dy = moved.y - target.transform.y;
	const shifted = withLayers(
		replaced,
		replaced.layers.map((layer) => ({
			...layer,
			transform: {
				...layer.transform,
				x: layer.transform.x + dx,
				y: layer.transform.y + dy,
			},
		})),
	);
	// After the shift, so an arrow's attached end isn't moved by it twice.
	return recomputeImageEnds(shifted, target.id);
}

export function setAdjustments(
	document: EditorDocument,
	id: string,
	adjustments: Adjustments,
): EditorDocument {
	const target = findLayer(document, id);
	if (target?.type !== "image") return document;
	return replaceLayer(document, target, withAdjustments(target, adjustments));
}

export function setImageStyle(
	document: EditorDocument,
	id: string,
	patch: ImageStyleEdit,
): EditorDocument {
	const target = findLayer(document, id);
	if (target?.type !== "image") return document;
	return replacePhoto(document, target, withImageStyle(target, patch));
}

export function cropImage(
	document: EditorDocument,
	id: string,
	crop: ImageCrop | null,
	transform:
		| (Pick<Transform, "x" | "y"> &
				Partial<Pick<Transform, "scaleX" | "scaleY">>)
		| undefined,
	boxOf: (layer: Layer) => Box,
): EditorDocument {
	const target = findLayer(document, id);
	if (target?.type !== "image" || !canCropImage(target)) return document;
	const cropped = withImageCrop(target, crop, "frame");
	const nextX = transform ? transform.x : cropped.transform.x;
	const nextY = transform ? transform.y : cropped.transform.y;
	const nextScaleX = transform?.scaleX ?? cropped.transform.scaleX;
	const nextScaleY = transform?.scaleY ?? cropped.transform.scaleY;
	const moved =
		nextX !== cropped.transform.x ||
		nextY !== cropped.transform.y ||
		nextScaleX !== cropped.transform.scaleX ||
		nextScaleY !== cropped.transform.scaleY;
	if (cropped === target && !moved) return document;
	const updated: ImageLayer = moved
		? {
				...cropped,
				transform: {
					...cropped.transform,
					x: nextX,
					y: nextY,
					scaleX: nextScaleX,
					scaleY: nextScaleY,
				},
			}
		: cropped;
	return strengthenRedactions(
		document,
		recomputeBoundLines(replaceLayer(document, target, updated), [id], boxOf),
		boxOf,
	);
}

export function setMask(
	document: EditorDocument,
	id: string,
	mask: string | null,
	options?: { keepStrokes?: boolean },
): EditorDocument {
	const target = findLayer(document, id);
	if (target?.type !== "image") return document;
	return replacePhoto(document, target, withMask(target, mask, options));
}

// `mask` is the image's mask once the fill shows, where something hid it.
export function addFill(
	document: EditorDocument,
	id: string,
	fill: ImageFill,
	mask?: string | null,
): EditorDocument {
	const target = findLayer(document, id);
	if (target?.type !== "image") return document;
	const shown = mask === undefined ? target : withMask(target, mask);
	return replacePhoto(document, target, {
		...shown,
		fills: [...(shown.fills ?? []), fill],
	});
}

export function removeFills(
	document: EditorDocument,
	id: string,
): EditorDocument {
	const target = findLayer(document, id);
	if (target?.type !== "image" || !target.fills) return document;
	const { fills: _, ...rest } = target;
	return replaceLayer(document, target, rest);
}

/**
 * `mask` is the inverse of the image's mask, so only an image that's cut has
 * one to invert.
 */
export function invertMask(
	document: EditorDocument,
	id: string,
	mask: string,
): EditorDocument {
	const target = findLayer(document, id);
	if (target?.type !== "image" || !isCutOut(target)) return document;
	return replacePhoto(document, target, withInvertedCut(target, mask));
}

/**
 * Keeping what's already whole changes nothing, so a pen on an uncut image
 * leaves the document be.
 */
export function paintMask(
	document: EditorDocument,
	id: string,
	stroke: CutStroke,
): EditorDocument {
	const target = findLayer(document, id);
	if (target?.type !== "image" || stroke.points.length < 2) return document;
	if (stroke.type === "pen" && !isCutOut(target)) return document;
	return replacePhoto(document, target, addMaskStroke(target, stroke));
}

/**
 * A copy of image `id`, as `copyId`, showing what `selection` (a cut's mask
 * and strokes) keeps of it, just above it and exactly over it. It starts
 * unlocked and shown, so it moves on the canvas whatever its source is. The
 * strokes are in the image's own pixels, so they fit the copy unchanged.
 */
export function addCutCopy(
	document: EditorDocument,
	id: string,
	selection: Pick<ImageLayer, "mask" | "maskStrokes">,
	copyId: string,
): EditorDocument {
	const index = document.layers.findIndex((layer) => layer.id === id);
	const source = document.layers[index];
	if (source?.type !== "image") return document;
	const { mask: _, maskStrokes: __, ...rest } = source;
	const { mask, maskStrokes } = selection;
	const copy: ImageLayer = {
		...rest,
		id: copyId,
		hidden: false,
		locked: false,
		...(mask === undefined ? {} : { mask }),
		...(maskStrokes === undefined ? {} : { maskStrokes }),
	};
	const { layers } = document;
	return withLayers(document, [
		...layers.slice(0, index + 1),
		holdImagePixels(source, copy),
		...layers.slice(index + 1),
	]);
}
