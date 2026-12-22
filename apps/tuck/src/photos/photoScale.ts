import { Platform } from "react-native";
import type { Size } from "@/editor/core";

// Caps 48MP+ camera modes so imports fit storage limits. A 24MP iPhone photo
// (5712×4284) fits as is.
export const MAX_PHOTO_PIXELS = 25_000_000;

// Photos larger than this are scaled down for the canvas while keeping the
// full file for export. iOS and Android need it small: every photo on screen
// has to fit in the 128 MB of textures Skia keeps (see `PHOTO_TEXTURE_BUDGET`).
// 1280 takes 5 MB, and is about as wide as a phone or tablet draws a canvas.
export const PREVIEW_LONG_SIDE = Platform.OS === "web" ? 4096 : 1280;

// Looks the same as 1, at about half the size on disk. Export uses 0.95.
export const JPEG_QUALITY = 0.92;

// How much to shrink a photo to fit every limit, or 1 if it already does.
export function photoScale(
	photo: Size,
	maxPixels: number,
	maxShortSide = Number.POSITIVE_INFINITY,
	maxLongSide = Number.POSITIVE_INFINITY,
): number {
	return Math.min(
		1,
		Math.sqrt(maxPixels / (photo.width * photo.height)),
		maxShortSide / Math.min(photo.width, photo.height),
		maxLongSide / Math.max(photo.width, photo.height),
	);
}

export function scaledPhotoSize(
	photo: Size,
	maxShortSide?: number,
	maxLongSide?: number,
): Size {
	const scale = photoScale(photo, MAX_PHOTO_PIXELS, maxShortSide, maxLongSide);
	if (scale >= 1) return { width: photo.width, height: photo.height };
	return {
		width: Math.floor(photo.width * scale),
		height: Math.floor(photo.height * scale),
	};
}

// Null when the photo is small enough to need no preview.
export function previewSize(photo: Size): Size | null {
	const scale = photoScale(
		photo,
		Number.POSITIVE_INFINITY,
		Number.POSITIVE_INFINITY,
		PREVIEW_LONG_SIDE,
	);
	if (scale >= 1) return null;
	return {
		width: Math.floor(photo.width * scale),
		height: Math.floor(photo.height * scale),
	};
}

/** True when every byte of an `Alpha_8` buffer is 255, scanning four at a time. */
export function allAlphaOpaque(alpha: Uint8Array): boolean {
	const { length } = alpha;
	let index = 0;
	const misalign = alpha.byteOffset & 3;
	if (misalign !== 0) {
		const prefix = Math.min(length, 4 - misalign);
		for (; index < prefix; index++) {
			if (alpha[index] !== 255) return false;
		}
	}
	const words = (length - index) >>> 2;
	if (words > 0) {
		const view = new Uint32Array(alpha.buffer, alpha.byteOffset + index, words);
		for (let i = 0; i < words; i++) {
			if (view[i] !== 0xffffffff) return false;
		}
		index += words << 2;
	}
	for (; index < length; index++) {
		if (alpha[index] !== 255) return false;
	}
	return true;
}
