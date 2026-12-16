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
	onStep: (step: 1 | -1) => void;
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

/**
 * The size a slider dragged to `along` sets. A size typed in can be past the
 * slider's ends, so one dragged back to where it began is left as it was.
 */
export function slidSize(
	range: readonly [number, number],
	start: number,
	along: number,
): number {
	"worklet";
	const clamped = Math.min(1, Math.max(0, along));
	return clamped === alongOfSize(range, start)
		? start
		: sizeAlong(range, clamped);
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

export function scrubbedSize(
	range: readonly [number, number],
	start: number,
	dx: number,
): number {
	"worklet";
	return slidSize(range, start, alongOfSize(range, start) + dx / SCRUB_SIZE_PX);
}

const SLIDER_HEIGHT = 208;
const SLIDER_MIN_HEIGHT = 120;

/**
 * Where the edge slider goes between `top` and `bottom`: centered, unless that
 * reaches into `clearBelow`, kept for Fit. Null when it would be too short.
 */
export function placeBrushSlider(
	top: number,
	bottom: number,
	{ margin, clearBelow }: { margin: number; clearBelow: number },
): { top: number; height: number } | null {
	const first = top + margin;
	const last = bottom - clearBelow - margin;
	const height = Math.min(SLIDER_HEIGHT, last - first);
	if (height < SLIDER_MIN_HEIGHT) return null;
	const centered = (top + bottom - height) / 2;
	return { top: Math.max(first, Math.min(last - height, centered)), height };
}
