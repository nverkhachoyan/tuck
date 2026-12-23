import type { Transform } from "../../document/geometry";

/** Canvas pixels per pixel of a layer's own, for sizes that keep their shape
 *  under an uneven scale, as corner radii and borders do. */
export function frameScale({
	scaleX,
	scaleY,
}: Pick<Transform, "scaleX" | "scaleY">): number {
	return Math.min(Math.abs(scaleX) || 1, Math.abs(scaleY) || 1);
}

/** A stored size's whole-number range in canvas pixels, for its control. */
export function canvasPixelRange(storedMax: number, scale: number) {
	const max = Math.max(1, Math.round(storedMax * scale));
	// Both ends match the stored maximum, which rounding would miss.
	return {
		max,
		toShown: (stored: number) =>
			stored >= storedMax ? max : Math.min(max, Math.round(stored * scale)),
		toStored: (shown: number) => (shown >= max ? storedMax : shown / scale),
	};
}
