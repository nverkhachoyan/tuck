import {
	type Box,
	boundingBox,
	cosSin,
	type Size,
	type Transform,
} from "../../document/geometry";

export const ROTATION_SNAP = (4 * Math.PI) / 180;

export function snapTo(
	value: number,
	target: number,
	tolerance: number,
): number | null {
	"worklet";
	return Math.abs(value - target) <= tolerance ? target : null;
}

// Center snaps win ties over edge snaps so a canvas-width layer shows the center guide.
export function snapSpan(
	center: number,
	halfLength: number,
	edges: readonly number[],
	centers: readonly number[],
	tolerance: number,
): { center: number; line: number } | null {
	"worklet";
	let snap: { center: number; line: number } | null = null;
	let closest = Number.POSITIVE_INFINITY;
	for (const line of centers) {
		const distance = Math.abs(line - center);
		if (distance <= tolerance && distance < closest) {
			snap = { center: line, line };
			closest = distance;
		}
	}
	for (const line of edges) {
		for (const side of [-1, 1]) {
			const distance = Math.abs(line - (center + side * halfLength));
			if (distance <= tolerance && distance < closest) {
				snap = { center: line - side * halfLength, line };
				closest = distance;
			}
		}
	}
	return snap;
}

export function snapAngle(
	angle: number,
	step: number,
	tolerance: number,
): number | null {
	"worklet";
	return snapTo(angle, Math.round(angle / step) * step, tolerance);
}

export type AxisLines = { edges: number[]; centers: number[] };

export type SnapRect = {
	left: number;
	right: number;
	top: number;
	bottom: number;
};

export type SpacingGuide = {
	axis: "x" | "y";
	start: number;
	end: number;
	crossPosition: number;
	gapPx: number;
};

const MIN_SPACING_GAP = 0.5;

function overlapMid(
	aStart: number,
	aEnd: number,
	bStart: number,
	bEnd: number,
): number {
	"worklet";
	const lo = Math.max(aStart, bStart);
	const hi = Math.min(aEnd, bEnd);
	return (lo + hi) / 2;
}

/**
 * Snaps a dragged box along `axis` to match equal gaps with nearby aligned
 * siblings: between `[A]—[dragged]—[B]`, after `[A]—[B]—[dragged]`, or before
 * `[dragged]—[A]—[B]`. Only siblings overlapping the dragged perpendicular span
 * participate.
 */
export function snapEqualSpacing(
	axis: "x" | "y",
	center: number,
	halfLength: number,
	crossStart: number,
	crossEnd: number,
	siblings: readonly SnapRect[],
	tolerance: number,
): { center: number; guides: SpacingGuide[] } | null {
	"worklet";
	const aligned: {
		start: number;
		end: number;
		crossStart: number;
		crossEnd: number;
	}[] = [];
	for (const sib of siblings) {
		const sibCrossStart = axis === "x" ? sib.top : sib.left;
		const sibCrossEnd = axis === "x" ? sib.bottom : sib.right;
		if (sibCrossEnd <= crossStart || sibCrossStart >= crossEnd) continue;
		aligned.push({
			start: axis === "x" ? sib.left : sib.top,
			end: axis === "x" ? sib.right : sib.bottom,
			crossStart: sibCrossStart,
			crossEnd: sibCrossEnd,
		});
	}
	if (aligned.length < 2) return null;
	aligned.sort((a, b) => a.start - b.start || a.end - b.end);

	const dragStart = center - halfLength;
	const dragEnd = center + halfLength;
	const dragLength = halfLength * 2;

	let bestCenter: number | null = null;
	let bestDist = Number.POSITIVE_INFINITY;
	let bestPriority = 99;
	let bestGuides: SpacingGuide[] = [];

	const consider = (
		targetCenter: number,
		priority: number,
		guides: SpacingGuide[],
	) => {
		"worklet";
		const dist = Math.abs(targetCenter - center);
		if (dist > tolerance) return;
		if (
			dist < bestDist - 1e-6 ||
			(Math.abs(dist - bestDist) <= 1e-6 && priority < bestPriority)
		) {
			bestCenter = targetCenter;
			bestDist = dist;
			bestPriority = priority;
			bestGuides = guides;
		}
	};

	// Case 1: between two siblings [A] —gap— [dragged] —gap— [B].
	let nearestLeft: (typeof aligned)[number] | null = null;
	let nearestRight: (typeof aligned)[number] | null = null;
	for (const sib of aligned) {
		if (sib.end <= dragStart + tolerance) {
			if (!nearestLeft || sib.end > nearestLeft.end) nearestLeft = sib;
		}
		if (sib.start >= dragEnd - tolerance) {
			if (!nearestRight || sib.start < nearestRight.start) nearestRight = sib;
		}
	}
	if (nearestLeft && nearestRight) {
		const freeSpace = nearestRight.start - nearestLeft.end - dragLength;
		const gap = freeSpace / 2;
		const gapPx = Math.round(gap);
		if (gap > MIN_SPACING_GAP && gapPx >= 1) {
			const targetCenter = (nearestLeft.end + nearestRight.start) / 2;
			consider(targetCenter, 0, [
				{
					axis,
					start: nearestLeft.end,
					end: targetCenter - halfLength,
					crossPosition: overlapMid(
						crossStart,
						crossEnd,
						nearestLeft.crossStart,
						nearestLeft.crossEnd,
					),
					gapPx,
				},
				{
					axis,
					start: targetCenter + halfLength,
					end: nearestRight.start,
					crossPosition: overlapMid(
						crossStart,
						crossEnd,
						nearestRight.crossStart,
						nearestRight.crossEnd,
					),
					gapPx,
				},
			]);
		}
	}

	// Case 2: after two siblings [A] —gap— [B] —gap— [dragged].
	if (nearestLeft) {
		let prevBeforeLeft: (typeof aligned)[number] | null = null;
		for (const sib of aligned) {
			if (sib === nearestLeft) continue;
			if (sib.end <= nearestLeft.start - MIN_SPACING_GAP) {
				if (!prevBeforeLeft || sib.end > prevBeforeLeft.end) {
					prevBeforeLeft = sib;
				}
			}
		}
		if (prevBeforeLeft) {
			const gap = nearestLeft.start - prevBeforeLeft.end;
			const gapPx = Math.round(gap);
			if (gap > MIN_SPACING_GAP && gapPx >= 1) {
				const targetCenter = nearestLeft.end + gap + halfLength;
				consider(targetCenter, 1, [
					{
						axis,
						start: prevBeforeLeft.end,
						end: nearestLeft.start,
						crossPosition: overlapMid(
							prevBeforeLeft.crossStart,
							prevBeforeLeft.crossEnd,
							nearestLeft.crossStart,
							nearestLeft.crossEnd,
						),
						gapPx,
					},
					{
						axis,
						start: nearestLeft.end,
						end: targetCenter - halfLength,
						crossPosition: overlapMid(
							crossStart,
							crossEnd,
							nearestLeft.crossStart,
							nearestLeft.crossEnd,
						),
						gapPx,
					},
				]);
			}
		}
	}

	// Case 3: before two siblings [dragged] —gap— [A] —gap— [B].
	if (nearestRight) {
		let nextAfterRight: (typeof aligned)[number] | null = null;
		for (const sib of aligned) {
			if (sib === nearestRight) continue;
			if (sib.start >= nearestRight.end + MIN_SPACING_GAP) {
				if (!nextAfterRight || sib.start < nextAfterRight.start) {
					nextAfterRight = sib;
				}
			}
		}
		if (nextAfterRight) {
			const gap = nextAfterRight.start - nearestRight.end;
			const gapPx = Math.round(gap);
			if (gap > MIN_SPACING_GAP && gapPx >= 1) {
				const targetCenter = nearestRight.start - gap - halfLength;
				consider(targetCenter, 1, [
					{
						axis,
						start: targetCenter + halfLength,
						end: nearestRight.start,
						crossPosition: overlapMid(
							crossStart,
							crossEnd,
							nearestRight.crossStart,
							nearestRight.crossEnd,
						),
						gapPx,
					},
					{
						axis,
						start: nearestRight.end,
						end: nextAfterRight.start,
						crossPosition: overlapMid(
							nearestRight.crossStart,
							nearestRight.crossEnd,
							nextAfterRight.crossStart,
							nextAfterRight.crossEnd,
						),
						gapPx,
					},
				]);
			}
		}
	}

	return bestCenter === null
		? null
		: { center: bestCenter, guides: bestGuides };
}

/**
 * Computes pixel distance guides from `selection` to a hovered `target` layer
 * (or to the four canvas edges when `target` is null). Used by web Alt-hover.
 */
export function measureDistances(
	selection: SnapRect,
	target: SnapRect | null,
	canvasSize: Size,
): SpacingGuide[] {
	"worklet";
	const guides: SpacingGuide[] = [];
	const selMidX = (selection.left + selection.right) / 2;
	const selMidY = (selection.top + selection.bottom) / 2;

	if (target === null) {
		const leftGap = Math.round(selection.left);
		if (leftGap > 0) {
			guides.push({
				axis: "x",
				start: 0,
				end: selection.left,
				crossPosition: selMidY,
				gapPx: leftGap,
			});
		}
		const rightGap = Math.round(canvasSize.width - selection.right);
		if (rightGap > 0) {
			guides.push({
				axis: "x",
				start: selection.right,
				end: canvasSize.width,
				crossPosition: selMidY,
				gapPx: rightGap,
			});
		}
		const topGap = Math.round(selection.top);
		if (topGap > 0) {
			guides.push({
				axis: "y",
				start: 0,
				end: selection.top,
				crossPosition: selMidX,
				gapPx: topGap,
			});
		}
		const bottomGap = Math.round(canvasSize.height - selection.bottom);
		if (bottomGap > 0) {
			guides.push({
				axis: "y",
				start: selection.bottom,
				end: canvasSize.height,
				crossPosition: selMidX,
				gapPx: bottomGap,
			});
		}
		return guides;
	}

	const crossY =
		target.bottom > selection.top && target.top < selection.bottom
			? overlapMid(selection.top, selection.bottom, target.top, target.bottom)
			: selMidY;
	const crossX =
		target.right > selection.left && target.left < selection.right
			? overlapMid(selection.left, selection.right, target.left, target.right)
			: selMidX;

	if (selection.right < target.left) {
		const gapPx = Math.round(target.left - selection.right);
		if (gapPx > 0) {
			guides.push({
				axis: "x",
				start: selection.right,
				end: target.left,
				crossPosition: crossY,
				gapPx,
			});
		}
	} else if (target.right < selection.left) {
		const gapPx = Math.round(selection.left - target.right);
		if (gapPx > 0) {
			guides.push({
				axis: "x",
				start: target.right,
				end: selection.left,
				crossPosition: crossY,
				gapPx,
			});
		}
	} else if (target.left <= selection.left && target.right >= selection.right) {
		const leftInset = Math.round(selection.left - target.left);
		if (leftInset > 0) {
			guides.push({
				axis: "x",
				start: target.left,
				end: selection.left,
				crossPosition: selMidY,
				gapPx: leftInset,
			});
		}
		const rightInset = Math.round(target.right - selection.right);
		if (rightInset > 0) {
			guides.push({
				axis: "x",
				start: selection.right,
				end: target.right,
				crossPosition: selMidY,
				gapPx: rightInset,
			});
		}
	}

	if (selection.bottom < target.top) {
		const gapPx = Math.round(target.top - selection.bottom);
		if (gapPx > 0) {
			guides.push({
				axis: "y",
				start: selection.bottom,
				end: target.top,
				crossPosition: crossX,
				gapPx,
			});
		}
	} else if (target.bottom < selection.top) {
		const gapPx = Math.round(selection.top - target.bottom);
		if (gapPx > 0) {
			guides.push({
				axis: "y",
				start: target.bottom,
				end: selection.top,
				crossPosition: crossX,
				gapPx,
			});
		}
	} else if (target.top <= selection.top && target.bottom >= selection.bottom) {
		const topInset = Math.round(selection.top - target.top);
		if (topInset > 0) {
			guides.push({
				axis: "y",
				start: target.top,
				end: selection.top,
				crossPosition: selMidX,
				gapPx: topInset,
			});
		}
		const bottomInset = Math.round(target.bottom - selection.bottom);
		if (bottomInset > 0) {
			guides.push({
				axis: "y",
				start: selection.bottom,
				end: target.bottom,
				crossPosition: selMidX,
				gapPx: bottomInset,
			});
		}
	}

	return guides;
}

export function snapRectFor(
	size: Size,
	item: { transform: Transform; box: Box; clipped: boolean },
): SnapRect | null {
	"worklet";
	const { halfWidth, halfHeight } = boundingBox(item.transform, item.box);
	let left = item.transform.x - halfWidth;
	let right = item.transform.x + halfWidth;
	let top = item.transform.y - halfHeight;
	let bottom = item.transform.y + halfHeight;
	if (item.clipped) {
		left = Math.max(0, left);
		right = Math.min(size.width, right);
		top = Math.max(0, top);
		bottom = Math.min(size.height, bottom);
		if (left > right || top > bottom) return null;
	}
	return { left, right, top, bottom };
}

export function snapRectsFor(
	size: Size,
	others: readonly { transform: Transform; box: Box; clipped: boolean }[],
): SnapRect[] {
	"worklet";
	const rects: SnapRect[] = [];
	for (const item of others) {
		const rect = snapRectFor(size, item);
		if (rect) rects.push(rect);
	}
	return rects;
}

function nearestLine(
	value: number,
	lines: AxisLines,
	tolerance: number,
): number | null {
	"worklet";
	let nearest: number | null = null;
	let closest = tolerance;
	for (const group of [lines.edges, lines.centers]) {
		for (const line of group) {
			const distance = Math.abs(line - value);
			if (distance <= closest) {
				nearest = line;
				closest = distance;
			}
		}
	}
	return nearest;
}

// `position` is in layer-space units; returns null when rotated off a quarter turn.
export function snapSide(
	transform: Transform,
	axis: "x" | "y",
	position: number,
	lines: { x: AxisLines; y: AxisLines },
	tolerance: number,
): { position: number; guide: "x" | "y"; line: number } | null {
	"worklet";
	const { cos, sin } = cosSin(transform.rotation);
	const stepX = axis === "x" ? cos * transform.scaleX : -sin * transform.scaleY;
	const stepY = axis === "x" ? sin * transform.scaleX : cos * transform.scaleY;
	let guide: "x" | "y";
	let step: number;
	let start: number;
	if (stepY === 0) {
		guide = "x";
		step = stepX;
		start = transform.x;
	} else if (stepX === 0) {
		guide = "y";
		step = stepY;
		start = transform.y;
	} else {
		return null;
	}
	const at = start + position * step;
	const line = nearestLine(at, lines[guide], tolerance);
	if (line === null) return null;
	return { position: position + (line - at) / step, guide, line };
}

// `offset` is in layer-space units; skips snaps that would shrink below `minSize`.
export function snapSides(
	transform: Transform,
	box: Box,
	sides: { x: -1 | 0 | 1; y: -1 | 0 | 1 },
	offset: { x: number; y: number },
	lines: { x: AxisLines; y: AxisLines },
	tolerance: number,
	minSize: number,
): {
	offset: { x: number; y: number };
	guideX: number | null;
	guideY: number | null;
} {
	"worklet";
	const snapped = { ...offset };
	let guideX: number | null = null;
	let guideY: number | null = null;
	for (const axis of ["x", "y"] as const) {
		const side = sides[axis];
		if (side === 0) continue;
		const half = axis === "x" ? box.halfWidth : box.halfHeight;
		const position = side * half + offset[axis];
		const snap = snapSide(transform, axis, position, lines, tolerance);
		if (!snap) continue;
		if (side * snap.position + half < Math.min(minSize, half * 2)) continue;
		snapped[axis] += snap.position - position;
		if (snap.guide === "x") guideX = snap.line;
		else guideY = snap.line;
	}
	return { offset: snapped, guideX, guideY };
}

// Omits lines outside [0, length] since nothing past the canvas edge exports.
function axisLines(
	length: number,
	spans: readonly { start: number; end: number }[],
): AxisLines {
	"worklet";
	const edges = [0, length];
	const centers = [length / 2];
	for (const { start, end } of spans) {
		if (start >= 0 && start <= length) edges.push(start);
		if (end >= 0 && end <= length) edges.push(end);
		const center = (start + end) / 2;
		if (center >= 0 && center <= length) centers.push(center);
	}
	return { edges, centers };
}

export function snapLinesFor(
	size: Size,
	others: readonly { transform: Transform; box: Box; clipped: boolean }[],
): { x: AxisLines; y: AxisLines } {
	"worklet";
	const spansX: { start: number; end: number }[] = [];
	const spansY: { start: number; end: number }[] = [];
	for (const { transform, box, clipped } of others) {
		const { halfWidth, halfHeight } = boundingBox(transform, box);
		let left = transform.x - halfWidth;
		let right = transform.x + halfWidth;
		let top = transform.y - halfHeight;
		let bottom = transform.y + halfHeight;
		if (clipped) {
			left = Math.max(0, left);
			right = Math.min(size.width, right);
			top = Math.max(0, top);
			bottom = Math.min(size.height, bottom);
			if (left > right || top > bottom) continue;
		}
		spansX.push({ start: left, end: right });
		spansY.push({ start: top, end: bottom });
	}
	return {
		x: axisLines(size.width, spansX),
		y: axisLines(size.height, spansY),
	};
}
