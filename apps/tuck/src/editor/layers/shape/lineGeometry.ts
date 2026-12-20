import type { Box, Point } from "../../document/geometry";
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
	params?: LineParams | null,
): LineEndGeometry {
	"worklet";
	const startTip = lineStartTip(params);
	const endTip = lineEndTip(shape, params);
	const rawRouting = lineRouting(params);
	const rawBend = lineBend(params);
	const routing: LineRouting =
		rawRouting !== "straight" && Math.abs(rawBend) >= 0.01
			? rawRouting
			: "straight";
	const bend = routing === "straight" ? 0 : rawBend;
	const bothTips = startTip !== "none" && endTip !== "none";
	const length = halfLength * 2;

	let startTangent: Point;
	let endTangent: Point;
	let avail: number;
	if (routing === "curved") {
		startTangent = normalizeVec(-halfLength, -2 * bend, -1, 0);
		endTangent = normalizeVec(halfLength, -2 * bend, 1, 0);
		const approxArc = Math.hypot(halfLength, bend * 2) * 2;
		avail = bothTips ? approxArc * 0.42 : approxArc / 2;
	} else if (routing === "elbow") {
		const dirY = bend > 0 ? -1 : 1;
		startTangent = { x: 0, y: dirY };
		endTangent = { x: 0, y: dirY };
		avail = Math.abs(bend);
	} else {
		startTangent = { x: -1, y: 0 };
		endTangent = { x: 1, y: 0 };
		avail = bothTips ? length * 0.42 : length / 2;
	}

	return {
		routing,
		bend,
		startTip,
		endTip,
		startTangent,
		endTangent,
		startMetrics: lineTipMetrics(startTip, strokeWidth, avail),
		endMetrics: lineTipMetrics(endTip, strokeWidth, avail),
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

// Exact circular-arc cubic fillet for an orthogonal 90° elbow corner at V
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
	params?: LineParams | null,
): { filled: PathOp[]; stroked: PathOp[] } {
	"worklet";
	const geo = lineEndGeometry(shape, halfLength, strokeWidth, params);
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

/**
 * Builds midline `PathOp[]` for a straight, quadratic curved, or rounded-corner
 * 90° elbow shaft in layer-local space, trimmed cleanly for its tips.
 */
export function lineShaftOps(
	shape: LineShapeKind,
	halfLength: number,
	strokeWidth: number,
	strokeStyle: ShapeStrokeStyle,
	params?: LineParams | null,
): PathOp[] {
	"worklet";
	const geo = lineEndGeometry(shape, halfLength, strokeWidth, params);
	const dashed = strokeStyle === "dashed" || strokeStyle === "dotted";
	const startInset = dashed
		? geo.startMetrics.dashedInset
		: geo.startMetrics.solidInset;
	const endInset = dashed
		? geo.endMetrics.dashedInset
		: geo.endMetrics.solidInset;

	if (geo.routing === "straight") {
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

	if (geo.routing === "curved") {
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

	// "elbow": 3-segment rounded-corner 90° orthogonal path passing through (0, bend).
	const sign = geo.bend >= 0 ? 1 : -1;
	const absBend = Math.abs(geo.bend);
	const sIn = Math.min(startInset, absBend);
	const eIn = Math.min(endInset, absBend);
	const sy = sign * sIn;
	const ey = sign * eIn;
	const cornerR = Math.min(
		Math.max(0, absBend - Math.max(sIn, eIn)) * 0.6,
		halfLength * 0.5,
		Math.max(strokeWidth * 1.5, 14),
	);
	const f1 = rightAngleFillet(
		-halfLength,
		sy,
		-halfLength,
		geo.bend,
		halfLength,
		geo.bend,
		cornerR,
	);
	const f2 = rightAngleFillet(
		-halfLength,
		geo.bend,
		halfLength,
		geo.bend,
		halfLength,
		ey,
		cornerR,
	);
	const ops: PathOp[] = [{ op: "move", x: -halfLength, y: sy }];
	if (Math.hypot(f1.inX - -halfLength, f1.inY - sy) > 0.01) {
		ops.push({ op: "line", x: f1.inX, y: f1.inY });
	}
	if (f1.rounded) {
		ops.push({
			op: "cubic",
			cp1x: f1.cp1x,
			cp1y: f1.cp1y,
			cp2x: f1.cp2x,
			cp2y: f1.cp2y,
			x: f1.outX,
			y: f1.outY,
		});
	}
	ops.push({ op: "line", x: f2.inX, y: f2.inY });
	if (f2.rounded) {
		ops.push({
			op: "cubic",
			cp1x: f2.cp1x,
			cp1y: f2.cp1y,
			cp2x: f2.cp2x,
			cp2y: f2.cp2y,
			x: f2.outX,
			y: f2.outY,
		});
	}
	if (Math.hypot(halfLength - f2.outX, ey - f2.outY) > 0.01) {
		ops.push({ op: "line", x: halfLength, y: ey });
	}
	return ops;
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

/**
 * Exact symmetric bounding box for a line/arrow covering its endpoints, curve
 * or elbow apex, stroke thickness, and both oriented tip spreads.
 */
export function lineBounds(
	shape: LineShapeKind,
	halfLength: number,
	strokeWidth: number,
	params?: LineParams | null,
): Box {
	"worklet";
	if (isLegacyStraightLine(shape, params)) {
		return {
			halfWidth: halfLength,
			halfHeight: lineReach(shape, strokeWidth),
		};
	}
	const geo = lineEndGeometry(shape, halfLength, strokeWidth, params);
	const bounds = {
		maxX: halfLength,
		maxY: Math.max(strokeWidth / 2, Math.abs(geo.bend) + strokeWidth / 2),
	};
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
