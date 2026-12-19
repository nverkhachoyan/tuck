import { type Rect, type Size, shortSide } from "../../document/geometry";
import { isFields, isPositive } from "../../document/values";
import {
	areaTransform,
	canvasArea,
	createLayerId,
	type LayerBase,
} from "../base";
import {
	hasLayerShadow,
	isLayerShadow,
	type LayerShadow,
	normalizeLayerShadow,
	shadowsEqual,
} from "../shadow";
import { isMaskStroke, type MaskStroke } from "../strokes";
import {
	type Adjustments,
	adjustmentsEqual,
	isAdjustments,
	isNeutral,
} from "./adjustments";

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
	// Vertically mirrors the image in its own space; absent means false.
	flippedY?: boolean;
	opaque: boolean;
	sticker?: boolean;
	adjustments?: Adjustments;
	// A grayscale image stretched over this one, which shows where it's white.
	mask?: string;
	// Painted over the mask, in the image's own pixels before it's flipped.
	maskStrokes?: CutStroke[];
	// The latest last, drawn over those before it.
	fills?: ImageFill[];
	// In image local pixels, clamped to min(width, height) / 2 at render time;
	// absent = 0; ignored on stickers and masked cutouts.
	cornerRadius?: number;
	// Inset border color and width (in image local pixels); absent/null = no border.
	borderColor?: string | null;
	borderWidth?: number;
	// Optional drop shadow following the card or cutout/sticker alpha silhouette.
	shadow?: LayerShadow | null;
};

export type ImageStyleEdit = {
	cornerRadius?: number;
	borderColor?: string | null;
	borderWidth?: number;
	shadow?: LayerShadow | null;
};

export const MIN_IMAGE_SHADOW_SCALE = 24;
export const MAX_IMAGE_SHADOW_SCALE = 320;
const IMAGE_SHADOW_SCALE_SHARE = 0.2;
const IMAGE_BORDER_DEFAULT_SHARE = 0.008;
const IMAGE_BORDER_MAX_SHARE = 0.08;

const roundFramePixel = (value: number) => Math.round(value * 100) / 100 + 0;

export function canFrameImage(
	layer: Pick<ImageLayer, "sticker" | "mask" | "maskStrokes">,
): boolean {
	"worklet";
	return (
		!layer.sticker &&
		layer.mask === undefined &&
		layer.maskStrokes === undefined
	);
}

export function maxImageCornerRadius(
	layer: Pick<ImageLayer, "width" | "height">,
): number {
	"worklet";
	return Math.min(layer.width, layer.height) / 2;
}

export function imageCornerRadius(
	layer: Pick<
		ImageLayer,
		"width" | "height" | "cornerRadius" | "sticker" | "mask" | "maskStrokes"
	>,
): number {
	"worklet";
	if (!canFrameImage(layer)) return 0;
	const raw = layer.cornerRadius;
	if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) return 0;
	return Math.min(raw, maxImageCornerRadius(layer));
}

export function defaultImageBorderWidth(
	layer: Pick<ImageLayer, "width" | "height">,
): number {
	"worklet";
	return Math.max(
		1,
		Math.round(
			Math.min(layer.width, layer.height) * IMAGE_BORDER_DEFAULT_SHARE,
		),
	);
}

export function maxImageBorderWidth(
	layer: Pick<ImageLayer, "width" | "height">,
): number {
	"worklet";
	return Math.max(
		1,
		Math.round(Math.min(layer.width, layer.height) * IMAGE_BORDER_MAX_SHARE),
	);
}

export function imageBorderWidth(
	layer: Pick<
		ImageLayer,
		| "width"
		| "height"
		| "borderColor"
		| "borderWidth"
		| "sticker"
		| "mask"
		| "maskStrokes"
	>,
): number {
	"worklet";
	if (!canFrameImage(layer) || !layer.borderColor) return 0;
	const raw = layer.borderWidth ?? defaultImageBorderWidth(layer);
	if (!Number.isFinite(raw) || raw <= 0) return 0;
	return Math.min(raw, Math.min(layer.width, layer.height) / 2);
}

/**
 * Reference unit (in image-local pixels) for scaling `LayerShadow` blur and
 * offsets on an `ImageLayer`: `clamp(min(width, height) * 0.2, 24, 320)`,
 * keeping `softShadow` and `crispShadow` balanced from small stickers and
 * 800 px screenshots up to 4000 px camera photos.
 */
export function imageShadowScale(
	layer: Pick<ImageLayer, "width" | "height">,
): number {
	"worklet";
	const raw = Math.min(layer.width, layer.height) * IMAGE_SHADOW_SCALE_SHARE;
	if (!Number.isFinite(raw)) return MIN_IMAGE_SHADOW_SCALE;
	return Math.max(
		MIN_IMAGE_SHADOW_SCALE,
		Math.min(raw, MAX_IMAGE_SHADOW_SCALE),
	);
}

export function hasImageStyle(layer: ImageLayer): boolean {
	return (
		imageCornerRadius(layer) > 0 ||
		imageBorderWidth(layer) > 0 ||
		hasLayerShadow(layer.shadow)
	);
}

export function withImageStyle(
	layer: ImageLayer,
	patch: ImageStyleEdit,
): ImageLayer {
	const frameable = canFrameImage(layer);
	let nextCornerRadius = layer.cornerRadius;
	if (patch.cornerRadius !== undefined) {
		if (!Number.isFinite(patch.cornerRadius) || patch.cornerRadius <= 0) {
			nextCornerRadius = undefined;
		} else if (frameable) {
			const clamped = roundFramePixel(
				Math.min(maxImageCornerRadius(layer), patch.cornerRadius),
			);
			nextCornerRadius = clamped > 0 ? clamped : undefined;
		}
	}

	let nextBorderColor: string | undefined =
		typeof layer.borderColor === "string" && layer.borderColor.length > 0
			? layer.borderColor
			: undefined;
	let nextBorderWidth = nextBorderColor ? layer.borderWidth : undefined;

	if (patch.borderColor !== undefined) {
		if (patch.borderColor === null || patch.borderColor.length === 0) {
			nextBorderColor = undefined;
			nextBorderWidth = undefined;
		} else if (frameable) {
			nextBorderColor = patch.borderColor;
			nextBorderWidth = nextBorderWidth ?? defaultImageBorderWidth(layer);
		}
	}

	if (patch.borderWidth !== undefined && nextBorderColor && frameable) {
		if (!Number.isFinite(patch.borderWidth) || patch.borderWidth <= 0) {
			nextBorderColor = undefined;
			nextBorderWidth = undefined;
		} else {
			nextBorderWidth = roundFramePixel(
				Math.min(Math.min(layer.width, layer.height) / 2, patch.borderWidth),
			);
		}
	}

	if (nextBorderColor && nextBorderWidth === undefined) {
		nextBorderWidth = defaultImageBorderWidth(layer);
	}

	const nextShadow =
		patch.shadow !== undefined
			? normalizeLayerShadow(patch.shadow)
			: (layer.shadow ?? undefined);

	const sameCornerRadius = layer.cornerRadius === nextCornerRadius;
	const sameBorderColor =
		(layer.borderColor === undefined && nextBorderColor === undefined) ||
		layer.borderColor === nextBorderColor;
	const sameBorderWidth = layer.borderWidth === nextBorderWidth;
	const sameShadow =
		shadowsEqual(layer.shadow, nextShadow) &&
		(layer.shadow === undefined) === (nextShadow === undefined);

	if (sameCornerRadius && sameBorderColor && sameBorderWidth && sameShadow) {
		return layer;
	}

	const {
		cornerRadius: _cornerRadius,
		borderColor: _borderColor,
		borderWidth: _borderWidth,
		shadow: _shadow,
		...rest
	} = layer;
	return {
		...rest,
		...(nextCornerRadius !== undefined && { cornerRadius: nextCornerRadius }),
		...(nextBorderColor !== undefined && {
			borderColor: nextBorderColor,
			borderWidth: nextBorderWidth,
		}),
		...(nextShadow !== undefined && { shadow: nextShadow }),
	};
}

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
	const scale = (shortSide(area) * NEW_STICKER_FIT) / Math.max(width, height);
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
		(value.flippedY === undefined || typeof value.flippedY === "boolean") &&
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
				value.fills.every(isImageFill))) &&
		(value.cornerRadius === undefined ||
			(typeof value.cornerRadius === "number" &&
				Number.isFinite(value.cornerRadius) &&
				value.cornerRadius >= 0)) &&
		(value.borderColor === undefined ||
			value.borderColor === null ||
			(typeof value.borderColor === "string" &&
				value.borderColor.length > 0)) &&
		(value.borderWidth === undefined ||
			(isPositive(value.borderWidth) && Number.isFinite(value.borderWidth))) &&
		(value.shadow === undefined ||
			value.shadow === null ||
			isLayerShadow(value.shadow))
	);
}
