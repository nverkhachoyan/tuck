import type { ImageBox, Rect, Size } from "./ImageAnalysis.types";

// These must match `ObjectSelector.kt` and `ObjectSelector.swift`. The first is
// the side of MobileSAM's square input.
export const ENCODER_SIDE = 1024;
// The margin on every side of a box, as a share of its longer side.
const CROP_PAD = 0.1;
// A crop is skipped when its longer side is over this share of the photo's.
const MAX_CROP_SHARE = 0.5;
// The least a crop's longer side can be, in the photo's pixels.
const MIN_CROP_PIXELS = 16;
export const REFINED_MASK_MAX_SIDE = 2048;

export type ObjectCropPlan = {
	// The whole photo's mask, and the part of it in pixels that the crop covers.
	output: Size;
	paste: Rect;
	// The crop in the photo's own pixels, and the size it's scaled to for SAM.
	source: Rect;
	encode: Size;
	// Left, top, right, and bottom, in pixels of `encode`.
	promptBox: [number, number, number, number];
};

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

// Null when the object is large enough in the whole photo, or too small to crop.
export function planObjectCrop(
	source: Size,
	box: ImageBox,
): ObjectCropPlan | null {
	if (
		source.width <= 0 ||
		source.height <= 0 ||
		box.width <= 0 ||
		box.height <= 0
	) {
		return null;
	}

	const boxLeft = box.x * source.width;
	const boxTop = box.y * source.height;
	const boxWidth = box.width * source.width;
	const boxHeight = box.height * source.height;
	const pad = Math.max(boxWidth, boxHeight) * CROP_PAD;

	const leftPx = clamp(boxLeft - pad, 0, source.width);
	const topPx = clamp(boxTop - pad, 0, source.height);
	const rightPx = clamp(boxLeft + boxWidth + pad, 0, source.width);
	const bottomPx = clamp(boxTop + boxHeight + pad, 0, source.height);

	const rawWidth = rightPx - leftPx;
	const rawHeight = bottomPx - topPx;
	const sourceLong = Math.max(source.width, source.height);
	const cropLong = Math.max(rawWidth, rawHeight);
	if (cropLong < MIN_CROP_PIXELS || cropLong / sourceLong > MAX_CROP_SHARE) {
		return null;
	}

	const outScale = Math.min(1, REFINED_MASK_MAX_SIDE / sourceLong);
	const outWidth = Math.max(1, Math.round(source.width * outScale));
	const outHeight = Math.max(1, Math.round(source.height * outScale));

	const pasteX = clamp(
		Math.floor((leftPx / source.width) * outWidth),
		0,
		outWidth - 1,
	);
	const pasteY = clamp(
		Math.floor((topPx / source.height) * outHeight),
		0,
		outHeight - 1,
	);
	const pasteRight = clamp(
		Math.ceil((rightPx / source.width) * outWidth),
		pasteX + 1,
		outWidth,
	);
	const pasteBottom = clamp(
		Math.ceil((bottomPx / source.height) * outHeight),
		pasteY + 1,
		outHeight,
	);
	const pasteWidth = pasteRight - pasteX;
	const pasteHeight = pasteBottom - pasteY;

	// Derive the source crop and prompt box from the snapped paste rectangle so
	// crop image, decoder `orig_im_size`, and pasted mask share the same frame.
	const normLeft = pasteX / outWidth;
	const normTop = pasteY / outHeight;
	const normWidth = pasteWidth / outWidth;
	const normHeight = pasteHeight / outHeight;

	const sourceRect: Rect = {
		x: normLeft * source.width,
		y: normTop * source.height,
		width: normWidth * source.width,
		height: normHeight * source.height,
	};

	const encodeScale =
		ENCODER_SIDE / Math.max(sourceRect.width, sourceRect.height);
	const encodeWidth = Math.max(1, Math.round(sourceRect.width * encodeScale));
	const encodeHeight = Math.max(1, Math.round(sourceRect.height * encodeScale));

	const bx0 = clamp((box.x - normLeft) / normWidth, 0, 1) * encodeWidth;
	const by0 = clamp((box.y - normTop) / normHeight, 0, 1) * encodeHeight;
	const bx1 =
		clamp((box.x + box.width - normLeft) / normWidth, 0, 1) * encodeWidth;
	const by1 =
		clamp((box.y + box.height - normTop) / normHeight, 0, 1) * encodeHeight;

	return {
		output: { width: outWidth, height: outHeight },
		paste: { x: pasteX, y: pasteY, width: pasteWidth, height: pasteHeight },
		source: sourceRect,
		encode: { width: encodeWidth, height: encodeHeight },
		promptBox: [bx0, by0, bx1, by1],
	};
}
