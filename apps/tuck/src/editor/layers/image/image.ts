import {
	type Point,
	type Rect,
	type Size,
	shortSide,
	toDocumentSpace,
} from "../../document/geometry";
import { isFields, isPositive, MIN_STORED_SIZE } from "../../document/values";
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
import {
	clampImageCrop,
	type ImageCrop,
	imageCrop,
	imageVisibleSize,
	isFullCrop,
	isImageCrop,
} from "./imageCrop";
import { type ImageShapeMask, isImageShapeMask } from "./shapeMask";

const imageChromeStyles = ["macos", "browser"] as const;
type ImageChromeStyle = (typeof imageChromeStyles)[number];
const imageChromeThemes = ["light", "dark"] as const;
type ImageChromeTheme = (typeof imageChromeThemes)[number];
export const MAX_IMAGE_CHROME_TITLE_LENGTH = 80;

export type ImageFrameChrome = {
	style: ImageChromeStyle;
	theme: ImageChromeTheme;
	title?: string;
	// How many of the image's own pixels one unit of the bar takes; absent is 1.
	// Replacing the photo sets it so the bar keeps its size on the canvas.
	scale?: number;
};

function isChromeScale(value: unknown): value is number {
	return isPositive(value) && Number.isFinite(value);
}

function isImageFrameChrome(value: unknown): value is ImageFrameChrome {
	return (
		isFields(value) &&
		(value.style === "macos" || value.style === "browser") &&
		(value.theme === "light" || value.theme === "dark") &&
		(value.title === undefined ||
			(typeof value.title === "string" &&
				value.title.length <= MAX_IMAGE_CHROME_TITLE_LENGTH)) &&
		(value.scale === undefined || isChromeScale(value.scale))
	);
}

export function normalizeImageFrameChrome(
	chrome: ImageFrameChrome | null | undefined,
): ImageFrameChrome | undefined {
	if (!isFields(chrome)) return undefined;
	if (chrome.style !== "macos" && chrome.style !== "browser") return undefined;
	if (chrome.theme !== "light" && chrome.theme !== "dark") return undefined;
	if (chrome.title !== undefined && typeof chrome.title !== "string") {
		return undefined;
	}
	const trimmed =
		typeof chrome.title === "string"
			? chrome.title
					.replace(/\s+/g, " ")
					.trim()
					.slice(0, MAX_IMAGE_CHROME_TITLE_LENGTH)
					.trim()
			: "";
	return {
		style: chrome.style,
		theme: chrome.theme,
		...(trimmed.length > 0 ? { title: trimmed } : {}),
		...(isChromeScale(chrome.scale) ? { scale: chrome.scale } : {}),
	};
}

function imageChromeEqual(
	a: ImageFrameChrome | null | undefined,
	b: ImageFrameChrome | null | undefined,
): boolean {
	const left = normalizeImageFrameChrome(a);
	const right = normalizeImageFrameChrome(b);
	if (!left || !right) return !left && !right;
	return (
		left.style === right.style &&
		left.theme === right.theme &&
		(left.title ?? "") === (right.title ?? "") &&
		(left.scale ?? 1) === (right.scale ?? 1)
	);
}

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
	// Optional window chrome header above the image; ignored on stickers and masked cutouts.
	chrome?: ImageFrameChrome | null;
	// Optional parametric silhouette mask; ignored on stickers and masked cutouts.
	shapeMask?: ImageShapeMask | null;
	// Visible part of the image (`imageCrop.ts`); absent = the whole image. Ignored on stickers and Cut cutouts.
	crop?: ImageCrop;
};

export type ImageStyleEdit = {
	cornerRadius?: number;
	borderColor?: string | null;
	borderWidth?: number;
	shadow?: LayerShadow | null;
	chrome?: ImageFrameChrome | null;
	shapeMask?: ImageShapeMask | null;
};

export const MIN_IMAGE_SHADOW_SCALE = 24;
export const MAX_IMAGE_SHADOW_SCALE = 320;
const IMAGE_SHADOW_SCALE_SHARE = 0.2;
const IMAGE_BORDER_DEFAULT_SHARE = 0.008;
const IMAGE_BORDER_MAX_SHARE = 0.08;

const STORED_STEPS = 1 / MIN_STORED_SIZE;
const roundFramePixel = (value: number) =>
	Math.round(value * STORED_STEPS) / STORED_STEPS + 0;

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

/** Not a sticker or cutout, and not locked (the locked base photo is what canvas Crop frames). */
export function canCropImage(layer: ImageLayer): boolean {
	return canFrameImage(layer) && !layer.locked;
}

/** `keep: "pixels"` shifts `transform` so unchanged pixels stay put on the canvas (frame edge drags).
 *  `keep: "frame"` leaves `transform` alone, so the content moves under the frame (pan and zoom). Null or full clears it. */
export function withImageCrop(
	layer: ImageLayer,
	crop: ImageCrop | null,
	keep: "pixels" | "frame",
): ImageLayer {
	if (crop !== null && !canFrameImage(layer)) return layer;
	const current = imageCrop(layer);
	const next =
		crop === null || isFullCrop(crop) ? null : clampImageCrop(crop, layer);
	if (
		(current === null && next === null) ||
		(current !== null &&
			next !== null &&
			current.x === next.x &&
			current.y === next.y &&
			current.width === next.width &&
			current.height === next.height)
	) {
		return layer;
	}
	const { crop: _crop, ...rest } = layer;
	const cropped: ImageLayer = next === null ? rest : { ...rest, crop: next };
	return keep === "frame" ? cropped : holdImagePixels(layer, cropped);
}

export function imageShapeMask(
	layer: Pick<ImageLayer, "shapeMask" | "sticker" | "mask" | "maskStrokes">,
): ImageShapeMask | null {
	"worklet";
	if (!canFrameImage(layer)) return null;
	return isImageShapeMask(layer.shapeMask) ? layer.shapeMask : null;
}

export function imageChromeHeight(
	layer: Pick<
		ImageLayer,
		| "width"
		| "height"
		| "crop"
		| "chrome"
		| "shapeMask"
		| "sticker"
		| "mask"
		| "maskStrokes"
	>,
): number {
	"worklet";
	if (!canFrameImage(layer) || !layer.chrome) return 0;
	if (imageShapeMask(layer) !== null) return 0;
	const { scale } = layer.chrome;
	const { width } = imageVisibleSize(layer);
	// Snapped, or float error can round a width that lands halfway down.
	const units =
		scale === undefined ? width : Math.round((width / scale) * 1e6) / 1e6;
	return Math.round(Math.min(Math.max(units * 0.042, 28), 64)) * (scale ?? 1);
}

export function imageFrameBounds(
	layer: Pick<
		ImageLayer,
		| "width"
		| "height"
		| "crop"
		| "chrome"
		| "shapeMask"
		| "sticker"
		| "mask"
		| "maskStrokes"
	>,
): { width: number; height: number; headerHeight: number } {
	"worklet";
	const headerHeight = imageChromeHeight(layer);
	const { width, height } = imageVisibleSize(layer);
	return {
		width,
		height: height + headerHeight,
		headerHeight,
	};
}

/** Where the window bar draws: inside the border, if there is one. Null when
 *  the border leaves it no width. */
export function imageChromeBarBox(
	card: Rect,
	headerHeight: number,
	borderWidth: number,
): Rect | null {
	const width = card.width - borderWidth * 2;
	if (width <= 0) return null;
	return {
		x: card.x + borderWidth,
		y: card.y + borderWidth,
		width,
		height: headerHeight,
	};
}

type ImagePixelFields = Pick<
	ImageLayer,
	| "width"
	| "height"
	| "crop"
	| "chrome"
	| "shapeMask"
	| "sticker"
	| "mask"
	| "maskStrokes"
	| "flipped"
	| "flippedY"
>;

/** Layer-local (card-centered, so a window bar puts the photo's middle half
 *  its height down; flips applied) → image pixels (unflipped, top-left origin). */
export function imageLocalToPixel(
	layer: ImagePixelFields,
	point: Point,
): Point {
	"worklet";
	const crop = imageCrop(layer);
	const centerX =
		crop === null ? layer.width / 2 : (crop.x + crop.width / 2) * layer.width;
	const centerY =
		crop === null
			? layer.height / 2
			: (crop.y + crop.height / 2) * layer.height;
	const dy = point.y - imageChromeHeight(layer) / 2;
	const x = layer.flipped ? -point.x : point.x;
	const y = layer.flippedY === true ? -dy : dy;
	return { x: x + centerX, y: y + centerY };
}

export function imagePixelToLocal(
	layer: ImagePixelFields,
	point: Point,
): Point {
	"worklet";
	const crop = imageCrop(layer);
	const centerX =
		crop === null ? layer.width / 2 : (crop.x + crop.width / 2) * layer.width;
	const centerY =
		crop === null
			? layer.height / 2
			: (crop.y + crop.height / 2) * layer.height;
	const dx = point.x - centerX;
	const dy = point.y - centerY;
	return {
		x: layer.flipped ? -dx : dx,
		y: (layer.flippedY === true ? -dy : dy) + imageChromeHeight(layer) / 2,
	};
}

/** How far, in layer-local units, `next` has to move from `prev`'s place for
 *  the image's pixels to stay where they were on the canvas. */
export function heldPixelsShift(
	prev: ImagePixelFields,
	next: ImagePixelFields,
): Point {
	"worklet";
	const held = imagePixelToLocal(next, imageLocalToPixel(prev, { x: 0, y: 0 }));
	if (Math.abs(held.x) < 1e-9 && Math.abs(held.y) < 1e-9) {
		return { x: 0, y: 0 };
	}
	return { x: -held.x, y: -held.y };
}

/** `next` moved so its pixels stay where `prev` showed them. */
export function holdImagePixels(
	prev: ImageLayer,
	next: ImageLayer,
): ImageLayer {
	const shift = heldPixelsShift(prev, next);
	if (shift.x === 0 && shift.y === 0) return next;
	const { x, y } = toDocumentSpace(prev.transform, shift);
	return { ...next, transform: { ...next.transform, x, y } };
}

export function maxImageCornerRadius(
	layer: Pick<
		ImageLayer,
		| "width"
		| "height"
		| "crop"
		| "chrome"
		| "shapeMask"
		| "sticker"
		| "mask"
		| "maskStrokes"
	>,
): number {
	"worklet";
	const { width, height } = imageFrameBounds(layer);
	return Math.min(width, height) / 2;
}

export function imageCornerRadius(
	layer: Pick<
		ImageLayer,
		| "width"
		| "height"
		| "crop"
		| "cornerRadius"
		| "chrome"
		| "shapeMask"
		| "sticker"
		| "mask"
		| "maskStrokes"
	>,
): number {
	"worklet";
	if (!canFrameImage(layer)) return 0;
	if (imageShapeMask(layer) !== null) return 0;
	const raw = layer.cornerRadius;
	if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) return 0;
	return Math.min(raw, maxImageCornerRadius(layer));
}

export function defaultImageBorderWidth(
	layer: Pick<
		ImageLayer,
		"width" | "height" | "crop" | "sticker" | "mask" | "maskStrokes"
	>,
): number {
	"worklet";
	const { width, height } = imageVisibleSize(layer);
	return Math.max(
		1,
		Math.round(Math.min(width, height) * IMAGE_BORDER_DEFAULT_SHARE),
	);
}

export function maxImageBorderWidth(
	layer: Pick<
		ImageLayer,
		"width" | "height" | "crop" | "sticker" | "mask" | "maskStrokes"
	>,
): number {
	"worklet";
	const { width, height } = imageVisibleSize(layer);
	return Math.max(
		1,
		Math.round(Math.min(width, height) * IMAGE_BORDER_MAX_SHARE),
	);
}

export function imageBorderWidth(
	layer: Pick<
		ImageLayer,
		| "width"
		| "height"
		| "crop"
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
	const { width, height } = imageVisibleSize(layer);
	return Math.min(raw, Math.min(width, height) / 2);
}

/**
 * Reference unit (in image-local pixels) for scaling `LayerShadow` blur and
 * offsets on an `ImageLayer`: `clamp(min(width, height) * 0.2, 24, 320)`,
 * keeping `softShadow` and `crispShadow` balanced from small stickers and
 * 800 px screenshots up to 4000 px camera photos.
 */
export function imageShadowScale(
	layer: Pick<
		ImageLayer,
		"width" | "height" | "crop" | "sticker" | "mask" | "maskStrokes"
	>,
): number {
	"worklet";
	const { width, height } = imageVisibleSize(layer);
	const raw = Math.min(width, height) * IMAGE_SHADOW_SCALE_SHARE;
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
		hasLayerShadow(layer.shadow) ||
		imageChromeHeight(layer) > 0 ||
		imageShapeMask(layer) !== null
	);
}

export function withImageStyle(
	layer: ImageLayer,
	patch: ImageStyleEdit,
): ImageLayer {
	const frameable = canFrameImage(layer);
	let nextShapeMask: ImageShapeMask | undefined =
		frameable && isImageShapeMask(layer.shapeMask)
			? layer.shapeMask
			: undefined;
	let nextChrome: ImageFrameChrome | undefined = layer.chrome ?? undefined;
	if (nextShapeMask !== undefined) nextChrome = undefined;

	if (patch.shapeMask !== undefined) {
		if (patch.shapeMask === null) {
			nextShapeMask = undefined;
		} else if (frameable && isImageShapeMask(patch.shapeMask)) {
			nextShapeMask = patch.shapeMask;
			if (patch.chrome === undefined || patch.chrome === null) {
				nextChrome = undefined;
			}
		}
	}

	if (patch.chrome !== undefined) {
		if (patch.chrome === null) {
			nextChrome = undefined;
		} else if (frameable) {
			const normalized = normalizeImageFrameChrome(patch.chrome);
			nextChrome = normalized;
			if (normalized !== undefined) nextShapeMask = undefined;
		} else {
			nextChrome = undefined;
		}
	}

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
	} else if (
		nextChrome !== undefined &&
		!layer.chrome &&
		layer.cornerRadius === undefined &&
		frameable
	) {
		const { width, height } = imageVisibleSize(layer);
		nextCornerRadius = roundFramePixel(
			Math.min(
				maxImageCornerRadius({ ...layer, chrome: nextChrome }),
				Math.round(Math.min(Math.max(Math.min(width, height) * 0.016, 8), 24)),
			),
		);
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
			const { width, height } = imageVisibleSize(layer);
			nextBorderWidth = Math.max(
				MIN_STORED_SIZE,
				roundFramePixel(
					Math.min(Math.min(width, height) / 2, patch.borderWidth),
				),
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
	const sameChrome =
		imageChromeEqual(layer.chrome, nextChrome) &&
		(layer.chrome === undefined) === (nextChrome === undefined);
	const sameShapeMask =
		(layer.shapeMask === undefined && nextShapeMask === undefined) ||
		layer.shapeMask === nextShapeMask;

	if (
		sameCornerRadius &&
		sameBorderColor &&
		sameBorderWidth &&
		sameShadow &&
		sameChrome &&
		sameShapeMask
	) {
		return layer;
	}

	const {
		cornerRadius: _cornerRadius,
		borderColor: _borderColor,
		borderWidth: _borderWidth,
		shadow: _shadow,
		chrome: _chrome,
		shapeMask: _shapeMask,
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
		...(nextChrome !== undefined && { chrome: nextChrome }),
		...(nextShapeMask !== undefined && { shapeMask: nextShapeMask }),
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

export type PickedImageRef = {
	uri: string;
	width: number;
	height: number;
	opaque: boolean;
};

export function createImageLayers(
	canvas: Size,
	images: readonly PickedImageRef[],
	area: Rect = canvasArea(canvas),
): ImageLayer[] {
	return images.map((image) =>
		createImageLayer(
			canvas,
			image.uri,
			image.width,
			image.height,
			image.opaque,
			area,
		),
	);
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
			isLayerShadow(value.shadow)) &&
		(value.chrome === undefined ||
			value.chrome === null ||
			isImageFrameChrome(value.chrome)) &&
		(value.shapeMask === undefined ||
			value.shapeMask === null ||
			isImageShapeMask(value.shapeMask)) &&
		(value.crop === undefined || isImageCrop(value.crop))
	);
}
