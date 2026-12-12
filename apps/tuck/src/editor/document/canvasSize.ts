export const MIN_CANVAS_SIDE = 16;
// Export's limit: a longer side would be shrunk on the way out.
export const MAX_CANVAS_SIDE = 8192;
// Matches the photo picker's limit: as large as the editor and export
// already hold.
export const MAX_CANVAS_PIXELS = 25_000_000;

/** `side` in whole pixels, within the limits beside `other`. A canvas already past them can keep its size. */
export function clampCanvasSide(
	side: number,
	current: number,
	other: number,
): number {
	const most = Math.max(
		current,
		Math.min(MAX_CANVAS_SIDE, Math.floor(MAX_CANVAS_PIXELS / other)),
	);
	return Math.min(most, Math.max(MIN_CANVAS_SIDE, Math.round(side)));
}
