export type BrushSize = {
	// Width as a share of the canvas's shorter side.
	share: number;
	// Null for a brush without one.
	opacity: number | null;
};

/** What the canvas needs to change the open tool's brush by dragging. */
export type BrushSizing = BrushSize & {
	range: readonly [number, number];
	minOpacity: number;
	// The canvas's shorter side, in document pixels.
	shortSide: number;
	// Shows a size on what it restyles, until `onEnd`. Omitted when that's nothing.
	onPreview?: (size: BrushSize) => void;
	// Null leaves the brush as it was.
	onEnd: (size: BrushSize | null) => void;
};

const SCRUB_SIZE_PX = 240;
const SCRUB_OPACITY_PX = 160;
// How far a drag strays up or down before it changes the opacity too.
export const OPACITY_DEADZONE_PX = 12;

// Logarithmic, so thin lines get as much of a slider as thick ones.
export function alongOfSize(
	[min, max]: readonly [number, number],
	share: number,
): number {
	"worklet";
	const along = Math.log(Math.max(share, 0) / min) / Math.log(max / min);
	return Math.min(1, Math.max(0, along));
}

export function sizeAlong(
	[min, max]: readonly [number, number],
	along: number,
): number {
	"worklet";
	const clamped = Math.min(1, Math.max(0, along));
	const share = min * (max / min) ** clamped;
	return Math.round(Math.min(max, Math.max(min, share)) * 1e5) / 1e5;
}

export function scrubbedOpacity(
	start: number,
	min: number,
	// Up is positive, and past the deadzone already.
	rise: number,
): number {
	"worklet";
	if (rise === 0) return start;
	const opacity = start + (rise / SCRUB_OPACITY_PX) * (1 - min);
	return Math.round(Math.min(1, Math.max(min, opacity)) * 100) / 100;
}

// A size typed in can be past the range, so a drag back to where it began
// leaves it as it was.
export function scrubbedSize(
	range: readonly [number, number],
	start: number,
	dx: number,
): number {
	"worklet";
	const from = alongOfSize(range, start);
	const along = Math.min(1, Math.max(0, from + dx / SCRUB_SIZE_PX));
	return along === from ? start : sizeAlong(range, along);
}
