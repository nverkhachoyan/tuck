import type { Point } from "../../document/geometry.ts";

const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_SLOP_PX = 12;

const NO_TAP = { time: 0, x: 0, y: 0 };

export function createDoubleTap() {
	let last = NO_TAP;
	return {
		tap(point: Point, now = Date.now()): boolean {
			const double =
				now - last.time < DOUBLE_TAP_MS &&
				Math.hypot(point.x - last.x, point.y - last.y) < DOUBLE_TAP_SLOP_PX;
			last = double ? NO_TAP : { time: now, ...point };
			return double;
		},
		reset() {
			last = NO_TAP;
		},
	};
}
