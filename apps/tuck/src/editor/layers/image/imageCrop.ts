import type { Point, Size } from "../../document/geometry";
import type { ImageLayer } from "./image";

/** The visible part of an image, as fractions (0–1) of its own unflipped pixels. */
export type ImageCrop = { x: number; y: number; width: number; height: number };

/** Smallest crop side, in image pixels. */
export const MIN_IMAGE_CROP_PIXELS = 8;

type CropFields = Pick<
	ImageLayer,
	"width" | "height" | "crop" | "sticker" | "mask" | "maskStrokes"
>;

const CROP_SLACK = 1e-6;

function clamp(value: number, min: number, max: number): number {
	"worklet";
	return Math.min(max, Math.max(min, value));
}

// Must match `canFrameImage` in image.ts.
function isCroppableLayer(layer: CropFields): boolean {
	"worklet";
	return (
		!layer.sticker &&
		layer.mask === undefined &&
		layer.maskStrokes === undefined
	);
}

function isFinitePositive(value: number): boolean {
	"worklet";
	return Number.isFinite(value) && value > 0;
}

export function isImageCrop(value: unknown): value is ImageCrop {
	"worklet";
	if (typeof value !== "object" || value === null) return false;
	const { x, y, width, height } = value as Record<string, unknown>;
	if (
		typeof x !== "number" ||
		typeof y !== "number" ||
		typeof width !== "number" ||
		typeof height !== "number" ||
		!Number.isFinite(x) ||
		!Number.isFinite(y) ||
		!Number.isFinite(width) ||
		!Number.isFinite(height)
	) {
		return false;
	}
	return (
		x >= 0 &&
		y >= 0 &&
		width > 0 &&
		height > 0 &&
		x + width <= 1 + CROP_SLACK &&
		y + height <= 1 + CROP_SLACK
	);
}

export function isFullCrop(crop: ImageCrop): boolean {
	"worklet";
	return (
		Math.abs(crop.x) <= CROP_SLACK &&
		Math.abs(crop.y) <= CROP_SLACK &&
		Math.abs(crop.width - 1) <= CROP_SLACK &&
		Math.abs(crop.height - 1) <= CROP_SLACK
	);
}

/** Null when absent, invalid, full, or the layer can't be framed (`canFrameImage`). */
export function imageCrop(layer: CropFields): ImageCrop | null {
	"worklet";
	if (!isCroppableLayer(layer)) return null;
	const crop = layer.crop;
	if (crop === undefined || !isImageCrop(crop) || isFullCrop(crop)) return null;
	return crop;
}

/** The visible frame in image pixels; the full image when uncropped. */
export function imageVisibleSize(layer: CropFields): Size {
	"worklet";
	const crop = imageCrop(layer);
	if (crop === null) return { width: layer.width, height: layer.height };
	return {
		width: crop.width * layer.width,
		height: crop.height * layer.height,
	};
}

/** Layer-local (frame-centered, flips applied) → image pixels (unflipped, top-left origin).
 *  With the flips undone, pixel = local + cropCenterInPixels. */
export function imageLocalToPixel(
	layer: CropFields & Pick<ImageLayer, "flipped" | "flippedY">,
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
	const x = layer.flipped ? -point.x : point.x;
	const y = layer.flippedY === true ? -point.y : point.y;
	return { x: x + centerX, y: y + centerY };
}

export function imagePixelToLocal(
	layer: CropFields & Pick<ImageLayer, "flipped" | "flippedY">,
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
		y: layer.flippedY === true ? -dy : dy,
	};
}

/** Where the full image's center sits relative to the frame center, in unflipped image pixels. */
export function imageContentOffset(layer: CropFields): Point {
	"worklet";
	const crop = imageCrop(layer);
	if (crop === null) return { x: 0, y: 0 };
	const cropCenterX = (crop.x + crop.width / 2) * layer.width;
	const cropCenterY = (crop.y + crop.height / 2) * layer.height;
	return {
		x: layer.width / 2 - cropCenterX,
		y: layer.height / 2 - cropCenterY,
	};
}

/** The largest crop of `image` with `frame`'s aspect ratio, centered on `focus` (0–1). Callers pass `{ x: 0.5, y: 0.5 }` for center. */
export function coverCrop(image: Size, frame: Size, focus: Point): ImageCrop {
	"worklet";
	if (
		!isFinitePositive(image.width) ||
		!isFinitePositive(image.height) ||
		!isFinitePositive(frame.width) ||
		!isFinitePositive(frame.height)
	) {
		return { x: 0, y: 0, width: 1, height: 1 };
	}
	const aspect = frame.width / frame.height;
	let width: number;
	let height: number;
	if (image.width / image.height > aspect) {
		height = 1;
		width = (image.height * aspect) / image.width;
	} else {
		width = 1;
		height = image.width / aspect / image.height;
	}
	width = clamp(width, 0, 1);
	height = clamp(height, 0, 1);
	return {
		x: clamp(focus.x - width / 2, 0, 1 - width),
		y: clamp(focus.y - height / 2, 0, 1 - height),
		width,
		height,
	};
}

/** Clamps to the image and to MIN_IMAGE_CROP_PIXELS, keeping its center where possible. */
export function clampImageCrop(crop: ImageCrop, image: Size): ImageCrop {
	"worklet";
	if (
		!Number.isFinite(crop.x) ||
		!Number.isFinite(crop.y) ||
		!Number.isFinite(crop.width) ||
		!Number.isFinite(crop.height) ||
		!isFinitePositive(image.width) ||
		!isFinitePositive(image.height)
	) {
		return { x: 0, y: 0, width: 1, height: 1 };
	}
	const minWidth = Math.min(1, MIN_IMAGE_CROP_PIXELS / image.width);
	const minHeight = Math.min(1, MIN_IMAGE_CROP_PIXELS / image.height);
	const width = clamp(crop.width, minWidth, 1);
	const height = clamp(crop.height, minHeight, 1);
	// Recentering only when a side changed keeps an in-range crop bit-identical.
	const x = width === crop.width ? crop.x : crop.x + crop.width / 2 - width / 2;
	const y =
		height === crop.height ? crop.y : crop.y + crop.height / 2 - height / 2;
	return {
		x: clamp(x, 0, 1 - width),
		y: clamp(y, 0, 1 - height),
		width,
		height,
	};
}
