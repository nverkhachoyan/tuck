import { cosSin, type Point } from "../../document/geometry";
import type { ConnectorAnchor, ConnectorBinding } from "./shape";

export type LineSide = Exclude<ConnectorAnchor, "center">;

/**
 * How a line sits on the canvas, which an elbow needs to keep its segments
 * level and upright there: its angle, and the side of a shape each end leaves
 * from, or null for a free end or one attached to a shape's center.
 */
export type LineFrame = {
	rotation: number;
	startSide: LineSide | null;
	endSide: LineSide | null;
};

/**
 * An elbow's corners from one end to the other. `middle` is where its handle
 * and label sit. `bendAxis` is the unit vector a positive `bend` moves the
 * middle run along, or null when nothing in the route can move.
 */
export type ElbowRoute = {
	points: Point[];
	middle: Point;
	bendAxis: Point | null;
};

// Lengths are in layer units.
const MIN_STUB = 24;
const STUB_STROKES = 6;
const LEVEL_TOLERANCE = 0.5;
const MIN_SEGMENT = 0.01;
// Keeps a pose measured live and the one saved from it on the same route.
const EPSILON = 1e-6;

export function lineSide(anchor: ConnectorAnchor | undefined): LineSide | null {
	"worklet";
	return anchor === undefined || anchor === "center" ? null : anchor;
}

export function lineFrame(line: {
	transform: { rotation: number };
	startBinding?: ConnectorBinding;
	endBinding?: ConnectorBinding;
}): LineFrame {
	"worklet";
	return {
		rotation: line.transform.rotation,
		startSide: lineSide(line.startBinding?.anchor),
		endSide: lineSide(line.endBinding?.anchor),
	};
}

/** How far an end with a side runs outward before it may turn. */
export function elbowStub(strokeWidth: number): number {
	"worklet";
	return Math.max(strokeWidth * STUB_STROKES, MIN_STUB);
}

function isLevelSide(side: LineSide): boolean {
	"worklet";
	return side === "left" || side === "right";
}

// Which way is out along the side's own axis.
function outward(side: LineSide): 1 | -1 {
	"worklet";
	return side === "right" || side === "bottom" ? 1 : -1;
}

function sameDirection(a: Point, b: Point, c: Point): boolean {
	"worklet";
	const ux = b.x - a.x;
	const uy = b.y - a.y;
	const vx = c.x - b.x;
	const vy = c.y - b.y;
	// Segments are parallel or square to each other, so this only tells those apart.
	return ux * vx + uy * vy > 0.5 * Math.hypot(ux, uy) * Math.hypot(vx, vy);
}

function withoutEmptySegments(points: readonly Point[]): Point[] {
	"worklet";
	const last = points[points.length - 1];
	const kept: Point[] = [points[0]];
	for (let i = 1; i < points.length; i++) {
		const point = points[i];
		const from = kept[kept.length - 1];
		if (Math.hypot(point.x - from.x, point.y - from.y) >= MIN_SEGMENT) {
			kept.push(point);
		}
	}
	if (kept[kept.length - 1] !== last) {
		if (kept.length > 1) kept.pop();
		kept.push(last);
	}
	const joined: Point[] = [];
	for (const point of kept) {
		while (
			joined.length > 1 &&
			sameDirection(joined[joined.length - 2], joined[joined.length - 1], point)
		) {
			joined.pop();
		}
		joined.push(point);
	}
	return joined;
}

function middleOfLongest(points: readonly Point[]): Point {
	"worklet";
	let longest = 0;
	let middle = points[0];
	for (let i = 1; i < points.length; i++) {
		const a = points[i - 1];
		const b = points[i];
		const length = Math.hypot(b.x - a.x, b.y - a.y);
		if (length > longest + EPSILON) {
			longest = length;
			middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
		}
	}
	return middle;
}

function throughRun(
	points: Point[],
	runStart: Point,
	runEnd: Point,
	bendAxis: Point,
): ElbowRoute {
	"worklet";
	return {
		points: withoutEmptySegments(points),
		middle: {
			x: (runStart.x + runEnd.x) / 2,
			y: (runStart.y + runEnd.y) / 2,
		},
		bendAxis,
	};
}

function withoutRun(points: Point[]): ElbowRoute {
	"worklet";
	const route = withoutEmptySegments(points);
	return { points: route, middle: middleOfLongest(route), bendAxis: null };
}

function freeRoute(
	start: Point,
	end: Point,
	bend: number,
	cos: number,
	sin: number,
): ElbowRoute {
	"worklet";
	if (Math.abs(cos) >= Math.abs(sin) - EPSILON) {
		const axis = { x: 0, y: cos < 0 ? -1 : 1 };
		const y = axis.y * bend;
		const a = { x: start.x, y };
		const b = { x: end.x, y };
		return throughRun([start, a, b, end], a, b, axis);
	}
	const axis = { x: sin < 0 ? 1 : -1, y: 0 };
	const x = axis.x * bend;
	const a = { x, y: start.y };
	const b = { x, y: end.y };
	return throughRun([start, a, b, end], a, b, axis);
}

// Keeps the run between two stubs off both ends' levels, at ±`level`. A bend right on
// a level counts as past it. With no room between the levels it goes outside both.
function heldRun(bend: number, level: number, gap: number): number {
	"worklet";
	const side = bend < 0 ? -1 : 1;
	const reach = Math.abs(bend);
	return level < gap - EPSILON || reach >= level - EPSILON
		? side * Math.max(reach, level + gap)
		: side * Math.min(reach, level - gap);
}

// Moves a run at `at` further `out` until it's `gap` away from one at `beside`.
function heldApart(
	at: number,
	beside: number,
	out: number,
	gap: number,
): number {
	"worklet";
	return Math.abs(at - beside) < gap - EPSILON ? beside + out * gap : at;
}

// Both legs are level. `startOut` and `endOut` are 0 for an end with no side.
function parallelRoute(
	start: Point,
	end: Point,
	startOut: number,
	endOut: number,
	stub: number,
	bend: number,
): ElbowRoute {
	"worklet";
	if (Math.abs(end.y - start.y) <= LEVEL_TOLERANCE + EPSILON) {
		return withoutRun([start, end]);
	}
	const opposed = startOut * endOut < 0;
	const gap = (end.x - start.x) * startOut;
	if (opposed && gap < stub - EPSILON) {
		const a = { x: start.x + startOut * stub, y: start.y };
		const d = { x: end.x + endOut * stub, y: end.y };
		const y = heldRun(bend, Math.abs(end.y), stub / 2);
		const b = { x: a.x, y };
		const c = { x: d.x, y };
		return throughRun([start, a, b, c, d, end], b, c, { x: 0, y: 1 });
	}
	let x = bend;
	if (opposed && gap < stub * 2) {
		x = 0;
	} else {
		const least = Math.max(
			startOut > 0 ? start.x + stub : Number.NEGATIVE_INFINITY,
			endOut > 0 ? end.x + stub : Number.NEGATIVE_INFINITY,
		);
		const most = Math.min(
			startOut < 0 ? start.x - stub : Number.POSITIVE_INFINITY,
			endOut < 0 ? end.x - stub : Number.POSITIVE_INFINITY,
		);
		x = Math.min(most, Math.max(least, x));
	}
	const a = { x, y: start.y };
	const b = { x, y: end.y };
	return throughRun([start, a, b, end], a, b, { x: 1, y: 0 });
}

// The start's leg is level and the end's is upright.
function crossedRoute(
	start: Point,
	end: Point,
	startOut: number,
	endOut: number,
	stub: number,
): ElbowRoute {
	"worklet";
	if (
		(end.x - start.x) * startOut >= stub - EPSILON &&
		(start.y - end.y) * endOut >= stub - EPSILON
	) {
		return withoutRun([start, { x: end.x, y: start.y }, end]);
	}
	const gap = stub / 2;
	const x = heldApart(start.x + startOut * stub, end.x, startOut, gap);
	const y = heldApart(end.y + endOut * stub, start.y, endOut, gap);
	return withoutRun([start, { x, y: start.y }, { x, y }, { x: end.x, y }, end]);
}

function swapped({ x, y }: Point): Point {
	"worklet";
	return { x: y, y: x };
}

function swappedRoute(route: ElbowRoute): ElbowRoute {
	"worklet";
	return {
		points: route.points.map(swapped),
		middle: swapped(route.middle),
		bendAxis: route.bendAxis && swapped(route.bendAxis),
	};
}

/**
 * The one place an elbow is routed, in canvas axes (x right, y down) and layer
 * units from the point halfway between its ends. Everything drawn, hit, or
 * dragged is derived from its points.
 */
export function elbowRoute(
	halfLength: number,
	strokeWidth: number,
	unroundedBend: number,
	{ rotation, startSide, endSide }: LineFrame,
): ElbowRoute {
	"worklet";
	// As it's saved, so a drag shows the run on the side of an end it will land on.
	const bend = Math.round(unroundedBend * 100) / 100;
	const { cos, sin } = cosSin(rotation);
	const end = { x: halfLength * cos, y: halfLength * sin };
	const start = { x: -end.x, y: -end.y };
	const side = startSide ?? endSide;
	if (side === null) return freeRoute(start, end, bend, cos, sin);
	const stub = elbowStub(strokeWidth);
	const startLevel = isLevelSide(startSide ?? side);
	const endLevel = isLevelSide(endSide ?? side);
	const startOut = startSide === null ? 0 : outward(startSide);
	const endOut = endSide === null ? 0 : outward(endSide);
	const from = startLevel ? start : swapped(start);
	const to = startLevel ? end : swapped(end);
	const route =
		startLevel === endLevel
			? parallelRoute(from, to, startOut, endOut, stub, bend)
			: crossedRoute(from, to, startOut, endOut, stub);
	return startLevel ? route : swappedRoute(route);
}

/** `elbowRoute` in the line's own space, where its ends are at (∓halfLength, 0). */
export function elbowRouteInLayer(
	halfLength: number,
	strokeWidth: number,
	bend: number,
	frame: LineFrame,
): ElbowRoute {
	"worklet";
	const route = elbowRoute(halfLength, strokeWidth, bend, frame);
	const { cos, sin } = cosSin(frame.rotation);
	// Adding 0 turns -0 into 0.
	const turned = ({ x, y }: Point): Point => ({
		x: x * cos + y * sin + 0,
		y: y * cos - x * sin + 0,
	});
	const points = route.points.map(turned);
	points[0] = { x: -halfLength, y: 0 };
	points[points.length - 1] = { x: halfLength, y: 0 };
	return {
		points,
		middle: turned(route.middle),
		bendAxis: route.bendAxis && turned(route.bendAxis),
	};
}
