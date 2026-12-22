export function assertNever(value: never): never {
	throw new Error(`Unhandled case: ${JSON.stringify(value)}`);
}

export type Fields = Record<string, unknown>;

export function isFields(value: unknown): value is Fields {
	return typeof value === "object" && value !== null;
}

export function isPositive(value: unknown): boolean {
	return typeof value === "number" && value > 0;
}

export function isColorOrNull(value: unknown): boolean {
	return value === null || typeof value === "string";
}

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

// Stored sizes are rounded to this step, and one that must stay above 0 can't
// round below it: a saved 0 fails the layer's check on open.
export const MIN_STORED_SIZE = 0.01;
