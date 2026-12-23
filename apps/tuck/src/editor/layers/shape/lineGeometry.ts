import type { Box, Point } from "../../document/geometry";
import { elbowRouteInLayer, type LineFrame } from "./elbowRoute";
import {
	isLegacyStraightLine,
	type LineParams,
	type LineRouting,
	type LineShapeKind,
	type LineTip,
	lineBend,
	lineEndTip,
	lineRouting,
	lineStartTip,
	type ShapeStrokeStyle,
} from "./shape";
import type { PathOp } from "./shapeGeometry";

// An arrow's head, in its line's thickness: how far back from the tip it
// runs, and how far it spreads to each side at its base.
const ARROW_HEAD_LENGTH = 4.5;
const ARROW_HEAD_SPREAD = 2.5;
const CHEVRON_LENGTH = 3.2;
const CHEVRON_SPREAD = 2.4;
const DOT_RADIUS = 1.6;
const BAR_HALF_WIDTH = 2.4;
// Circle cubic Bezier tangent factor: 4/3 * tan(pi/8).
const CIRCLE_KAPPA = 0.55228475;

/**
 * An arrow's head on a line `length` long: how far back from the tip it
 * runs, and its half width at its base. A short arrow's head shrinks to
 * half its length.
 */
export function arrowHead(
	strokeWidth: number,
	length: number,
): { length: number; halfWidth: number } {
	"worklet";
	const full = strokeWidth * ARROW_HEAD_LENGTH;
	const head = Math.min(full, length / 2);
	return {
		length: head,
		halfWidth: strokeWidth * ARROW_HEAD_SPREAD * (head / full),
	};
}

/**
 * How far a line reaches to either side of its middle, however long it is:
 * half its thickness, or an arrow's head at its widest.
 */
export function lineReach(shape: LineShapeKind, strokeWidth: number): number {
	"worklet";
	return shape === "arrow" ? strokeWidth * ARROW_HEAD_SPREAD : strokeWidth / 2;
}

export type LineTipMetrics = {
	length: number;
	halfWidth: number;
	solidInset: number;
	dashedInset: number;
};

export type LineEndGeometry = {
	routing: LineRouting;
	bend: number;
	// An elbow's corners, ends included; null for any other line.
	route: Point[] | null;
	startTip: LineTip;
	endTip: LineTip;
	startTangent: Point;
	endTangent: Point;
	startMetrics: LineTipMetrics;
	endMetrics: LineTipMetrics;
};

function normalizeVec(
	x: number,
	y: number,
	fallbackX: number,
	fallbackY: number,
): Point {
	"worklet";
	const len = Math.hypot(x, y);
	if (len < 1e-6) return { x: fallbackX, y: fallbackY };
	return { x: x / len, y: y / len };
}

function lineTipMetrics(
	tip: LineTip,
	strokeWidth: number,
	availLength: number,
): LineTipMetrics {
	"worklet";
	const avail = Math.max(0, availLength);
	if (tip === "arrow") {
		const full = strokeWidth * ARROW_HEAD_LENGTH;
		const len = Math.min(full, avail);
		const hw = full > 0 ? strokeWidth * ARROW_HEAD_SPREAD * (len / full) : 0;
		return {
			length: len,
			halfWidth: hw,
			solidInset: len * 0.5,
			dashedInset: len,
		};
	}
	if (tip === "chevron") {
		const full = strokeWidth * CHEVRON_LENGTH;
		const len = Math.min(full, avail);
		const hw = full > 0 ? strokeWidth * CHEVRON_SPREAD * (len / full) : 0;
		return {
			length: len,
			halfWidth: hw,
			solidInset: strokeWidth / 2,
			dashedInset: strokeWidth / 2,
		};
	}
	if (tip === "dot") {
		const r = Math.min(strokeWidth * DOT_RADIUS, avail / 2);
		return {
			length: r * 2,
			halfWidth: r,
			solidInset: r,
			dashedInset: r * 2,
		};
	}
	if (tip === "bar") {
		const hw = strokeWidth * BAR_HALF_WIDTH;
		return {
			length: strokeWidth,
			halfWidth: hw,
			solidInset: strokeWidth / 2,
			dashedInset: strokeWidth / 2,
		};
	}
	return {
		length: 0,
		halfWidth: strokeWidth / 2,
		solidInset: strokeWidth / 2,
		dashedInset: strokeWidth / 2,
	};
}

export function lineEndGeometry(
	shape: LineShapeKind,
	halfLength: number,
	strokeWidth: number,
	params: LineParams | null | undefined,
	frame: LineFrame,
): LineEndGeometry {
	"worklet";
	const startTip = lineStartTip(params);
	const endTip = lineEndTip(shape, params);
	const rawRouting = lineRouting(params);
	const rawBend = lineBend(params);
	const routing: LineRouting =
		rawRouting === "curved" && Math.abs(rawBend) < 0.01
			? "straight"
			: rawRouting;
	const bend = routing === "straight" ? 0 : rawBend;
	const bothTips = startTip !== "none" && endTip !== "none";
	const length = halfLength * 2;
	const route =
		routing === "elbow"
			? elbowRouteInLayer(halfLength, strokeWidth, bend, frame).points
			: null;

	let startTangent: Point;
	let endTangent: Point;
	let startAvail: number;
	let endAvail: number;
	if (routing === "curved") {
		startTangent = normalizeVec(-halfLength, -2 * bend, -1, 0);
		endTangent = normalizeVec(halfLength, -2 * bend, 1, 0);
		const approxArc = Math.hypot(halfLength, bend * 2) * 2;
		startAvail = bothTips ? approxArc * 0.42 : approxArc / 2;
		endAvail = startAvail;
	} else if (route !== null && route.length > 2) {
		const [first, second] = route;
		const last = route[route.length - 1];
		const beforeLast = route[route.length - 2];
		startAvail = Math.hypot(first.x - second.x, first.y - second.y);
		endAvail = Math.hypot(last.x - beforeLast.x, last.y - beforeLast.y);
		startTangent = {
			x: (first.x - second.x) / startAvail,
			y: (first.y - second.y) / startAvail,
		};
		endTangent = {
			x: (last.x - beforeLast.x) / endAvail,
			y: (last.y - beforeLast.y) / endAvail,
		};
	} else {
		startTangent = { x: -1, y: 0 };
		endTangent = { x: 1, y: 0 };
		startAvail = bothTips ? length * 0.42 : length / 2;
		endAvail = startAvail;
	}

	return {
		routing,
		bend,
		route,
		startTip,
		endTip,
		startTangent,
		endTangent,
		startMetrics: lineTipMetrics(startTip, strokeWidth, startAvail),
		endMetrics: lineTipMetrics(endTip, strokeWidth, endAvail),
	};
}

function quadParamForDistance(
	halfLength: number,
	bend: number,
	dist: number,
): number {
	"worklet";
	if (dist <= 0) return 0;
	const speed0 = 2 * Math.hypot(halfLength, 2 * bend);
	if (speed0 < 1e-4) return 0;
	let t = Math.min(0.45, dist / speed0);
	for (let iter = 0; iter < 3; iter++) {
		const dx = 2 * t * halfLength;
		const dy = 4 * t * (1 - t) * bend;
		const d = Math.hypot(dx, dy);
		if (d < 1e-4) break;
		t = Math.min(0.45, Math.max(0, t * (dist / d)));
	}
	return t;
}

// Exact circular-arc cubic fillet for a square elbow corner at V
// between P and N (keeps lineGeometry.ts free of runtime imports from shapeGeometry.ts).
function rightAngleFillet(
	px: number,
	py: number,
	vx: number,
	vy: number,
	nx: number,
	ny: number,
	radius: number,
): {
	inX: number;
	inY: number;
	outX: number;
	outY: number;
	cp1x: number;
	cp1y: number;
	cp2x: number;
	cp2y: number;
	rounded: boolean;
} {
	"worklet";
	const ux = px - vx;
	const uy = py - vy;
	const l1 = Math.hypot(ux, uy);
	const dx = nx - vx;
	const dy = ny - vy;
	const l2 = Math.hypot(dx, dy);
	if (radius <= 0.25 || l1 < 1e-4 || l2 < 1e-4) {
		return {
			inX: vx,
			inY: vy,
			outX: vx,
			outY: vy,
			cp1x: vx,
			cp1y: vy,
			cp2x: vx,
			cp2y: vy,
			rounded: false,
		};
	}
	const dist = Math.min(radius, Math.min(l1, l2) * 0.5);
	if (dist < 0.05) {
		return {
			inX: vx,
			inY: vy,
			outX: vx,
			outY: vy,
			cp1x: vx,
			cp1y: vy,
			cp2x: vx,
			cp2y: vy,
			rounded: false,
		};
	}
	const u1x = ux / l1;
	const u1y = uy / l1;
	const u2x = dx / l2;
	const u2y = dy / l2;
	const inX = vx + u1x * dist;
	const inY = vy + u1y * dist;
	const outX = vx + u2x * dist;
	const outY = vy + u2y * dist;
	const handle = CIRCLE_KAPPA * dist;
	return {
		inX,
		inY,
		outX,
		outY,
		cp1x: inX - u1x * handle,
		cp1y: inY - u1y * handle,
		cp2x: outX - u2x * handle,
		cp2y: outY - u2y * handle,
		rounded: true,
	};
}

function pushTipOps(
	filled: PathOp[],
	stroked: PathOp[],
	tip: LineTip,
	tipX: number,
	tipY: number,
	u: Point,
	strokeWidth: number,
	metrics: LineTipMetrics,
): void {
	"worklet";
	if (tip === "none") return;
	const nx = -u.y;
	const ny = u.x;
	const px = (lx: number, ly: number) => tipX + lx * u.x + ly * nx;
	const py = (lx: number, ly: number) => tipY + lx * u.y + ly * ny;

	if (tip === "arrow") {
		if (metrics.length <= 0.01 || metrics.halfWidth <= 0.01) return;
		filled.push(
			{ op: "move", x: tipX, y: tipY },
			{
				op: "line",
				x: px(-metrics.length, metrics.halfWidth),
				y: py(-metrics.length, metrics.halfWidth),
			},
			{
				op: "line",
				x: px(-metrics.length, -metrics.halfWidth),
				y: py(-metrics.length, -metrics.halfWidth),
			},
			{ op: "close" },
		);
		return;
	}

	if (tip === "dot") {
		const r = metrics.halfWidth;
		if (r <= 0.01) return;
		const cx = px(-r, 0);
		const cy = py(-r, 0);
		const h = r * CIRCLE_KAPPA;
		filled.push(
			{ op: "move", x: cx + r, y: cy },
			{
				op: "cubic",
				cp1x: cx + r,
				cp1y: cy + h,
				cp2x: cx + h,
				cp2y: cy + r,
				x: cx,
				y: cy + r,
			},
			{
				op: "cubic",
				cp1x: cx - h,
				cp1y: cy + r,
				cp2x: cx - r,
				cp2y: cy + h,
				x: cx - r,
				y: cy,
			},
			{
				op: "cubic",
				cp1x: cx - r,
				cp1y: cy - h,
				cp2x: cx - h,
				cp2y: cy - r,
				x: cx,
				y: cy - r,
			},
			{
				op: "cubic",
				cp1x: cx + h,
				cp1y: cy - r,
				cp2x: cx + r,
				cp2y: cy - h,
				x: cx + r,
				y: cy,
			},
			{ op: "close" },
		);
		return;
	}

	if (tip === "chevron") {
		if (metrics.length <= 0.01 || metrics.halfWidth <= 0.01) return;
		const inset = strokeWidth / 2;
		const ax = px(-inset, 0);
		const ay = py(-inset, 0);
		const bx = -inset - metrics.length;
		stroked.push(
			{
				op: "move",
				x: px(bx, -metrics.halfWidth),
				y: py(bx, -metrics.halfWidth),
			},
			{ op: "line", x: ax, y: ay },
			{
				op: "line",
				x: px(bx, metrics.halfWidth),
				y: py(bx, metrics.halfWidth),
			},
		);
		return;
	}

	// "bar"
	if (metrics.halfWidth <= 0.01) return;
	const inset = strokeWidth / 2;
	stroked.push(
		{
			op: "move",
			x: px(-inset, -metrics.halfWidth),
			y: py(-inset, -metrics.halfWidth),
		},
		{
			op: "line",
			x: px(-inset, metrics.halfWidth),
			y: py(-inset, metrics.halfWidth),
		},
	);
}

/**
 * Builds `filled` (arrow triangles, dots) and `stroked` (chevrons, bars) path
 * ops for both tips of a line/arrow, aligned to the exact curve/elbow tangents.
 */
export function lineTipPaths(
	shape: LineShapeKind,
	halfLength: number,
	strokeWidth: number,
	params: LineParams | null | undefined,
	frame: LineFrame,
): { filled: PathOp[]; stroked: PathOp[] } {
	"worklet";
	const geo = lineEndGeometry(shape, halfLength, strokeWidth, params, frame);
	const filled: PathOp[] = [];
	const stroked: PathOp[] = [];
	pushTipOps(
		filled,
		stroked,
		geo.startTip,
		-halfLength,
		0,
		geo.startTangent,
		strokeWidth,
		geo.startMetrics,
	);
	pushTipOps(
		filled,
		stroked,
		geo.endTip,
		halfLength,
		0,
		geo.endTangent,
		strokeWidth,
		geo.endMetrics,
	);
	return { filled, stroked };
}

function elbowShaftOps(
	route: readonly Point[],
	startInset: number,
	endInset: number,
	strokeWidth: number,
): PathOp[] {
	"worklet";
	const last = route.length - 1;
	const lengths: number[] = [];
	for (let i = 0; i < last; i++) {
		lengths.push(
			Math.hypot(route[i + 1].x - route[i].x, route[i + 1].y - route[i].y),
		);
	}
	const startLength = lengths[0];
	const endLength = lengths[last - 1];
	const startIn = Math.min(startInset, startLength);
	const endIn = Math.min(endInset, endLength);
	let radius = Math.min(
		Math.min(startLength - startIn, endLength - endIn) * 0.6,
		Math.max(strokeWidth * 1.5, 14),
	);
	for (let i = 1; i < last - 1; i++) {
		radius = Math.min(radius, lengths[i] * 0.25);
	}
	const along = (from: Point, to: Point, distance: number, length: number) => ({
		x: from.x + ((to.x - from.x) / length) * distance,
		y: from.y + ((to.y - from.y) / length) * distance,
	});
	const start = along(route[0], route[1], startIn, startLength);
	const end = along(route[last], route[last - 1], endIn, endLength);
	const ops: PathOp[] = [{ op: "move", x: start.x, y: start.y }];
	let x = start.x;
	let y = start.y;
	for (let i = 1; i <= last; i++) {
		const corner = route[i];
		const to = i < last - 1 ? route[i + 1] : end;
		const from = i > 1 ? route[i - 1] : start;
		const fillet =
			i < last
				? rightAngleFillet(
						from.x,
						from.y,
						corner.x,
						corner.y,
						to.x,
						to.y,
						radius,
					)
				: null;
		const { inX, inY } = fillet ?? { inX: end.x, inY: end.y };
		if (Math.hypot(inX - x, inY - y) > 0.01) {
			ops.push({ op: "line", x: inX, y: inY });
		}
		if (fillet === null) break;
		if (fillet.rounded) {
			ops.push({
				op: "cubic",
				cp1x: fillet.cp1x,
				cp1y: fillet.cp1y,
				cp2x: fillet.cp2x,
				cp2y: fillet.cp2y,
				x: fillet.outX,
				y: fillet.outY,
			});
		}
		x = fillet.outX;
		y = fillet.outY;
	}
	return ops;
}

/**
 * Builds midline `PathOp[]` for a straight, quadratic curved, or rounded-corner
 * elbow shaft in layer-local space, trimmed cleanly for its tips.
 */
export function lineShaftOps(
	shape: LineShapeKind,
	halfLength: number,
	strokeWidth: number,
	strokeStyle: ShapeStrokeStyle,
	params: LineParams | null | undefined,
	frame: LineFrame,
): PathOp[] {
	"worklet";
	const geo = lineEndGeometry(shape, halfLength, strokeWidth, params, frame);
	const dashed = strokeStyle === "dashed" || strokeStyle === "dotted";
	const startInset = dashed
		? geo.startMetrics.dashedInset
		: geo.startMetrics.solidInset;
	const endInset = dashed
		? geo.endMetrics.dashedInset
		: geo.endMetrics.solidInset;

	if (geo.route !== null && geo.route.length > 2) {
		return elbowShaftOps(geo.route, startInset, endInset, strokeWidth);
	}

	if (geo.routing !== "curved") {
		const sx = -halfLength + startInset;
		const ex = halfLength - endInset;
		if (sx >= ex) {
			return geo.startTip === "none" && geo.endTip === "none"
				? [
						{ op: "move", x: 0, y: 0 },
						{ op: "line", x: 0, y: 0 },
					]
				: [];
		}
		return [
			{ op: "move", x: sx, y: 0 },
			{ op: "line", x: ex, y: 0 },
		];
	}

	const t0 = quadParamForDistance(halfLength, geo.bend, startInset);
	const t1 = 1 - quadParamForDistance(halfLength, geo.bend, endInset);
	if (t0 >= t1) return [];
	const ax = (2 * t0 - 1) * halfLength;
	const ay = 4 * t0 * (1 - t0) * geo.bend;
	const cx = (2 * t1 - 1) * halfLength;
	const cy = 4 * t1 * (1 - t1) * geo.bend;
	const bx = (t0 + t1 - 1) * halfLength;
	const by = 2 * ((1 - t0) * t1 + t0 * (1 - t1)) * geo.bend;
	const cp1x = ax + (2 / 3) * (bx - ax);
	const cp1y = ay + (2 / 3) * (by - ay);
	const cp2x = cx + (2 / 3) * (bx - cx);
	const cp2y = cy + (2 / 3) * (by - cy);
	return [
		{ op: "move", x: ax, y: ay },
		{ op: "cubic", cp1x, cp1y, cp2x, cp2y, x: cx, y: cy },
	];
}

function expandTipBounds(
	bounds: { maxX: number; maxY: number },
	tip: LineTip,
	tipX: number,
	tipY: number,
	u: Point,
	strokeWidth: number,
	metrics: LineTipMetrics,
): void {
	"worklet";
	if (tip === "none") return;
	const nx = -u.y;
	const ny = u.x;
	const include = (lx: number, ly: number, pad: number) => {
		const x = Math.abs(tipX + lx * u.x + ly * nx) + pad;
		const y = Math.abs(tipY + lx * u.y + ly * ny) + pad;
		if (x > bounds.maxX) bounds.maxX = x;
		if (y > bounds.maxY) bounds.maxY = y;
	};
	if (tip === "arrow") {
		include(0, 0, 0);
		include(-metrics.length, metrics.halfWidth, 0);
		include(-metrics.length, -metrics.halfWidth, 0);
	} else if (tip === "dot") {
		const r = metrics.halfWidth;
		include(-r, 0, r);
	} else if (tip === "chevron") {
		const pad = strokeWidth / 2;
		include(-pad, 0, pad);
		include(-pad - metrics.length, metrics.halfWidth, pad);
		include(-pad - metrics.length, -metrics.halfWidth, pad);
	} else {
		const pad = strokeWidth / 2;
		include(-pad, metrics.halfWidth, pad);
		include(-pad, -metrics.halfWidth, pad);
	}
}

function expandStrokeBounds(
	bounds: { maxX: number; maxY: number },
	route: readonly Point[],
	reach: number,
): void {
	"worklet";
	const last = route.length - 1;
	for (let i = 0; i <= last; i++) {
		let { x, y } = route[i];
		if (i === 0 || i === last) {
			// A round cap ends on the end itself, so its middle is set back.
			const next = route[i === 0 ? 1 : last - 1];
			const length = Math.hypot(next.x - x, next.y - y);
			const inset = Math.min(reach, length) / length;
			x += (next.x - x) * inset;
			y += (next.y - y) * inset;
		}
		bounds.maxX = Math.max(bounds.maxX, Math.abs(x) + reach);
		bounds.maxY = Math.max(bounds.maxY, Math.abs(y) + reach);
	}
}

/**
 * Exact symmetric bounding box for a line/arrow covering its endpoints, curve
 * apex or elbow corners, stroke thickness, and both oriented tip spreads.
 */
export function lineBounds(
	shape: LineShapeKind,
	halfLength: number,
	strokeWidth: number,
	params: LineParams | null | undefined,
	frame: LineFrame,
): Box {
	"worklet";
	if (isLegacyStraightLine(shape, params)) {
		return {
			halfWidth: halfLength,
			halfHeight: lineReach(shape, strokeWidth),
		};
	}
	const geo = lineEndGeometry(shape, halfLength, strokeWidth, params, frame);
	const elbow = geo.route !== null && geo.route.length > 2 ? geo.route : null;
	const bounds = {
		maxX: halfLength,
		maxY: strokeWidth / 2 + (geo.routing === "curved" ? Math.abs(geo.bend) : 0),
	};
	if (elbow !== null) {
		expandStrokeBounds(bounds, elbow, strokeWidth / 2);
	}
	expandTipBounds(
		bounds,
		geo.startTip,
		-halfLength,
		0,
		geo.startTangent,
		strokeWidth,
		geo.startMetrics,
	);
	expandTipBounds(
		bounds,
		geo.endTip,
		halfLength,
		0,
		geo.endTangent,
		strokeWidth,
		geo.endMetrics,
	);
	return { halfWidth: bounds.maxX, halfHeight: bounds.maxY };
}
