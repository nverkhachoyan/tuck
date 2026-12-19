import {
	type Box,
	type Point,
	type Transform,
	toDocumentSpace,
	toLayerSpace,
} from "../document/geometry";
import { isFields, isPositive } from "../document/values";

export type MaskStroke = {
	type: "pen" | "eraser";
	width: number;
	points: number[];
};

export function isMaskStroke(value: unknown): boolean {
	return (
		isFields(value) &&
		(value.type === "pen" || value.type === "eraser") &&
		isPositive(value.width) &&
		Array.isArray(value.points) &&
		value.points.length >= 2 &&
		value.points.length % 2 === 0 &&
		value.points.every(Number.isFinite)
	);
}

type StrokesLayer = { transform: Transform; strokes: MaskStroke[] };

// Round to 0.01 px to keep saved projects compact.
const round = (value: number) => Math.round(value * 100) / 100;

export type Extent = { minX: number; minY: number; maxX: number; maxY: number };

export function lineBox(points: number[], pad: number): Extent {
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	for (let i = 0; i < points.length; i += 2) {
		minX = Math.min(minX, points[i]);
		maxX = Math.max(maxX, points[i]);
		minY = Math.min(minY, points[i + 1]);
		maxY = Math.max(maxY, points[i + 1]);
	}
	return {
		minX: minX - pad,
		minY: minY - pad,
		maxX: maxX + pad,
		maxY: maxY + pad,
	};
}

export function pointInBox(box: Extent, point: Point, pad = 0): boolean {
	return (
		point.x >= box.minX - pad &&
		point.x <= box.maxX + pad &&
		point.y >= box.minY - pad &&
		point.y <= box.maxY + pad
	);
}

export function boxesOverlap(a: Extent, b: Extent): boolean {
	return (
		a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY
	);
}

function penExtent(strokes: MaskStroke[]): Extent | null {
	let extent: Extent | null = null;
	for (const stroke of strokes) {
		if (stroke.type !== "pen") continue;
		const box = lineBox(stroke.points, stroke.width / 2);
		extent = extent
			? {
					minX: Math.min(extent.minX, box.minX),
					minY: Math.min(extent.minY, box.minY),
					maxX: Math.max(extent.maxX, box.maxX),
					maxY: Math.max(extent.maxY, box.maxY),
				}
			: box;
	}
	return extent;
}

// Strokes never change in place, so bounds are cached by array identity.
const boxes = new WeakMap<MaskStroke[], Box>();

export function drawingBox(layer: { strokes: MaskStroke[] }): Box {
	let box = boxes.get(layer.strokes);
	if (!box) {
		const extent = penExtent(layer.strokes);
		box = extent
			? {
					halfWidth: Math.max(-extent.minX, extent.maxX),
					halfHeight: Math.max(-extent.minY, extent.maxY),
				}
			: { halfWidth: 0, halfHeight: 0 };
		boxes.set(layer.strokes, box);
	}
	return box;
}

const strokeExtents = new WeakMap<MaskStroke[], (Extent | null)[]>();

// Built on the JS thread because worklets can't read a WeakMap cache.
export function strokeBoxes(strokes: MaskStroke[]): (Extent | null)[] {
	let extents = strokeExtents.get(strokes);
	if (!extents) {
		extents = strokes.map((stroke) => penExtent([stroke]));
		strokeExtents.set(strokes, extents);
	}
	return extents;
}

type StrokeShift = { from: number[]; dx: number; dy: number };

const strokeShifts = new WeakMap<number[], StrokeShift>();

function recordShift(points: number[], from: number[], dx: number, dy: number) {
	// Collapse unconsumed shifts onto the original array so unrendered edits
	// neither break cache lookups nor form retention chains.
	const prior = strokeShifts.get(from);
	strokeShifts.set(
		points,
		prior
			? {
					from: prior.from,
					dx: round(prior.dx + dx) + 0,
					dy: round(prior.dy + dy) + 0,
				}
			: { from, dx, dy },
	);
}

// Keyed by `points` (immutable once created) so restyles and cut inversions
// that wrap the same array hit directly, and recentered strokes translate
// cached paths and outlines instead of rebuilding them.
export function createStrokeCaches<P, O>(
	buildPath: (points: number[]) => P,
	offsetPath: (path: P, dx: number, dy: number) => P,
	buildOutline: (
		path: P,
		stroke: MaskStroke,
		widths: number[] | null,
	) => O | null,
	offsetOutline: (outline: O, dx: number, dy: number) => O,
): {
	pathFor: (stroke: MaskStroke) => P;
	// `widths` is null for an outline that's as wide all along.
	outlineFor: (stroke: MaskStroke, widths?: number[] | null) => O | null;
} {
	type Outline = { width: number; widths: number[] | null; outline: O | null };
	type Entry = { path: P; outlines: Outline[] };
	const entries = new WeakMap<number[], Entry>();

	const entryFor = (stroke: MaskStroke): Entry => {
		const { points } = stroke;
		let entry = entries.get(points);
		if (!entry) {
			const shift = strokeShifts.get(points);
			if (shift) strokeShifts.delete(points);
			const previous = shift ? entries.get(shift.from) : undefined;
			if (shift && previous) {
				const moved = shift.dx !== 0 || shift.dy !== 0;
				const path = moved
					? offsetPath(previous.path, shift.dx, shift.dy)
					: previous.path;
				const outlines = previous.outlines
					.filter((each) => each.width === stroke.width)
					.map((each) =>
						each.outline && moved
							? {
									...each,
									outline: offsetOutline(each.outline, shift.dx, shift.dy),
								}
							: each,
					);
				entry = { path, outlines };
			} else {
				entry = { path: buildPath(points), outlines: [] };
			}
			entries.set(points, entry);
		}
		return entry;
	};

	return {
		pathFor: (stroke) => entryFor(stroke).path,
		outlineFor: (stroke, widths = null) => {
			const { path, outlines } = entryFor(stroke);
			const { width } = stroke;
			const cached = outlines.find(
				(each) => each.width === width && each.widths === widths,
			);
			if (cached) return cached.outline;
			const outline = buildOutline(path, stroke, widths);
			outlines.push({ width, widths, outline });
			return outline;
		},
	};
}

export function createStrokePathCache<P>(
	build: (points: number[]) => P,
	offset: (path: P, dx: number, dy: number) => P,
): (stroke: MaskStroke) => P {
	return createStrokeCaches<P, never>(
		build,
		offset,
		() => null,
		(outline) => outline,
	).pathFor;
}

export function recenterDrawing<T extends StrokesLayer>(layer: T): T {
	const extent = penExtent(layer.strokes);
	if (!extent) return layer;
	const centerX = round((extent.minX + extent.maxX) / 2);
	const centerY = round((extent.minY + extent.maxY) / 2);
	if (centerX === 0 && centerY === 0) return layer;
	const { x, y } = toDocumentSpace(layer.transform, { x: centerX, y: centerY });
	const dx = 0 - centerX;
	const dy = 0 - centerY;
	return {
		...layer,
		transform: { ...layer.transform, x, y },
		strokes: layer.strokes.map((stroke) => {
			const points = stroke.points.map((value, index) =>
				round(value - (index % 2 === 0 ? centerX : centerY)),
			);
			recordShift(points, stroke.points, dx, dy);
			return { ...stroke, points };
		}),
	};
}

export type FlipAxis = "horizontal" | "vertical";

export function mirrorStrokes<T extends MaskStroke>(
	strokes: T[],
	axis: FlipAxis = "horizontal",
): T[] {
	const parity = axis === "horizontal" ? 0 : 1;
	return strokes.map((stroke) => ({
		...stroke,
		// Subtracted, since negating 0 gives -0.
		points: stroke.points.map((value, index) =>
			index % 2 === parity ? 0 - value : value,
		),
	}));
}

export function addStroke<T extends StrokesLayer>(
	layer: T,
	stroke: T["strokes"][number],
): T {
	const { transform } = layer;
	const points: number[] = [];
	for (let i = 0; i < stroke.points.length; i += 2) {
		const local = toLayerSpace(transform, {
			x: stroke.points[i],
			y: stroke.points[i + 1],
		});
		points.push(round(local.x), round(local.y));
	}
	return recenterDrawing({
		...layer,
		strokes: [
			...layer.strokes,
			{ ...stroke, width: stroke.width / transform.scaleX, points },
		],
	});
}

// Worklets below aren't hoisted, so each helper is declared above its callers.
export function segmentDistanceSquared(
	from: Point,
	to: Point,
	point: Point,
): number {
	"worklet";
	const dx = to.x - from.x;
	const dy = to.y - from.y;
	const lengthSquared = dx * dx + dy * dy;
	const along =
		lengthSquared === 0
			? 0
			: Math.max(
					0,
					Math.min(
						1,
						((point.x - from.x) * dx + (point.y - from.y) * dy) / lengthSquared,
					),
				);
	const x = from.x + along * dx - point.x;
	const y = from.y + along * dy - point.y;
	return x * x + y * y;
}

export function nearLine(
	points: number[],
	point: Point,
	reach: number,
): boolean {
	"worklet";
	const reachSquared = reach * reach;
	// A dot is a line from its point to itself.
	const last = Math.max(0, points.length - 4);
	for (let i = 0; i <= last; i += 2) {
		const end = Math.min(i + 2, points.length - 2);
		const distance = segmentDistanceSquared(
			{ x: points[i], y: points[i + 1] },
			{ x: points[end], y: points[end + 1] },
			point,
		);
		if (distance <= reachSquared) return true;
	}
	return false;
}

const AXIS_SNAP = (5 * Math.PI) / 180;

export function straightStroke(points: number[]): number[] {
	"worklet";
	if (points.length < 4) return points;
	const x0 = points[0];
	const y0 = points[1];
	const x1 = points[points.length - 2];
	const y1 = points[points.length - 1];
	const tilt = Math.abs(Math.atan2(y1 - y0, x1 - x0));
	if (Math.min(tilt, Math.PI - tilt) <= AXIS_SNAP) return [x0, y0, x1, y0];
	if (Math.abs(tilt - Math.PI / 2) <= AXIS_SNAP) return [x0, y0, x0, y1];
	return [x0, y0, x1, y1];
}

// Steps are no longer than `reach`, so a quick stroke, whose points land far
// apart, can't skip over a thin line.
export function segmentsNear(
	points: number[],
	transform: Transform,
	reach: number,
	test: (point: Point) => boolean,
): boolean {
	"worklet";
	let from = toLayerSpace(transform, { x: points[0], y: points[1] });
	if (test(from)) return true;
	for (let i = 2; i < points.length; i += 2) {
		const to = toLayerSpace(transform, { x: points[i], y: points[i + 1] });
		const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / reach);
		for (let step = 1; step <= steps; step++) {
			const along = step / steps;
			const point = {
				x: from.x + (to.x - from.x) * along,
				y: from.y + (to.y - from.y) * along,
			};
			if (test(point)) return true;
		}
		from = to;
	}
	return false;
}

export function erasedAt(
	strokes: MaskStroke[],
	from: number,
	point: Point,
): boolean {
	"worklet";
	for (let i = from; i < strokes.length; i++) {
		const stroke = strokes[i];
		if (
			stroke.type === "eraser" &&
			nearLine(stroke.points, point, stroke.width / 2)
		) {
			return true;
		}
	}
	return false;
}

function hitsPen(
	strokes: MaskStroke[],
	index: number,
	point: Point,
	padding: number,
): boolean {
	"worklet";
	const { points, width } = strokes[index];
	const reach = width / 2 + padding;
	if (!nearLine(points, point, reach)) return false;
	let erased = false;
	for (let i = index + 1; i < strokes.length && !erased; i++) {
		erased = strokes[i].type === "eraser";
	}
	if (!erased) return true;
	const gap = Math.max(width / 4, reach / 8);
	const last = Math.max(0, points.length - 4);
	for (let i = 0; i <= last; i += 2) {
		const end = Math.min(i + 2, points.length - 2);
		const fromX = points[i];
		const fromY = points[i + 1];
		const dx = points[end] - fromX;
		const dy = points[end + 1] - fromY;
		const length = Math.hypot(dx, dy);
		if (length === 0) {
			const near = Math.hypot(point.x - fromX, point.y - fromY) <= reach;
			if (near && !erasedAt(strokes, index + 1, { x: fromX, y: fromY })) {
				return true;
			}
			continue;
		}
		const ux = dx / length;
		const uy = dy / length;
		const along = (point.x - fromX) * ux + (point.y - fromY) * uy;
		const across = (point.x - fromX) * uy - (point.y - fromY) * ux;
		const chordSquared = reach * reach - across * across;
		if (chordSquared < 0) continue;
		const chord = Math.sqrt(chordSquared);
		const start = Math.max(0, along - chord);
		const stop = Math.min(length, along + chord);
		if (start > stop) continue;
		const steps = Math.max(1, Math.ceil((stop - start) / gap));
		for (let step = 0; step <= steps; step++) {
			const at = start + ((stop - start) * step) / steps;
			const sample = { x: fromX + ux * at, y: fromY + uy * at };
			if (!erasedAt(strokes, index + 1, sample)) return true;
		}
	}
	return false;
}

export function hitTestDrawing(
	layer: { strokes: MaskStroke[] },
	point: Point,
	padding: number,
): boolean {
	"worklet";
	const { strokes } = layer;
	for (let i = 0; i < strokes.length; i++) {
		if (strokes[i].type === "pen" && hitsPen(strokes, i, point, padding)) {
			return true;
		}
	}
	return false;
}

// The canvas and the edit both call this, so they agree on what a swipe takes.
// `boxes` (`strokeBoxes`) only saves work.
export function strokesHitBy(
	strokes: MaskStroke[],
	transform: Transform,
	points: number[],
	reach: number,
	boxes?: (Extent | null)[],
): number[] {
	"worklet";
	const hit: number[] = [];
	if (points.length < 2) return hit;
	const padding = reach / transform.scaleX;
	segmentsNear(points, transform, padding, (point) => {
		for (let i = 0; i < strokes.length; i++) {
			const box = boxes?.[i];
			if (
				box &&
				(point.x < box.minX - padding ||
					point.x > box.maxX + padding ||
					point.y < box.minY - padding ||
					point.y > box.maxY + padding)
			) {
				continue;
			}
			if (
				strokes[i].type === "pen" &&
				!hit.includes(i) &&
				hitsPen(strokes, i, point, padding)
			) {
				hit.push(i);
			}
		}
		return false;
	});
	return hit;
}
