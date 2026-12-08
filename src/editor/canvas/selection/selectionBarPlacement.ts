import {
	type Box,
	type Point,
	type Rect,
	type Size,
	type Transform,
	toDocumentSpace,
} from "../../document/geometry.ts";
import type { DocumentViewport } from "../viewport/viewport.ts";

export function selectionScreenBounds(
	transform: Transform,
	box: Box,
	viewport: DocumentViewport,
): Rect {
	"worklet";
	let left = Number.POSITIVE_INFINITY;
	let top = Number.POSITIVE_INFINITY;
	let right = Number.NEGATIVE_INFINITY;
	let bottom = Number.NEGATIVE_INFINITY;
	for (const [sx, sy] of [
		[-1, -1],
		[1, -1],
		[1, 1],
		[-1, 1],
	]) {
		const corner = toDocumentSpace(transform, {
			x: sx * box.halfWidth,
			y: sy * box.halfHeight,
		});
		const x = viewport.offsetX + corner.x * viewport.scale;
		const y = viewport.offsetY + corner.y * viewport.scale;
		left = Math.min(left, x);
		top = Math.min(top, y);
		right = Math.max(right, x);
		bottom = Math.max(bottom, y);
	}
	return { x: left, y: top, width: right - left, height: bottom - top };
}

function overlapArea(a: Rect, b: Rect): number {
	"worklet";
	const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
	const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
	return width > 0 && height > 0 ? width * height : 0;
}

// Picks the candidate (above, below, or on the table just outside `photo`) that
// fits inside `area` and covers the least of `photo`; falls back to clamping.
export function placeSelectionBar(
	selection: Rect,
	bar: Size,
	area: Size,
	gaps: { above: number; below: number; margin: number },
	photo: Rect,
): Point {
	"worklet";
	const { above, below, margin } = gaps;
	const clamp = (value: number, min: number, max: number) =>
		Math.max(min, Math.min(value, max));
	const x = clamp(
		selection.x + selection.width / 2 - bar.width / 2,
		margin,
		area.width - margin - bar.width,
	);
	const aboveY = selection.y - above - bar.height;
	const belowY = selection.y + selection.height + below;
	const lowest = area.height - margin - bar.height;
	const fits = (y: number) => y >= margin && y <= lowest;
	// Table spots count only past the selection's own spot on that side and
	// within two bar heights, so the bar never jumps across or strays too far.
	const overPhoto = photo.y - below - bar.height;
	const underPhoto = photo.y + photo.height + below;
	const candidates = [
		{ y: aboveY, away: 0 },
		{ y: belowY, away: 0 },
		{ y: overPhoto, away: fits(aboveY) ? aboveY - overPhoto : -1 },
		{ y: underPhoto, away: fits(belowY) ? underPhoto - belowY : -1 },
	];
	let best = -1;
	let bestCovered = 0;
	let bestAway = 0;
	for (let index = 0; index < candidates.length; index++) {
		const { y, away } = candidates[index];
		if (!fits(y) || away < 0 || away > bar.height * 2) continue;
		const covered = overlapArea(
			{ x, y, width: bar.width, height: bar.height },
			photo,
		);
		// Within a square point counts as the same, so rounding never flips it.
		const better =
			best === -1 ||
			covered < bestCovered - 1 ||
			(covered <= bestCovered + 1 && away < bestAway);
		if (better) {
			best = index;
			bestCovered = covered;
			bestAway = away;
		}
	}
	if (best !== -1) return { x, y: candidates[best].y };
	const y = clamp(
		aboveY < margin && belowY <= lowest ? belowY : aboveY,
		margin,
		lowest,
	);
	return { x, y };
}
