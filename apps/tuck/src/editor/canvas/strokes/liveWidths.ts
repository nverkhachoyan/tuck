import { settledLength, taperedWidth } from "../../layers/drawing/penWidths.ts";

// A growing line's widths, so a frame works out only the end that can still change.
export type LiveWidths = {
	lengths: number[];
	// What `taperWidths` would save if the line ended here.
	widths: number[];
	// How many points, from the start, have their final width.
	settled: number;
};

export function createLiveWidths(): LiveWidths {
	"worklet";
	return { lengths: [], widths: [], settled: 0 };
}

// Changes `live` in place. Points may only have been added since the last call.
// `shares` is empty for a line that's even.
export function updateLiveWidths(
	live: LiveWidths,
	points: readonly number[],
	shares: readonly number[],
	width: number,
) {
	"worklet";
	const count = points.length / 2;
	const { lengths, widths } = live;
	for (let i = lengths.length; i < count; i++) {
		if (i === 0) {
			lengths.push(0);
			continue;
		}
		const dx = points[i * 2] - points[i * 2 - 2];
		const dy = points[i * 2 + 1] - points[i * 2 - 1];
		lengths.push(lengths[i - 1] + Math.hypot(dx, dy));
	}
	const total = lengths[count - 1];
	const varies = count > 1 && shares.length === count;
	for (let i = live.settled; i < count; i++) {
		widths[i] = varies
			? taperedWidth(shares[i], lengths[i], total, width)
			: 100;
	}
	if (!varies) return;
	const until = settledLength(total, width);
	if (until <= 0) return;
	while (live.settled < count && lengths[live.settled] <= until) {
		live.settled += 1;
	}
}
