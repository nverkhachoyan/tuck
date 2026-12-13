import type { Rect, Size } from "../../document/geometry.ts";
import { isFields, isPositive } from "../../document/values.ts";
import {
	areaTransform,
	canvasArea,
	createLayerId,
	type LayerBase,
} from "../base.ts";
import { isMaskStroke, type MaskStroke } from "../strokes.ts";
import {
	type Adjustments,
	adjustmentsEqual,
	isAdjustments,
	isNeutral,
} from "./adjustments.ts";

export type CutStroke = MaskStroke & { feather?: number };

function isCutStroke(value: unknown): boolean {
	return (
		isMaskStroke(value) &&
		isFields(value) &&
		(value.feather === undefined || isPositive(value.feather))
	);
}

// Painted over part of the image to cover what was there. The patch's alpha
// fades at its edges. Its box is in the image's own pixels, from its top left,
// before it's flipped.
export type ImageFill = Rect & { uri: string };

function isImageFill(value: unknown): boolean {
	return (
		isFields(value) &&
		typeof value.uri === "string" &&
		typeof value.x === "number" &&
		typeof value.y === "number" &&
		isPositive(value.width) &&
		isPositive(value.height)
	);
}

export type ImageLayer = LayerBase & {
	type: "image";
	uri: string;
	width: number;
	height: number;
	// Mirrors the image in its own space, so its transform's scale stays positive.
	flipped: boolean;
	opaque: boolean;
	sticker?: boolean;
	adjustments?: Adjustments;
	// A grayscale image stretched over this one, which shows where it's white.
	mask?: string;
	// Painted over the mask, in the image's own pixels before it's flipped.
	maskStrokes?: CutStroke[];
	// The latest last, drawn over those before it.
	fills?: ImageFill[];
};

const NEW_IMAGE_FIT = 0.8;
const NEW_IMAGE_HEADROOM = 1.5;

// Pixels past this only cost memory, since export decodes the stored image in
// full.
export function maxNewImageShortSide(canvas: Size): number {
	return Math.ceil(Math.max(canvas.width, canvas.height) * NEW_IMAGE_HEADROOM);
}

export function createImageLayer(
	canvas: Size,
	uri: string,
	width: number,
	height: number,
	opaque: boolean,
	area: Rect = canvasArea(canvas),
): ImageLayer {
	const scale = Math.min(
		1,
		(area.width * NEW_IMAGE_FIT) / width,
		(area.height * NEW_IMAGE_FIT) / height,
	);
	return {
		type: "image",
		id: createLayerId("image"),
		uri,
		width,
		height,
		flipped: false,
		opaque,
		transform: { ...areaTransform(area), scaleX: scale, scaleY: scale },
		hidden: false,
		locked: false,
	};
}

const NEW_STICKER_FIT = 0.3;

export function createStickerLayer(
	canvas: Size,
	uri: string,
	width: number,
	height: number,
	opaque: boolean,
	area: Rect = canvasArea(canvas),
): ImageLayer {
	const scale =
		(Math.min(area.width, area.height) * NEW_STICKER_FIT) /
		Math.max(width, height);
	return {
		...createImageLayer(canvas, uri, width, height, opaque),
		sticker: true,
		transform: { ...areaTransform(area), scaleX: scale, scaleY: scale },
	};
}

export function withAdjustments(
	layer: ImageLayer,
	adjustments: Adjustments,
): ImageLayer {
	const current = layer.adjustments;
	if (isNeutral(adjustments)) {
		if (!current) return layer;
		const { adjustments: _, ...rest } = layer;
		return rest;
	}
	return current && adjustmentsEqual(current, adjustments)
		? layer
		: { ...layer, adjustments };
}

// `layer` drawing other files in place of its own.
export function withImageFiles(
	layer: ImageLayer,
	map: (uri: string) => string,
): ImageLayer {
	return {
		...layer,
		uri: map(layer.uri),
		...(layer.mask !== undefined && { mask: map(layer.mask) }),
		...(layer.fills && {
			fills: layer.fills.map((fill) => ({ ...fill, uri: map(fill.uri) })),
		}),
	};
}

export function isImageLayer(value: unknown): boolean {
	return (
		isFields(value) &&
		value.type === "image" &&
		typeof value.uri === "string" &&
		isPositive(value.width) &&
		isPositive(value.height) &&
		typeof value.flipped === "boolean" &&
		typeof value.opaque === "boolean" &&
		(value.sticker === undefined || typeof value.sticker === "boolean") &&
		(value.adjustments === undefined || isAdjustments(value.adjustments)) &&
		(value.mask === undefined || typeof value.mask === "string") &&
		(value.maskStrokes === undefined ||
			(Array.isArray(value.maskStrokes) &&
				value.maskStrokes.length > 0 &&
				value.maskStrokes.every(isCutStroke))) &&
		(value.fills === undefined ||
			(Array.isArray(value.fills) &&
				value.fills.length > 0 &&
				value.fills.every(isImageFill)))
	);
}
