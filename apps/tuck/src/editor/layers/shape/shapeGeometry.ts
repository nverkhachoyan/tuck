import type { Box, Point, Rect } from "../../document/geometry";
import {
	hitTestDrawing,
	type MaskStroke,
	segmentDistanceSquared,
	segmentsNear,
} from "../strokes";
import {
	type BoxShape,
	type BoxShapeKind,
	type CalloutTail,
	calloutTail,
	clampedCornerRadius,
	isLegacyStraightLine,
	isLine,
	isLineShape,
	isPolygonShape,
	type LineParams,
	type LineRouting,
	type LineShapeKind,
	type LineTip,
	lineBend,
	lineEndTip,
	lineRouting,
	lineStartTip,
	type ShapeKind,
	type ShapeLayer,
	type ShapeParams,
	type ShapeStrokeStyle,
	shapeFillMode,
	shapeHasLabel,
	shapeInnerRatio,
	shapeLabelFontSize,
	shapePoints,
	shapeSides,
	supportsCornerRadius,
} from "./shape";

export type PathOp =
	| { op: "move"; x: number; y: number }
	| { op: "line"; x: number; y: number }
	| {
			op: "cubic";
			cp1x: number;
			cp1y: number;
			cp2x: number;
			cp2y: number;
			x: number;
			y: number;
	  }
	| { op: "close" };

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
// Straight sides around an ellipse, for hit testing: enough that a tap near
// its curve is near one of them.
const ELLIPSE_SEGMENTS = 48;
// Segments per corner arc when sampling rounded shapes for outline/hit testing.
const CORNER_SEGMENTS = 6;
// Segments sampled along a curved line for hit testing, marquee, and eraser.
const CURVE_SEGMENTS = 24;

export type CornerFillet = {
	inX: number;
	inY: number;
	outX: number;
	outY: number;
	cp1x: number;
	cp1y: number;
	cp2x: number;
	cp2y: number;
	rounded: boolean;
};

// Computes an exact circular-arc cubic fillet at vertex V between P and N.
// Clamps tangent distance to half of the shorter adjacent edge so adjacent
// corners never overlap even on sharp stars or thin triangles.
export function cornerFilletAt(
	px: number,
	py: number,
	vx: number,
	vy: number,
	nx: number,
	ny: number,
	radius: number,
): CornerFillet {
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
	const u1x = ux / l1;
	const u1y = uy / l1;
	const u2x = dx / l2;
	const u2y = dy / l2;
	const dot = Math.max(-1, Math.min(1, u1x * u2x + u1y * u2y));
	const theta = Math.acos(dot);
	if (theta >= Math.PI - 1e-3 || theta <= 1e-3) {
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
	const halfAngle = theta / 2;
	const tanHalf = Math.tan(halfAngle);
	const maxDist = Math.min(l1, l2) * 0.5;
	const dist = Math.min(radius / tanHalf, maxDist);
	const rEff = dist * tanHalf;
	if (dist < 0.05 || rEff < 0.05) {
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
	const inX = vx + u1x * dist;
	const inY = vy + u1y * dist;
	const outX = vx + u2x * dist;
	const outY = vy + u2y * dist;
	const sweep = Math.PI - theta;
	const handle = (4 / 3) * Math.tan(sweep / 4) * rEff;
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
	const f1 = cornerFilletAt(
		-halfLength,
		sy,
		-halfLength,
		geo.bend,
		halfLength,
		geo.bend,
		cornerR,
	);
	const f2 = cornerFilletAt(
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

export type CalloutEdge = "top" | "right" | "bottom" | "left";

/**
 * Which bubble edge a callout tail attaches to, or `null` when the tail tip
 * rests inside the bubble body (so the perimeter collapses to a rounded rect).
 */
export function calloutTailEdge(
	halfWidth: number,
	halfHeight: number,
	tail: CalloutTail,
): CalloutEdge | null {
	"worklet";
	if (halfWidth <= 0 || halfHeight <= 0) return null;
	if (Math.abs(tail.x) <= halfWidth + 1 && Math.abs(tail.y) <= halfHeight + 1) {
		return null;
	}
	const nx = tail.x / halfWidth;
	const ny = tail.y / halfHeight;
	if (Math.abs(ny) >= Math.abs(nx)) {
		return ny >= 0 ? "bottom" : "top";
	}
	return nx >= 0 ? "right" : "left";
}

function clampBetween(value: number, min: number, max: number): number {
	"worklet";
	if (min > max) return (min + max) / 2;
	return Math.min(max, Math.max(min, value));
}

/**
 * Builds a single closed, seamless CW contour combining a rounded-rect speech
 * bubble (`[-halfWidth, halfWidth] x [-halfHeight, halfHeight]`) with its tail
 * tip so strokes run continuously around bubble and tail with zero internal seam.
 */
export function calloutPathOps(
	halfWidth: number,
	halfHeight: number,
	cornerRadius: number,
	tail: CalloutTail,
): PathOp[] {
	"worklet";
	if (halfWidth <= 0 || halfHeight <= 0) return [];
	// Cap corner radius at 85% of each half-side so every edge retains a clean
	// straight span for the tail base even at maximum corner rounding.
	const r = Math.min(
		Math.max(0, Number.isFinite(cornerRadius) ? cornerRadius : 0),
		halfWidth * 0.85,
		halfHeight * 0.85,
	);
	const h = r * CIRCLE_KAPPA;
	const edge = calloutTailEdge(halfWidth, halfHeight, tail);
	const horizSpan = Math.max(0, 2 * (halfWidth - r));
	const vertSpan = Math.max(0, 2 * (halfHeight - r));
	const activeSpan =
		edge === "top" || edge === "bottom"
			? horizSpan
			: edge === "left" || edge === "right"
				? vertSpan
				: 0;
	const desiredBase = Math.min(
		Math.max(Math.min(halfWidth, halfHeight) * 0.56, 20),
		68,
	);
	const halfBase = Math.min(desiredBase, activeSpan * 0.58) / 2;
	const activeEdge = edge !== null && halfBase >= 1 ? edge : null;

	const ops: PathOp[] = [{ op: "move", x: -halfWidth + r, y: -halfHeight }];

	// Top edge: (-halfWidth + r, -halfHeight) -> (halfWidth - r, -halfHeight)
	if (activeEdge === "top") {
		const cx = clampBetween(
			tail.x,
			-halfWidth + r + halfBase,
			halfWidth - r - halfBase,
		);
		ops.push(
			{ op: "line", x: cx - halfBase, y: -halfHeight },
			{ op: "line", x: tail.x, y: tail.y },
			{ op: "line", x: cx + halfBase, y: -halfHeight },
		);
	}
	ops.push({ op: "line", x: halfWidth - r, y: -halfHeight });

	// Top-right corner
	if (r > 0.25) {
		ops.push({
			op: "cubic",
			cp1x: halfWidth - r + h,
			cp1y: -halfHeight,
			cp2x: halfWidth,
			cp2y: -halfHeight + r - h,
			x: halfWidth,
			y: -halfHeight + r,
		});
	}

	// Right edge: (halfWidth, -halfHeight + r) -> (halfWidth, halfHeight - r)
	if (activeEdge === "right") {
		const cy = clampBetween(
			tail.y,
			-halfHeight + r + halfBase,
			halfHeight - r - halfBase,
		);
		ops.push(
			{ op: "line", x: halfWidth, y: cy - halfBase },
			{ op: "line", x: tail.x, y: tail.y },
			{ op: "line", x: halfWidth, y: cy + halfBase },
		);
	}
	ops.push({ op: "line", x: halfWidth, y: halfHeight - r });

	// Bottom-right corner
	if (r > 0.25) {
		ops.push({
			op: "cubic",
			cp1x: halfWidth,
			cp1y: halfHeight - r + h,
			cp2x: halfWidth - r + h,
			cp2y: halfHeight,
			x: halfWidth - r,
			y: halfHeight,
		});
	}

	// Bottom edge: (halfWidth - r, halfHeight) -> (-halfWidth + r, halfHeight)
	if (activeEdge === "bottom") {
		const cx = clampBetween(
			tail.x,
			-halfWidth + r + halfBase,
			halfWidth - r - halfBase,
		);
		ops.push(
			{ op: "line", x: cx + halfBase, y: halfHeight },
			{ op: "line", x: tail.x, y: tail.y },
			{ op: "line", x: cx - halfBase, y: halfHeight },
		);
	}
	ops.push({ op: "line", x: -halfWidth + r, y: halfHeight });

	// Bottom-left corner
	if (r > 0.25) {
		ops.push({
			op: "cubic",
			cp1x: -halfWidth + r - h,
			cp1y: halfHeight,
			cp2x: -halfWidth,
			cp2y: halfHeight - r + h,
			x: -halfWidth,
			y: halfHeight - r,
		});
	}

	// Left edge: (-halfWidth, halfHeight - r) -> (-halfWidth, -halfHeight + r)
	if (activeEdge === "left") {
		const cy = clampBetween(
			tail.y,
			-halfHeight + r + halfBase,
			halfHeight - r - halfBase,
		);
		ops.push(
			{ op: "line", x: -halfWidth, y: cy + halfBase },
			{ op: "line", x: tail.x, y: tail.y },
			{ op: "line", x: -halfWidth, y: cy - halfBase },
		);
	}
	ops.push({ op: "line", x: -halfWidth, y: -halfHeight + r });

	// Top-left corner
	if (r > 0.25) {
		ops.push({
			op: "cubic",
			cp1x: -halfWidth,
			cp1y: -halfHeight + r - h,
			cp2x: -halfWidth + r - h,
			cp2y: -halfHeight,
			x: -halfWidth + r,
			y: -halfHeight,
		});
	}

	ops.push({ op: "close" });
	return ops;
}

/**
 * Asymmetric layer-space bounding rectangle covering both a callout's bubble
 * body and its extended tail tip (including stroke reach), so saved-layer clips
 * never truncate the tail at any opacity.
 */
export function calloutVisualBounds(
	halfWidth: number,
	halfHeight: number,
	strokeWidth: number,
	tail: CalloutTail,
): { minX: number; minY: number; maxX: number; maxY: number } {
	"worklet";
	const pad = strokeWidth / 2;
	return {
		minX: Math.min(-halfWidth, tail.x - pad),
		minY: Math.min(-halfHeight, tail.y - pad),
		maxX: Math.max(halfWidth, tail.x + pad),
		maxY: Math.max(halfHeight, tail.y + pad),
	};
}

/** The box a shape covers in its own space, centered on its origin. */
export function shapeBox(layer: ShapeLayer): Box {
	"worklet";
	return isLine(layer)
		? lineBounds(layer.shape, layer.length / 2, layer.strokeWidth, layer)
		: { halfWidth: layer.width / 2, halfHeight: layer.height / 2 };
}

/**
 * Layer-space midpoint of a line/arrow shaft: `(0, 0)` for straight lines, and
 * `(0, bend)` for both curved (quadratic Bezier apex at `t = 0.5`) and elbow
 * connectors (center of the horizontal detour span).
 */
export function lineMidpoint(params?: LineParams | null): Point {
	"worklet";
	const routing = lineRouting(params);
	if (routing === "straight") return { x: 0, y: 0 };
	const bend = lineBend(params);
	return { x: 0, y: Math.abs(bend) >= 0.01 ? bend : 0 };
}

/** Pill padding around a line/arrow label text block, in layer units. */
export function lineLabelPillPadding(fontSize: number): {
	x: number;
	y: number;
	radius: number;
} {
	"worklet";
	return {
		x: Math.max(8, fontSize * 0.42),
		y: Math.max(4, fontSize * 0.22),
		radius: Math.max(6, fontSize * 0.45),
	};
}

/**
 * Computes the safe interior text rectangle (layer-local space) for any shape
 * geometry: inset bubble body for rectangle/callout (avoiding callout tail),
 * inscribed interior box for ellipse/diamond/triangle/polygon/star, and a
 * midpoint pill box for straight/curved/elbow lines and arrows.
 */
export function shapeLabelBoxFor(
	shape: ShapeKind,
	halfWidth: number,
	halfHeight: number,
	strokeWidth: number,
	params?: ShapeParams | null,
): Rect {
	"worklet";
	if (isLineShape(shape)) {
		const mid = lineMidpoint(params);
		const length = Math.max(0, halfWidth * 2);
		const width = Math.max(120, Math.min(Math.max(length * 0.85, 120), 420));
		const height = Math.max(40, strokeWidth * 5);
		return {
			x: mid.x - width / 2,
			y: mid.y - height / 2,
			width,
			height,
		};
	}
	const strokeInset = Math.min(strokeWidth, halfWidth * 0.4, halfHeight * 0.4);
	const a = Math.max(4, halfWidth - strokeInset);
	const b = Math.max(4, halfHeight - strokeInset);

	if (shape === "rectangle" || shape === "callout" || shape === "badge") {
		const padX = Math.max(6, Math.min(a * 0.14, 18));
		const padY = Math.max(4, Math.min(b * 0.14, 14));
		const hw = Math.max(8, a - padX);
		const hh = Math.max(8, b - padY);
		return { x: -hw, y: -hh, width: hw * 2, height: hh * 2 };
	}
	if (shape === "ellipse") {
		// Maximum axis-aligned rectangle inscribed in an ellipse is (a/sqrt2, b/sqrt2).
		const scale = 0.665;
		const hw = Math.max(8, a * scale);
		const hh = Math.max(8, b * scale);
		return { x: -hw, y: -hh, width: hw * 2, height: hh * 2 };
	}
	if (shape === "diamond") {
		// Maximum axis-aligned rectangle inscribed in |x|/a + |y|/b <= 1 is (a/2, b/2).
		const scale = 0.48;
		const hw = Math.max(8, a * scale);
		const hh = Math.max(8, b * scale);
		return { x: -hw, y: -hh, width: hw * 2, height: hh * 2 };
	}
	if (shape === "triangle") {
		// Shifted down toward the wider base so top corners stay inside the sloped sides.
		const hw = Math.max(8, a * 0.44);
		const hh = Math.max(8, b * 0.4);
		const cy = b * 0.34;
		return { x: -hw, y: cy - hh, width: hw * 2, height: hh * 2 };
	}
	if (shape === "polygon") {
		const sides = shapeSides(params);
		// Inscribed rectangle inside the regular n-gon's incircle (r = cos(pi/n)).
		const scale = Math.cos(Math.PI / sides) * 0.68;
		const hw = Math.max(8, a * scale);
		const hh = Math.max(8, b * scale);
		return { x: -hw, y: -hh, width: hw * 2, height: hh * 2 };
	}
	// "star": fit inside the inner star vertices' inscribed box.
	const ratio = shapeInnerRatio(params);
	const scale = Math.max(0.24, ratio * 0.72);
	const hw = Math.max(8, a * scale);
	const hh = Math.max(8, b * scale);
	return { x: -hw, y: -hh, width: hw * 2, height: hh * 2 };
}

/** Safe interior text box for `layer` in layer-local coordinates. */
export function shapeLabelBox(layer: ShapeLayer): Rect {
	"worklet";
	if (isLine(layer)) {
		return shapeLabelBoxFor(
			layer.shape,
			layer.length / 2,
			layer.strokeWidth / 2,
			layer.strokeWidth,
			layer,
		);
	}
	return shapeLabelBoxFor(
		layer.shape,
		layer.width / 2,
		layer.height / 2,
		layer.strokeWidth,
		layer,
	);
}

// Conservative layer-space estimate for a line/arrow label pill (plain TS, no Skia)
// used for visual bounds, marquee intersection, and hit-test coverage.
function estimateLineLabelPill(layer: ShapeLayer): Rect | null {
	"worklet";
	if (!isLine(layer) || !shapeHasLabel(layer)) return null;
	const label = layer.label ?? "";
	const fontSize = shapeLabelFontSize(layer);
	const box = shapeLabelBox(layer);
	const pad = lineLabelPillPadding(fontSize);
	const paragraphs = label.split("\n");
	let longestChars = 1;
	let estLines = 0;
	const charsPerLine = Math.max(1, Math.floor(box.width / (fontSize * 0.56)));
	for (let i = 0; i < paragraphs.length; i++) {
		const len = paragraphs[i].length;
		if (len > longestChars) longestChars = len;
		estLines += Math.max(1, Math.ceil(len / charsPerLine));
	}
	const estW = Math.min(
		box.width,
		Math.max(fontSize, longestChars * fontSize * 0.65),
	);
	const estH = estLines * fontSize * 1.25;
	const w = estW + pad.x * 2;
	const h = estH + pad.y * 2;
	const mid = lineMidpoint(layer);
	return { x: mid.x - w / 2, y: mid.y - h / 2, width: w, height: h };
}

/**
 * Symmetric layer-space box covering every pixel a shape draws, including a
 * callout tail extending outside the bubble body or a line/arrow label pill
 * (used for hit-testing, marquee bounds, and sticker trimming while resize
 * handles stay on `shapeBox`).
 */
export function shapeVisualBox(layer: ShapeLayer): Box {
	"worklet";
	const box = shapeBox(layer);
	if (isLine(layer)) {
		const pill = estimateLineLabelPill(layer);
		if (!pill) return box;
		return {
			halfWidth: Math.max(
				box.halfWidth,
				Math.abs(pill.x),
				Math.abs(pill.x + pill.width),
			),
			halfHeight: Math.max(
				box.halfHeight,
				Math.abs(pill.y),
				Math.abs(pill.y + pill.height),
			),
		};
	}
	if (layer.shape !== "callout") return box;
	const tail = calloutTail(box.halfWidth, box.halfHeight, layer);
	const pad = layer.strokeWidth / 2;
	return {
		halfWidth: Math.max(box.halfWidth, Math.abs(tail.x) + pad),
		halfHeight: Math.max(box.halfHeight, Math.abs(tail.y) + pad),
	};
}

/**
 * An outline's thickness in a box: its stroke's, unless the box is thinner,
 * which it then fills.
 */
export function outlineThickness(box: Box, strokeWidth: number): number {
	"worklet";
	return Math.min(strokeWidth, box.halfWidth * 2, box.halfHeight * 2);
}

/**
 * Dash `[on, off]` intervals scaled to `strokeWidth`, shared between Skia's
 * `DashPathEffect` and SVG's `strokeDasharray` in `apps/docs`.
 */
export function strokeDashIntervals(
	strokeStyle: ShapeStrokeStyle,
	strokeWidth: number,
): [number, number] | null {
	"worklet";
	const w = Math.max(1, strokeWidth);
	if (strokeStyle === "dashed") return [w * 2.5, w * 2.2];
	// Tiny positive dash instead of 0 avoids CanvasKit/WebGL zero-dash quirks
	// while still drawing circular dots with round caps.
	if (strokeStyle === "dotted") return [Math.max(0.01, w * 0.01), w * 2.2];
	return null;
}

// A layer's outline never changes in place, and hit testing asks for it on
// every pointer move over the canvas.
const outlines = new WeakMap<ShapeLayer, MaskStroke[]>();

/**
 * What a shape draws, as strokes along its middle in its own space, to hit
 * test against (see `hitTestDrawing`): a tap inside a rectangle drawn around
 * something reaches what's under it. An arrow's head is a stroke as wide as
 * the head.
 */
export function shapeOutline(layer: ShapeLayer): MaskStroke[] {
	let strokes = outlines.get(layer);
	if (!strokes) {
		strokes = outlineStrokes(layer);
		outlines.set(layer, strokes);
	}
	return strokes;
}

/** Whether a shape draws an interior fill ("filled" or "tinted"), not just a hollow outline. */
export function isFilledShape(layer: ShapeLayer): layer is BoxShape {
	"worklet";
	return !isLine(layer) && shapeFillMode(layer) !== "outline";
}

/**
 * Generates flat `[x0, y0, x1, y1, ...]` vertices in CW screen order for any
 * box shape centered on `(0, 0)` within `[-halfWidth, halfWidth] x [-halfHeight, halfHeight]`.
 */
export function shapeVertices(
	shape: BoxShapeKind,
	halfWidth: number,
	halfHeight: number,
	params?: ShapeParams | null,
): number[] {
	"worklet";
	if (halfWidth <= 0 || halfHeight <= 0) return [];
	if (shape === "rectangle") {
		return [
			-halfWidth,
			-halfHeight,
			halfWidth,
			-halfHeight,
			halfWidth,
			halfHeight,
			-halfWidth,
			halfHeight,
		];
	}
	if (shape === "triangle") {
		return [0, -halfHeight, halfWidth, halfHeight, -halfWidth, halfHeight];
	}
	if (shape === "diamond") {
		return [0, -halfHeight, halfWidth, 0, 0, halfHeight, -halfWidth, 0];
	}
	if (shape === "polygon") {
		const n = shapeSides(params);
		const verts: number[] = [];
		const step = (Math.PI * 2) / n;
		for (let i = 0; i < n; i++) {
			const angle = -Math.PI / 2 + i * step;
			verts.push(halfWidth * Math.cos(angle), halfHeight * Math.sin(angle));
		}
		return verts;
	}
	if (shape === "star") {
		const n = shapePoints(params);
		const ratio = shapeInnerRatio(params);
		const total = n * 2;
		const step = Math.PI / n;
		const verts: number[] = [];
		for (let i = 0; i < total; i++) {
			const angle = -Math.PI / 2 + i * step;
			const scale = i % 2 === 0 ? 1 : ratio;
			verts.push(
				halfWidth * scale * Math.cos(angle),
				halfHeight * scale * Math.sin(angle),
			);
		}
		return verts;
	}
	const verts: number[] = [];
	for (let i = 0; i < ELLIPSE_SEGMENTS; i++) {
		const angle = (i / ELLIPSE_SEGMENTS) * Math.PI * 2;
		verts.push(halfWidth * Math.cos(angle), halfHeight * Math.sin(angle));
	}
	return verts;
}

/**
 * Builds closed `PathOp[]` for a polygon with optional circular corner fillets
 * of radius `cornerRadius`. Shared between Skia rendering and SVG docs.
 */
export function roundedPolygonOps(
	vertices: readonly number[],
	cornerRadius = 0,
): PathOp[] {
	"worklet";
	const count = Math.floor(vertices.length / 2);
	if (count < 3) return [];
	const ops: PathOp[] = [];
	if (cornerRadius <= 0.25) {
		ops.push({ op: "move", x: vertices[0], y: vertices[1] });
		for (let i = 1; i < count; i++) {
			ops.push({ op: "line", x: vertices[i * 2], y: vertices[i * 2 + 1] });
		}
		ops.push({ op: "close" });
		return ops;
	}
	for (let i = 0; i < count; i++) {
		const prev = (i - 1 + count) % count;
		const next = (i + 1) % count;
		const f = cornerFilletAt(
			vertices[prev * 2],
			vertices[prev * 2 + 1],
			vertices[i * 2],
			vertices[i * 2 + 1],
			vertices[next * 2],
			vertices[next * 2 + 1],
			cornerRadius,
		);
		if (i === 0) {
			ops.push({ op: "move", x: f.inX, y: f.inY });
		} else {
			ops.push({ op: "line", x: f.inX, y: f.inY });
		}
		if (f.rounded) {
			ops.push({
				op: "cubic",
				cp1x: f.cp1x,
				cp1y: f.cp1y,
				cp2x: f.cp2x,
				cp2y: f.cp2y,
				x: f.outX,
				y: f.outY,
			});
		}
	}
	ops.push({ op: "close" });
	return ops;
}

function samplePathOps(
	ops: readonly PathOp[],
	cubicSegments: number,
): number[] {
	"worklet";
	const out: number[] = [];
	let curX = 0;
	let curY = 0;
	for (let i = 0; i < ops.length; i++) {
		const op = ops[i];
		if (op.op === "move") {
			curX = op.x;
			curY = op.y;
			out.push(curX, curY);
		} else if (op.op === "line") {
			if (Math.hypot(op.x - curX, op.y - curY) > 0.05 || out.length === 2) {
				out.push(op.x, op.y);
			}
			curX = op.x;
			curY = op.y;
		} else if (op.op === "cubic") {
			const x0 = curX;
			const y0 = curY;
			for (let s = 1; s <= cubicSegments; s++) {
				const t = s / cubicSegments;
				const mt = 1 - t;
				const px =
					mt * mt * mt * x0 +
					3 * mt * mt * t * op.cp1x +
					3 * mt * t * t * op.cp2x +
					t * t * t * op.x;
				const py =
					mt * mt * mt * y0 +
					3 * mt * mt * t * op.cp1y +
					3 * mt * t * t * op.cp2y +
					t * t * t * op.y;
				out.push(px, py);
			}
			curX = op.x;
			curY = op.y;
		}
	}
	return out;
}

/**
 * Samples a closed polygon (optionally with rounded corners) or callout contour
 * into flat `[x0, y0, ...]` contour points for outline hit-testing and
 * point-in-polygon checks.
 */
export function shapeContourPoints(
	shape: BoxShapeKind,
	halfWidth: number,
	halfHeight: number,
	cornerRadius = 0,
	params?: ShapeParams | null,
	segmentsPerCorner = CORNER_SEGMENTS,
): number[] {
	"worklet";
	if (shape === "callout") {
		const tail = calloutTail(halfWidth, halfHeight, params);
		return samplePathOps(
			calloutPathOps(halfWidth, halfHeight, cornerRadius, tail),
			segmentsPerCorner,
		);
	}
	const verts = shapeVertices(shape, halfWidth, halfHeight, params);
	if (verts.length < 6 || cornerRadius <= 0.25) return verts;
	return samplePathOps(
		roundedPolygonOps(verts, cornerRadius),
		segmentsPerCorner,
	);
}

/**
 * Exact even-odd point-in-polygon test (works for both convex polygons and
 * concave stars), with optional edge `padding` for touch/eraser tolerance.
 */
export function pointInPolygon(
	vertices: readonly number[],
	point: Point,
	padding = 0,
): boolean {
	"worklet";
	const count = Math.floor(vertices.length / 2);
	if (count < 3) return false;
	const { x, y } = point;
	let inside = false;
	for (let i = 0, j = count - 1; i < count; j = i++) {
		const xi = vertices[i * 2];
		const yi = vertices[i * 2 + 1];
		const xj = vertices[j * 2];
		const yj = vertices[j * 2 + 1];
		if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
			inside = !inside;
		}
	}
	if (inside) return true;
	const reach = Math.max(padding, 1e-6);
	const reachSquared = reach * reach;
	for (let i = 0; i < count; i++) {
		const next = (i + 1) % count;
		if (
			segmentDistanceSquared(
				{ x: vertices[i * 2], y: vertices[i * 2 + 1] },
				{ x: vertices[next * 2], y: vertices[next * 2 + 1] },
				point,
			) <= reachSquared
		) {
			return true;
		}
	}
	return false;
}

/**
 * Whether a layer-space `point` lies inside or within `padding` of a box
 * shape's exact silhouette (rectangle, rounded rectangle, ellipse, triangle,
 * diamond, polygon, star, callout, or step badge).
 */
export function pointInBoxShape(
	shape: BoxShapeKind,
	halfWidth: number,
	halfHeight: number,
	cornerRadius: number,
	point: Point,
	padding = 0,
	params?: ShapeParams | null,
): boolean {
	"worklet";
	const hw = halfWidth + padding;
	const hh = halfHeight + padding;
	if (hw <= 0 || hh <= 0) return false;
	const ax = Math.abs(point.x);
	const ay = Math.abs(point.y);
	if (shape === "callout") {
		const tail = calloutTail(halfWidth, halfHeight, params);
		const maxW = Math.max(halfWidth, Math.abs(tail.x)) + padding;
		const maxH = Math.max(halfHeight, Math.abs(tail.y)) + padding;
		if (ax > maxW || ay > maxH) return false;
		const r = clampedCornerRadius(halfWidth, halfHeight, cornerRadius);
		const contour = shapeContourPoints(
			shape,
			halfWidth,
			halfHeight,
			r,
			params,
			4,
		);
		return pointInPolygon(contour, point, padding);
	}
	if (ax > hw || ay > hh) return false;
	if (shape === "ellipse") {
		const nx = ax / hw;
		const ny = ay / hh;
		return nx * nx + ny * ny <= 1;
	}
	if (isPolygonShape(shape)) {
		const r = clampedCornerRadius(halfWidth, halfHeight, cornerRadius);
		const contour = shapeContourPoints(
			shape,
			halfWidth,
			halfHeight,
			r,
			params,
			4,
		);
		return pointInPolygon(contour, point, padding);
	}
	const r =
		shape === "badge"
			? Math.min(halfWidth, halfHeight)
			: clampedCornerRadius(halfWidth, halfHeight, cornerRadius);
	if (r <= 0) return true;
	const cx = halfWidth - r;
	const cy = halfHeight - r;
	if (ax <= cx || ay <= cy) return true;
	const dx = ax - cx;
	const dy = ay - cy;
	const reach = r + padding;
	return dx * dx + dy * dy <= reach * reach;
}

function pushRoundedRectOutline(
	points: number[],
	a: number,
	b: number,
	r: number,
): void {
	const cx = a - r;
	const cy = b - r;
	const corners: readonly [number, number, number][] = [
		[cx, -cy, -Math.PI / 2],
		[cx, cy, 0],
		[-cx, cy, Math.PI / 2],
		[-cx, -cy, Math.PI],
	];
	for (const [ox, oy, startAngle] of corners) {
		for (let i = 0; i <= CORNER_SEGMENTS; i++) {
			const angle = startAngle + (i / CORNER_SEGMENTS) * (Math.PI / 2);
			points.push(ox + r * Math.cos(angle), oy + r * Math.sin(angle));
		}
	}
	points.push(points[0], points[1]);
}

function pushTipOutlineStrokes(
	strokes: MaskStroke[],
	tip: LineTip,
	tipX: number,
	tipY: number,
	u: Point,
	strokeWidth: number,
	metrics: LineTipMetrics,
): void {
	if (tip === "none") return;
	const nx = -u.y;
	const ny = u.x;
	const px = (lx: number, ly: number) => tipX + lx * u.x + ly * nx;
	const py = (lx: number, ly: number) => tipY + lx * u.y + ly * ny;
	if (tip === "arrow") {
		if (metrics.length <= 0.01 || metrics.halfWidth <= 0.01) return;
		strokes.push({
			type: "pen",
			width: metrics.halfWidth * 2,
			points: [px(-metrics.length, 0), py(-metrics.length, 0), tipX, tipY],
		});
	} else if (tip === "dot") {
		const r = metrics.halfWidth;
		if (r <= 0.01) return;
		const cx = px(-r, 0);
		const cy = py(-r, 0);
		strokes.push({
			type: "pen",
			width: r * 2,
			points: [cx, cy, cx, cy],
		});
	} else if (tip === "chevron") {
		if (metrics.length <= 0.01 || metrics.halfWidth <= 0.01) return;
		const inset = strokeWidth / 2;
		const bx = -inset - metrics.length;
		strokes.push({
			type: "pen",
			width: strokeWidth,
			points: [
				px(bx, -metrics.halfWidth),
				py(bx, -metrics.halfWidth),
				px(-inset, 0),
				py(-inset, 0),
				px(bx, metrics.halfWidth),
				py(bx, metrics.halfWidth),
			],
		});
	} else {
		if (metrics.halfWidth <= 0.01) return;
		const inset = strokeWidth / 2;
		strokes.push({
			type: "pen",
			width: strokeWidth,
			points: [
				px(-inset, -metrics.halfWidth),
				py(-inset, -metrics.halfWidth),
				px(-inset, metrics.halfWidth),
				py(-inset, metrics.halfWidth),
			],
		});
	}
}

function outlineStrokes(layer: ShapeLayer): MaskStroke[] {
	const box = shapeBox(layer);
	const { strokeWidth } = layer;
	if (isLine(layer)) {
		const labelPill = estimateLineLabelPill(layer);
		const labelStroke: MaskStroke | null = labelPill
			? {
					type: "pen",
					width: labelPill.height,
					points: [
						labelPill.x + labelPill.height / 2,
						labelPill.y + labelPill.height / 2,
						Math.max(
							labelPill.x + labelPill.height / 2,
							labelPill.x + labelPill.width - labelPill.height / 2,
						),
						labelPill.y + labelPill.height / 2,
					],
				}
			: null;
		if (isLegacyStraightLine(layer.shape, layer)) {
			const end = Math.max(0, box.halfWidth - strokeWidth / 2);
			const line: MaskStroke = {
				type: "pen",
				width: strokeWidth,
				points: [-end, 0, end, 0],
			};
			const base: MaskStroke[] = [line];
			if (layer.shape === "arrow") {
				const head = arrowHead(strokeWidth, layer.length);
				const tip = box.halfWidth;
				base.push({
					type: "pen",
					width: head.halfWidth * 2,
					points: [tip - head.length, 0, tip, 0],
				});
			}
			if (labelStroke) base.push(labelStroke);
			return base;
		}
		const halfLen = layer.length / 2;
		const geo = lineEndGeometry(layer.shape, halfLen, strokeWidth, layer);
		const shaftOps = lineShaftOps(
			layer.shape,
			halfLen,
			strokeWidth,
			"solid",
			layer,
		);
		const sampled = samplePathOps(
			shaftOps,
			geo.routing === "curved" ? CURVE_SEGMENTS : CORNER_SEGMENTS,
		);
		const strokes: MaskStroke[] = [];
		if (sampled.length >= 4) {
			strokes.push({ type: "pen", width: strokeWidth, points: sampled });
		}
		pushTipOutlineStrokes(
			strokes,
			geo.startTip,
			-halfLen,
			0,
			geo.startTangent,
			strokeWidth,
			geo.startMetrics,
		);
		pushTipOutlineStrokes(
			strokes,
			geo.endTip,
			halfLen,
			0,
			geo.endTangent,
			strokeWidth,
			geo.endMetrics,
		);
		if (labelStroke) strokes.push(labelStroke);
		return strokes;
	}
	const thickness = outlineThickness(box, strokeWidth);
	const a = box.halfWidth - thickness / 2;
	const b = box.halfHeight - thickness / 2;
	const points: number[] = [];
	if (layer.shape === "rectangle" || layer.shape === "badge") {
		const r =
			layer.shape === "badge"
				? Math.min(box.halfWidth, box.halfHeight)
				: clampedCornerRadius(
						box.halfWidth,
						box.halfHeight,
						layer.cornerRadius ?? 0,
					);
		const midRadius = Math.max(0, r - thickness / 2);
		if (midRadius > 0) {
			pushRoundedRectOutline(points, a, b, midRadius);
		} else {
			points.push(-a, -b, a, -b, a, b, -a, b, -a, -b);
		}
	} else if (layer.shape === "callout") {
		const r = clampedCornerRadius(
			box.halfWidth,
			box.halfHeight,
			layer.cornerRadius ?? 0,
		);
		const midRadius = Math.max(0, r - thickness / 2);
		const tail = calloutTail(box.halfWidth, box.halfHeight, layer);
		const contour = samplePathOps(
			calloutPathOps(a, b, midRadius, tail),
			CORNER_SEGMENTS,
		);
		for (let i = 0; i < contour.length; i++) points.push(contour[i]);
		if (contour.length >= 2) points.push(contour[0], contour[1]);
	} else if (isPolygonShape(layer.shape)) {
		const r = clampedCornerRadius(
			box.halfWidth,
			box.halfHeight,
			layer.cornerRadius ?? 0,
		);
		const midRadius = Math.max(0, r - thickness / 2);
		const contour = shapeContourPoints(layer.shape, a, b, midRadius, layer);
		for (let i = 0; i < contour.length; i++) points.push(contour[i]);
		if (contour.length >= 2) points.push(contour[0], contour[1]);
	} else {
		for (let i = 0; i <= ELLIPSE_SEGMENTS; i++) {
			const angle = (i / ELLIPSE_SEGMENTS) * Math.PI * 2;
			points.push(a * Math.cos(angle), b * Math.sin(angle));
		}
	}
	const strokes: MaskStroke[] = [{ type: "pen", width: thickness, points }];
	// Labeled hollow shapes also hit across their rendered label text so users
	// can click or double-click the text directly; unlabeled hollow shapes stay
	// click-through.
	if (shapeHasLabel(layer)) {
		const labelBox = shapeLabelBox(layer);
		const cy = labelBox.y + labelBox.height / 2;
		const hitH = Math.max(
			shapeLabelFontSize(layer) * 1.3,
			labelBox.height * 0.45,
		);
		const r = hitH / 2;
		const x0 = labelBox.x + Math.min(r, labelBox.width / 2);
		const x1 = labelBox.x + labelBox.width - Math.min(r, labelBox.width / 2);
		strokes.push({
			type: "pen",
			width: Math.min(hitH, labelBox.height),
			points: [x0, cy, Math.max(x0, x1), cy],
		});
	}
	return strokes;
}

/**
 * Whether an eraser `width` across, drawn through `points` (flattened x, y
 * pairs in document space), passes over what a shape draws (see
 * `segmentsNear`). Filled shapes erase when crossed anywhere inside their
 * interior as well as along their outline.
 */
export function erasesShape(
	layer: ShapeLayer,
	points: number[],
	width: number,
): boolean {
	const reach = width / 2 / layer.transform.scaleX;
	if (isFilledShape(layer)) {
		const halfWidth = layer.width / 2;
		const halfHeight = layer.height / 2;
		const cornerRadius = supportsCornerRadius(layer.shape)
			? (layer.cornerRadius ?? 0)
			: 0;
		return segmentsNear(points, layer.transform, reach, (point) =>
			pointInBoxShape(
				layer.shape,
				halfWidth,
				halfHeight,
				cornerRadius,
				point,
				reach,
				layer,
			),
		);
	}
	const outline = { strokes: shapeOutline(layer) };
	return segmentsNear(points, layer.transform, reach, (point) =>
		hitTestDrawing(outline, point, reach),
	);
}
