import type { Size } from "../editor/core.ts";

// Caps 48MP+ camera modes so imports fit storage limits. A 24MP iPhone photo
// (5712×4284) fits as is.
export const MAX_PHOTO_PIXELS = 25_000_000;

// Photos larger than this are scaled down for the canvas while keeping the
// full file for export.
export const PREVIEW_LONG_SIDE = 4096;

// Looks the same as 1, at about half the size on disk. Export uses 0.95.
export const JPEG_QUALITY = 0.92;

// Scale factor to fit the pixel and side limits, or 1 when it already fits.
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

// Canvas preview size, or null when no preview is needed.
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
