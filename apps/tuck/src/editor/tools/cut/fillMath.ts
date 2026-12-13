import type { Rect, Size } from "../../document/geometry.ts";

// MI-GAN's input and output are this square.
export const FILL_SIDE = 512;

// Every share below was tuned on 15 photos and checked on 16 others.
// The hole reaches past the selection, whose soft edge would otherwise bleed
// into the fill.
const GROWTH = 0.04;
const MIN_GROWTH = 3;
// The crop's side over the hole's: less leaves a ghost of a large object.
const CONTEXT = 2;
// A large hole's middle is filled again, once its surroundings are.
const CORE_SHRINK = 0.1;
const CORE_MIN_SHARE = 0.15;
const CORE_FADE = 3;
// Out of 255: thin parts cover a pixel only partly, but a mask's haze isn't
// part of the selection.
const SELECTED = 32;
const SHOWN = 128;
// The photo's most extreme tints, left out as noise of what a fill can match.
const TINT_OUTLIERS = 0.005;
// Out of the crop's pixels: with fewer to go on, the fill is made up.
const MIN_KNOWN_SHARE = 0.02;

export type FillPlan = {
	// In the image's own pixels, inside it.
	crop: Rect;
	// The crop's pixels are stretched to a square, so each side has its own.
	growth: Size;
	// The grown hole's longer side, in the square's pixels.
	holeSide: number;
	refillCore: boolean;
};

// `selected` is the selection's bounds in an image of `size`, and `share` how
// much of the image it covers.
export function planFill(selected: Rect, size: Size, share: number): FillPlan {
	const margin = Math.max(
		MIN_GROWTH,
		Math.max(selected.width, selected.height) * GROWTH,
	);
	const left = Math.max(0, selected.x - margin);
	const top = Math.max(0, selected.y - margin);
	const right = Math.min(size.width, selected.x + selected.width + margin);
	const bottom = Math.min(size.height, selected.y + selected.height + margin);
	const longer = Math.max(right - left, bottom - top);
	const side = Math.max(FILL_SIDE, longer * CONTEXT);
	const [x, width] = span((left + right) / 2, side, size.width);
	const [y, height] = span((top + bottom) / 2, side, size.height);
	return {
		crop: { x, y, width, height },
		growth: {
			width: (margin * FILL_SIDE) / width,
			height: (margin * FILL_SIDE) / height,
		},
		holeSide: (longer * FILL_SIDE) / Math.max(width, height),
		refillCore: share > CORE_MIN_SHARE,
	};
}

function span(center: number, side: number, limit: number): [number, number] {
	const length = Math.min(Math.round(side), Math.round(limit));
	const start = Math.round(center - length / 2);
	return [Math.max(0, Math.min(Math.round(limit) - length, start)), length];
}

// Bounds of the selected pixels, and their share of the image. `pixels` is
// RGBA, gray where the selection is.
export function selectedPixels(
	pixels: Uint8Array,
	width: number,
	height: number,
): { bounds: Rect; share: number } | null {
	let [left, right, top, bottom, count] = [width, -1, height, -1, 0];
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			if (pixels[(y * width + x) * 4] < SELECTED) continue;
			count++;
			if (x < left) left = x;
			if (x > right) right = x;
			if (y < top) top = y;
			bottom = y;
		}
	}
	if (count === 0) return null;
	return {
		bounds: {
			x: left,
			y: top,
			width: right - left + 1,
			height: bottom - top + 1,
		},
		share: count / (width * height),
	};
}

// 1 in the hole and 0 on the photo, a pixel each of the square.
export type Hole = Uint8Array;

// `selection` is RGBA, gray where the selection is.
export function holeFrom(selection: Uint8Array, plan: FillPlan): Hole {
	const hole = new Uint8Array(FILL_SIDE * FILL_SIDE);
	for (let i = 0; i < hole.length; i++) {
		hole[i] = selection[i * 4] >= SELECTED ? 1 : 0;
	}
	return grow(hole, plan.growth);
}

/**
 * The network's input: the square's `photo` as RGBA, with its alpha 0 in the
 * hole and wherever `shown` (the photo's cut as RGBA grays, or null without
 * one) already hides it, so what was removed earlier doesn't come back. Null
 * when too little of the photo is left to fill from.
 */
export function networkInput(
	photo: Uint8Array,
	hole: Hole,
	shown: Uint8Array | null,
): Uint8Array | null {
	const input = new Uint8Array(photo);
	let known = 0;
	for (let i = 0; i < hole.length; i++) {
		const keep = hole[i] === 0 && (!shown || shown[i * 4] >= SHOWN);
		input[i * 4 + 3] = keep ? 255 : 0;
		if (keep) known++;
	}
	return known < hole.length * MIN_KNOWN_SHARE ? null : input;
}

// The photo's pixels where `input` keeps them, else the network's, whose tint
// is held to the photo's: it can paint a blue streak in a sepia photo.
export function composite(input: Uint8Array, output: Uint8Array): Uint8Array {
	const [lowRed, highRed] = tintRange(input, 0);
	const [lowBlue, highBlue] = tintRange(input, 2);
	const filled = new Uint8Array(input);
	for (let i = 0; i < input.length; i += 4) {
		filled[i + 3] = 255;
		if (input[i + 3] !== 0) continue;
		const gray = grayAt(output, i);
		const red = clamp(output[i] - gray, lowRed, highRed);
		const blue = clamp(output[i + 2] - gray, lowBlue, highBlue);
		// What keeps the gray as it was.
		const green = -(RED * red + BLUE * blue) / GREEN;
		filled[i] = clamp(Math.round(gray + red), 0, 255);
		filled[i + 1] = clamp(Math.round(gray + green), 0, 255);
		filled[i + 2] = clamp(Math.round(gray + blue), 0, 255);
	}
	return filled;
}

const RED = 0.299;
const GREEN = 0.587;
const BLUE = 0.114;

const grayAt = (pixels: Uint8Array, i: number) =>
	RED * pixels[i] + GREEN * pixels[i + 1] + BLUE * pixels[i + 2];

const clamp = (value: number, low: number, high: number) =>
	Math.max(low, Math.min(high, value));

// How far a channel strays from gray in the pixels `input` keeps.
function tintRange(input: Uint8Array, channel: 0 | 2): [number, number] {
	const counts = new Uint32Array(511);
	let known = 0;
	for (let i = 0; i < input.length; i += 4) {
		if (input[i + 3] === 0) continue;
		counts[Math.round(input[i + channel] - grayAt(input, i)) + 255]++;
		known++;
	}
	const outliers = known * TINT_OUTLIERS;
	let low = 0;
	let high = counts.length - 1;
	for (let seen = counts[low]; seen <= outliers && low < high; ) {
		seen += counts[++low];
	}
	for (let seen = counts[high]; seen <= outliers && high > low; ) {
		seen += counts[--high];
	}
	return [low - 255, high - 255];
}

// The hole's middle, or null when it's too thin to have one.
export function coreOf(hole: Hole, plan: FillPlan): Hole | null {
	const radius = plan.holeSide * CORE_SHRINK;
	const core = shrink(hole, { width: radius, height: radius });
	return core.includes(1) ? core : null;
}

// `again` over `filled` in the core, fading at its edge.
export function blendCore(
	filled: Uint8Array,
	again: Uint8Array,
	core: Hole,
): Uint8Array {
	const alpha = blur(core, CORE_FADE);
	const blended = new Uint8Array(filled);
	for (let i = 0; i < core.length; i++) {
		if (core[i] === 0) continue;
		for (let c = i * 4; c < i * 4 + 3; c++) {
			blended[c] = Math.round(filled[c] * (1 - alpha[i]) + again[c] * alpha[i]);
		}
	}
	return blended;
}

/**
 * `filled` as a patch over the photo, unpremultiplied. It fades out within the
 * margin the hole grew by, so its edge never crosses what was selected.
 */
export function patchFrom(
	filled: Uint8Array,
	hole: Hole,
	plan: FillPlan,
): Uint8Array {
	const ramp = {
		width: Math.max(1.2, plan.growth.width / 2),
		height: Math.max(1.2, plan.growth.height / 2),
	};
	const alpha = blur(shrink(hole, ramp), Math.min(ramp.width, ramp.height) / 2);
	const patch = new Uint8Array(filled);
	for (let i = 0; i < hole.length; i++) {
		patch[i * 4 + 3] = Math.round(alpha[i] * 255);
	}
	return patch;
}

export function grow(hole: Hole, radius: Size): Hole {
	return boxPass(hole, radius, (inside) => inside > 0);
}

// The square's edges only ever meet the hole at the photo's own, where there's
// nothing to shrink from.
export function shrink(hole: Hole, radius: Size): Hole {
	return boxPass(hole, radius, (inside, window) => inside === window);
}

// Whether each pixel passes `test` of how many hole pixels are in the box
// around it, cut off at the square's edges.
function boxPass(
	hole: Hole,
	radius: Size,
	test: (inside: number, window: number) => boolean,
): Hole {
	const n = FILL_SIDE;
	const across = new Uint8Array(hole.length);
	const passed = new Uint8Array(hole.length);
	const pass = (
		from: Uint8Array,
		to: Uint8Array,
		r: number,
		start: number,
		step: number,
	) => {
		let inside = 0;
		for (let i = 0; i < Math.min(r, n); i++) inside += from[start + i * step];
		for (let i = 0; i < n; i++) {
			if (i + r < n) inside += from[start + (i + r) * step];
			if (i - r - 1 >= 0) inside -= from[start + (i - r - 1) * step];
			const window = Math.min(n - 1, i + r) - Math.max(0, i - r) + 1;
			to[start + i * step] = test(inside, window) ? 1 : 0;
		}
	};
	const rx = Math.round(radius.width);
	const ry = Math.round(radius.height);
	for (let y = 0; y < n; y++) pass(hole, across, rx, y * n, 1);
	for (let x = 0; x < n; x++) pass(across, passed, ry, x, n);
	return passed;
}

// Gaussian, with the edge pixels repeated past the edges.
function blur(hole: Hole, sigma: number): Float32Array {
	const n = FILL_SIDE;
	const reach = Math.ceil(sigma * 3);
	const weights: number[] = [];
	for (let i = -reach; i <= reach; i++) {
		weights.push(Math.exp(-(i * i) / (2 * sigma * sigma)));
	}
	const total = weights.reduce((sum, weight) => sum + weight, 0);
	const pass = (
		from: ArrayLike<number>,
		to: Float32Array,
		start: number,
		step: number,
	) => {
		// Most of a hole is flat, and blurring it changes nothing: skipping that
		// saves seconds on an old phone. `run` counts the equal values up to
		// `ahead`.
		let last = from[start];
		let run = reach * 2 + 1;
		for (let ahead = 1; ahead < n + reach; ahead++) {
			const value = ahead < n ? from[start + ahead * step] : last;
			run = value === last ? run + 1 : 1;
			last = value;
			const i = ahead - reach;
			if (i < 0) continue;
			if (run > reach * 2) {
				to[start + i * step] = value;
				continue;
			}
			let sum = 0;
			for (let k = -reach; k <= reach; k++) {
				const at = i + k < 0 ? 0 : i + k >= n ? n - 1 : i + k;
				sum += from[start + at * step] * weights[k + reach];
			}
			to[start + i * step] = sum / total;
		}
	};
	const across = new Float32Array(hole.length);
	const blurred = new Float32Array(hole.length);
	for (let y = 0; y < n; y++) pass(hole, across, y * n, 1);
	for (let x = 0; x < n; x++) pass(across, blurred, x, n);
	return blurred;
}
