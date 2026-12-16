const clamp01 = (value: number) => {
	"worklet";
	return Math.min(1, Math.max(0, value));
};

const ease = (t: number) => {
	"worklet";
	return t * t * (3 - 2 * t);
};

// In screen points per millisecond. Ordinary writing stays near `SLOW`.
const SLOW = 0.25;
const FAST = 3;
const FAST_THINNING = 0.3;

// The share of a pen's width it draws at a speed, for a finger or mouse.
export function speedShare(speed: number): number {
	"worklet";
	if (speed <= SLOW) return 1;
	const along = Math.log(speed / SLOW) / Math.log(FAST / SLOW);
	return 1 - FAST_THINNING * ease(clamp01(along));
}

// iOS reports force as a share of the most a Pencil can sense, and writing uses
// well under half of it.
const FIRM_PRESSURE = 0.42;
const LIGHT_THINNING = 0.46;

export function pressureShare(pressure: number): number {
	"worklet";
	return 1 - LIGHT_THINNING * (1 - clamp01(pressure / FIRM_PRESSURE) ** 0.75);
}

// In the pen's widths.
const TAPER = 5;
const END_THINNING = 0.45;
// The most of a line each end's taper takes.
const TAPER_REACH = 0.4;

// Once a line is this long, in its widths, a point's width depends only on the
// ends nearer than `TAPER`.
const GROWN = TAPER / TAPER_REACH;

// A whole percent of `width`. `share` is the speed's or pressure's, `along` the
// point's distance from the line's start, and `total` the line's length.
export function taperedWidth(
	share: number,
	along: number,
	total: number,
	width: number,
): number {
	"worklet";
	// Both effects grow with the line, so a dot becomes one without a jump.
	const varied = 1 - (1 - share) * ease(clamp01(total / width));
	const depth = END_THINNING * ease(clamp01(total / (TAPER * width)));
	const reach = Math.min(TAPER * width, TAPER_REACH * total);
	if (reach <= 0) return Math.max(1, Math.round(varied * 100));
	const toStart = 1 - clamp01(along / reach);
	const toEnd = 1 - clamp01((total - along) / reach);
	const ends = (1 - depth * toStart * toStart) * (1 - depth * toEnd * toEnd);
	return Math.max(1, Math.round(varied * ends * 100));
}

// The distance from the start past which a growing line can still change.
export function settledLength(total: number, width: number): number {
	"worklet";
	return total < GROWN * width ? 0 : total - TAPER * width;
}

// The widths a stroke is saved with, or undefined when it's even.
export function taperWidths(
	points: readonly number[],
	shares: readonly number[],
	width: number,
): number[] | undefined {
	const count = points.length / 2;
	if (count < 2 || shares.length !== count) return undefined;
	const lengths = [0];
	for (let i = 1; i < count; i++) {
		const dx = points[i * 2] - points[i * 2 - 2];
		const dy = points[i * 2 + 1] - points[i * 2 - 1];
		lengths.push(lengths[i - 1] + Math.hypot(dx, dy));
	}
	const total = lengths[count - 1];
	const widths = shares.map((share, i) =>
		taperedWidth(share, lengths[i], total, width),
	);
	return widths.every((each) => each === 100) ? undefined : widths;
}
