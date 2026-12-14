import type { TextPoint } from "./caretLayout.ts";
import type { TextSelection } from "./selection.ts";

const DEFAULT_INTERVAL_MS = 350;
const DEFAULT_SLOP_PX = 12;

export type TapCount = 1 | 2 | 3;

export type MultiTapOptions = {
	intervalMs?: number;
	slopPx?: number;
};

/**
 * Classifies rapid nearby taps into 1 (caret), 2 (word), or 3 (line) taps,
 * cycling back to 1 on a fourth tap or after a pause/move.
 */
export function createMultiTap(options: MultiTapOptions = {}) {
	const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS;
	const slopPx = options.slopPx ?? DEFAULT_SLOP_PX;
	let lastTime = 0;
	let lastX = 0;
	let lastY = 0;
	let count = 0;

	return {
		tap(point: TextPoint, now = Date.now()): TapCount {
			const near =
				count > 0 &&
				now - lastTime < intervalMs &&
				Math.hypot(point.x - lastX, point.y - lastY) < slopPx;
			count = near ? (count % 3) + 1 : 1;
			lastTime = now;
			lastX = point.x;
			lastY = point.y;
			return count as TapCount;
		},
		reset() {
			count = 0;
			lastTime = 0;
		},
	};
}

/**
 * Extends a unit-granularity selection (word or line) during double/triple-tap
 * drag from `anchorRange` to `currentRange`, preserving drag direction.
 */
export function extendUnitRange(
	anchorRange: TextSelection,
	currentRange: TextSelection,
): TextSelection {
	if (currentRange.start < anchorRange.start) {
		return {
			start: currentRange.start,
			end: anchorRange.end,
			direction: "backward",
		};
	}
	if (currentRange.end > anchorRange.end) {
		return {
			start: anchorRange.start,
			end: currentRange.end,
			direction: "forward",
		};
	}
	return {
		start: anchorRange.start,
		end: anchorRange.end,
		direction: anchorRange.start === anchorRange.end ? "none" : "forward",
	};
}
