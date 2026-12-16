// Ruler and grid spacing, in document pixels, for a viewport's scale in points
// per document pixel.

export const RULERS_KEY = "rulers";
export const RULER_DEPTH = 22;
const MIN_TICK_GAP = 8;
// Archivo Narrow's figures at the rulers' 10pt, a little generous.
const DIGIT_WIDTH = 5.5;
const LABEL_GAP = 12;

/** The smallest of 1, 2, 5, 10, 20, 50, … that's at least `minimum`, and never under 1. */
export function niceStep(minimum: number): number {
	"worklet";
	if (!(minimum > 1)) return 1;
	const power = 10 ** Math.floor(Math.log10(minimum));
	for (const multiple of [1, 2, 5]) {
		if (multiple * power >= minimum) return multiple * power;
	}
	return 10 * power;
}

export function labelWidth(value: number): number {
	"worklet";
	return String(Math.round(value)).length * DIGIT_WIDTH;
}

export type RulerSpacing = {
	// Numbered, and the grid's major lines.
	label: number;
	// The grid's minor lines and the rulers' mid ticks, or 0 for none.
	half: number;
	tick: number;
};

/** Spacing for a span of document pixels from `from` to `to` shown at `scale`. */
export function rulerSpacing(
	scale: number,
	from: number,
	to: number,
): RulerSpacing {
	"worklet";
	const widest = Math.max(labelWidth(from), labelWidth(to));
	const label = niceStep((widest + LABEL_GAP) / scale);
	const fits = (step: number) =>
		Number.isInteger(step) && step * scale >= MIN_TICK_GAP;
	const half = fits(label / 2) ? label / 2 : 0;
	let tick = label;
	for (const parts of [10, 5, 2]) {
		if (fits(label / parts)) {
			tick = label / parts;
			break;
		}
	}
	return { label, half, tick };
}

/** Each multiple of `step` from `from` to `to`, at most `limit` of them. */
export function stepsBetween(
	from: number,
	to: number,
	step: number,
	limit = 1000,
): number[] {
	"worklet";
	const out: number[] = [];
	if (!(step > 0)) return out;
	for (
		let value = Math.ceil(from / step) * step;
		value <= to && out.length < limit;
		value += step
	) {
		// -0 would label as "0" but isn't equal under Object.is.
		out.push(value === 0 ? 0 : value);
	}
	return out;
}

// Shown unless hidden on purpose.
export function parseRulers(saved: unknown): boolean {
	return saved !== false;
}
