import {
	type Box,
	boundingBox,
	cosSin,
	type Size,
	type Transform,
} from "../../document/geometry.ts";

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
