/**
 * Deterministic, worklet-safe hand-drawn ("rough") path op generator for shapes.
 * Plain TypeScript with zero Skia/RN imports so both Skia worklets and SVG
 * docs render identical sketchy strokes without frame-to-frame shimmer.
 */
import type { Point } from "../../document/geometry";
import type { LineFrame } from "./elbowRoute";
import {
	arrowHead,
	type LineTipMetrics,
	lineEndGeometry,
	lineShaftOps,
} from "./lineGeometry";
import {
	type BoxShapeKind,
	calloutTail,
	clampedCornerRadius,
	isLegacyStraightLine,
	isLineShape,
	isPolygonShape,
	type LineTip,
	type ShapeKind,
	type ShapeParams,
} from "./shape";
import {
	calloutPathOps,
	cornerFilletAt,
	type PathOp,
	shapeVertices,
} from "./shapeGeometry";

export type RoughOp = PathOp;

// Two sketchy passes at 75% stroke width read with the same visual weight as a
// single solid stroke while revealing the hand-drawn double-ink texture.
const ROUGH_STROKE_SCALE = 0.75;
// Circle cubic Bezier tangent factor: 4/3 * tan(pi/8).
const CIRCLE_KAPPA = 0.55228475;
const ELLIPSE_STEPS = 12;

export function roughStrokeWidth(strokeWidth: number): number {
	"worklet";
	return Math.max(1, strokeWidth * ROUGH_STROKE_SCALE);
}

// Stroke width grows with the canvas, so the wobble's pixel amounts grow with it
// past the default 14px stroke of a 1080px canvas.
function roughScale(strokeWidth: number): number {
	"worklet";
	return Math.max(1, strokeWidth / 14);
}

// How far the second ellipse pass strays compared with the first.
const ELLIPSE_SECOND_PASS = 1.25;

function roughEllipseWobble(
	rx: number,
	ry: number,
	strokeWidth: number,
): { radial: number; center: number } {
	"worklet";
	const minR = Math.min(rx, ry);
	const k = roughScale(strokeWidth);
	return {
		radial: Math.min(
			0.032,
			(strokeWidth * 0.28 + 1.4 * k) / Math.max(12 * k, minR),
		),
		center: Math.min(strokeWidth * 0.18 + 0.6 * k, minR * 0.03, 2.5 * k),
	};
}

function isRoughEllipse(shape: ShapeKind, a: number, b: number): boolean {
	"worklet";
	return shape === "ellipse" || (shape === "badge" && Math.abs(a - b) < 0.5);
}

// Conservative pixel margin beyond `shapeBox` that rough overshoots and bows
// can reach, used to bound saved-layer clips cleanly.
export function roughClipMargin(
	shape: ShapeKind,
	halfWidth: number,
	halfHeight: number,
	strokeWidth: number,
): number {
	"worklet";
	const margin = Math.ceil(strokeWidth * 0.75 + 10 * roughScale(strokeWidth));
	const thickness = Math.min(strokeWidth, halfWidth * 2, halfHeight * 2);
	const a = halfWidth - thickness / 2;
	const b = halfHeight - thickness / 2;
	if (!isRoughEllipse(shape, a, b)) return margin;
	// An ellipse also wobbles by a share of its radius, so a large one reaches
	// further. With every point at its widest the smoothed outline gets to
	// 1.017 radii plus 1.19 per unit of wobble, which holds for 12 steps
	// jittered by 0.08 of a step.
	const { radial, center } = roughEllipseWobble(a, b, thickness);
	const bulge = 0.017 + 1.19 * radial * ELLIPSE_SECOND_PASS;
	const reach =
		Math.max(a, b) * bulge +
		center * ELLIPSE_SECOND_PASS +
		roughStrokeWidth(thickness) / 2 -
		thickness / 2;
	return Math.max(margin, Math.ceil(reach));
}

// Worklet helpers are declared above callers (worklets don't hoist functions).
function randUnit(seed: number, slot: number): number {
	"worklet";
	let h = (seed ^ Math.imul(slot + 1, 0x9e3779b1)) | 0;
	h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
	h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
	return (((h ^ (h >>> 16)) >>> 0) / 4294967296) * 2 - 1;
}

function pushRoughSegment(
	ops: RoughOp[],
	x1: number,
	y1: number,
	x2: number,
	y2: number,
	strokeWidth: number,
	seed: number,
	edgeIndex: number,
	passes: number,
): void {
	"worklet";
	const dx = x2 - x1;
	const dy = y2 - y1;
	const len = Math.hypot(dx, dy);
	if (len < 0.01) return;

	const ux = dx / len;
	const uy = dy / len;
	const nx = -uy;
	const ny = ux;

	// Continuous wrt `len` and `strokeWidth` so resizing never jumps or shimmers.
	const k = roughScale(strokeWidth);
	const maxOffset = Math.min(
		strokeWidth * 0.32 + 1.1 * k,
		len * 0.055,
		5.5 * k,
	);
	const maxBow = Math.min(len * 0.022, strokeWidth * 0.45 + 2.2 * k, 6.5 * k);

	for (let pass = 0; pass < passes; pass++) {
		const scale = pass === 0 ? 1 : 1.35;
		const base = edgeIndex * 24 + pass * 10;

		const startAlong = randUnit(seed, base + 0) * maxOffset * 0.45 * scale;
		const startNorm = randUnit(seed, base + 1) * maxOffset * 0.55 * scale;
		const endAlong = randUnit(seed, base + 2) * maxOffset * 0.45 * scale;
		const endNorm = randUnit(seed, base + 3) * maxOffset * 0.55 * scale;

		const sx = x1 + ux * startAlong + nx * startNorm;
		const sy = y1 + uy * startAlong + ny * startNorm;
		const ex = x2 + ux * endAlong + nx * endNorm;
		const ey = y2 + uy * endAlong + ny * endNorm;

		const bow = randUnit(seed, base + 4) * maxBow * scale;
		const t1 = 0.33 + randUnit(seed, base + 5) * 0.07;
		const t2 = 0.67 + randUnit(seed, base + 6) * 0.07;
		const twist = randUnit(seed, base + 7) * maxOffset * 0.3 * scale;

		const cp1x = sx + (ex - sx) * t1 + nx * (bow + twist);
		const cp1y = sy + (ey - sy) * t1 + ny * (bow + twist);
		const cp2x = sx + (ex - sx) * t2 + nx * (bow * 0.9 - twist * 0.8);
		const cp2y = sy + (ey - sy) * t2 + ny * (bow * 0.9 - twist * 0.8);

		ops.push({ op: "move", x: sx, y: sy });
		ops.push({ op: "cubic", cp1x, cp1y, cp2x, cp2y, x: ex, y: ey });
	}
}

function pushRoughQuarterArc(
	ops: RoughOp[],
	cx: number,
	cy: number,
	r: number,
	startAngle: number,
	strokeWidth: number,
	seed: number,
	cornerIndex: number,
	passes: number,
): void {
	"worklet";
	if (r < 0.25) return;
	const endAngle = startAngle + Math.PI / 2;
	const c0 = Math.cos(startAngle);
	const s0 = Math.sin(startAngle);
	const c1 = Math.cos(endAngle);
	const s1 = Math.sin(endAngle);

	const x1 = cx + r * c0;
	const y1 = cy + r * s0;
	const x2 = cx + r * c1;
	const y2 = cy + r * s1;
	// Unit tangents at start and end of a +90deg arc.
	const t1x = -s0;
	const t1y = c0;
	const t2x = -s1;
	const t2y = c1;

	const k = roughScale(strokeWidth);
	const maxJitter = Math.min(r * 0.09, strokeWidth * 0.25 + 0.9 * k, 3.2 * k);
	const handle = r * CIRCLE_KAPPA;

	for (let pass = 0; pass < passes; pass++) {
		const scale = pass === 0 ? 1 : 1.3;
		const base = 200 + cornerIndex * 24 + pass * 10;

		const sx = x1 + randUnit(seed, base + 0) * maxJitter * scale;
		const sy = y1 + randUnit(seed, base + 1) * maxJitter * scale;
		const ex = x2 + randUnit(seed, base + 2) * maxJitter * scale;
		const ey = y2 + randUnit(seed, base + 3) * maxJitter * scale;

		const h1 = handle * (1 + randUnit(seed, base + 4) * 0.08 * scale);
		const h2 = handle * (1 + randUnit(seed, base + 5) * 0.08 * scale);

		const cp1x = sx + t1x * h1 + randUnit(seed, base + 6) * maxJitter * 0.5;
		const cp1y = sy + t1y * h1 + randUnit(seed, base + 7) * maxJitter * 0.5;
		const cp2x = ex - t2x * h2 + randUnit(seed, base + 8) * maxJitter * 0.5;
		const cp2y = ey - t2y * h2 + randUnit(seed, base + 9) * maxJitter * 0.5;

		ops.push({ op: "move", x: sx, y: sy });
		ops.push({ op: "cubic", cp1x, cp1y, cp2x, cp2y, x: ex, y: ey });
	}
}

function pushCatmullRomStroke(
	ops: RoughOp[],
	xs: readonly number[],
	ys: readonly number[],
	closed: boolean,
): void {
	"worklet";
	const n = xs.length;
	if (n < 2) return;
	ops.push({ op: "move", x: xs[0], y: ys[0] });
	const count = closed ? n : n - 1;
	for (let i = 0; i < count; i++) {
		const i0 = closed ? (i - 1 + n) % n : Math.max(0, i - 1);
		const i1 = i;
		const i2 = closed ? (i + 1) % n : i + 1;
		const i3 = closed ? (i + 2) % n : Math.min(n - 1, i + 2);

		const cp1x = xs[i1] + (xs[i2] - xs[i0]) / 6;
		const cp1y = ys[i1] + (ys[i2] - ys[i0]) / 6;
		const cp2x = xs[i2] - (xs[i3] - xs[i1]) / 6;
		const cp2y = ys[i2] - (ys[i3] - ys[i1]) / 6;

		ops.push({ op: "cubic", cp1x, cp1y, cp2x, cp2y, x: xs[i2], y: ys[i2] });
	}
	if (closed) ops.push({ op: "close" });
}

function pushRoughEllipse(
	ops: RoughOp[],
	rx: number,
	ry: number,
	strokeWidth: number,
	seed: number,
): void {
	"worklet";
	if (rx < 0.25 || ry < 0.25) return;
	const { radial, center } = roughEllipseWobble(rx, ry, strokeWidth);
	const stepAngle = (Math.PI * 2) / ELLIPSE_STEPS;

	for (let pass = 0; pass < 2; pass++) {
		const scale = pass === 0 ? 1 : ELLIPSE_SECOND_PASS;
		const base = 400 + pass * 64;
		const startAngle =
			randUnit(seed, base) * 0.3 + (pass === 1 ? Math.PI * 0.45 : 0);
		const cx = randUnit(seed, base + 1) * center * scale;
		const cy = randUnit(seed, base + 2) * center * scale;
		// Overlap slightly past 2*pi like a hand-drawn circle whose ends cross.
		const pointCount = pass === 0 ? ELLIPSE_STEPS + 3 : ELLIPSE_STEPS + 2;
		const xs: number[] = [];
		const ys: number[] = [];
		for (let i = 0; i < pointCount; i++) {
			const angle =
				startAngle +
				i * stepAngle +
				randUnit(seed, base + 4 + i * 2) * stepAngle * 0.08 * scale;
			const wobble = 1 + randUnit(seed, base + 5 + i * 2) * radial * scale;
			xs.push(cx + rx * wobble * Math.cos(angle));
			ys.push(cy + ry * wobble * Math.sin(angle));
		}
		pushCatmullRomStroke(ops, xs, ys, false);
	}
}

/**
 * Generates rough double-pass strokes along a flat `[x0, y0, x1, y1, ...]`
 * polyline or closed polygon. Shared primitive for rectangles, triangles,
 * diamonds, polygons, stars, and elbow arrows.
 */
export function roughPolygonOps(
	points: readonly number[],
	closed: boolean,
	strokeWidth: number,
	seed: number,
): RoughOp[] {
	"worklet";
	const ops: RoughOp[] = [];
	const count = Math.floor(points.length / 2);
	if (count < 2) return ops;
	const edges = closed ? count : count - 1;
	for (let i = 0; i < edges; i++) {
		const next = (i + 1) % count;
		pushRoughSegment(
			ops,
			points[i * 2],
			points[i * 2 + 1],
			points[next * 2],
			points[next * 2 + 1],
			strokeWidth,
			seed,
			i,
			2,
		);
	}
	return ops;
}

function pushRoughCubicArc(
	ops: RoughOp[],
	x1: number,
	y1: number,
	cp1x: number,
	cp1y: number,
	cp2x: number,
	cp2y: number,
	x2: number,
	y2: number,
	strokeWidth: number,
	seed: number,
	cornerIndex: number,
	passes: number,
): void {
	"worklet";
	const chord = Math.hypot(x2 - x1, y2 - y1);
	if (chord < 0.25) return;
	const k = roughScale(strokeWidth);
	const maxJitter = Math.min(
		chord * 0.07,
		strokeWidth * 0.25 + 0.9 * k,
		3.0 * k,
	);
	for (let pass = 0; pass < passes; pass++) {
		const scale = pass === 0 ? 1 : 1.3;
		const base = 200 + cornerIndex * 24 + pass * 10;
		const sx = x1 + randUnit(seed, base + 0) * maxJitter * scale;
		const sy = y1 + randUnit(seed, base + 1) * maxJitter * scale;
		const ex = x2 + randUnit(seed, base + 2) * maxJitter * scale;
		const ey = y2 + randUnit(seed, base + 3) * maxJitter * scale;
		const c1x = cp1x + randUnit(seed, base + 4) * maxJitter * 0.65 * scale;
		const c1y = cp1y + randUnit(seed, base + 5) * maxJitter * 0.65 * scale;
		const c2x = cp2x + randUnit(seed, base + 6) * maxJitter * 0.65 * scale;
		const c2y = cp2y + randUnit(seed, base + 7) * maxJitter * 0.65 * scale;
		ops.push({ op: "move", x: sx, y: sy });
		ops.push({
			op: "cubic",
			cp1x: c1x,
			cp1y: c1y,
			cp2x: c2x,
			cp2y: c2y,
			x: ex,
			y: ey,
		});
	}
}

function pushRoughTip(
	ops: RoughOp[],
	tip: LineTip,
	tipX: number,
	tipY: number,
	u: Point,
	strokeWidth: number,
	metrics: LineTipMetrics,
	seed: number,
	slotBase: number,
): void {
	"worklet";
	if (tip === "none") return;
	const nx = -u.y;
	const ny = u.x;
	const px = (lx: number, ly: number) => tipX + lx * u.x + ly * nx;
	const py = (lx: number, ly: number) => tipY + lx * u.y + ly * ny;
	const reach = strokeWidth / 2;

	if (tip === "arrow") {
		if (metrics.length <= 0.01 || metrics.halfWidth <= 0.01) return;
		const tipInset = Math.min(metrics.length * 0.15, reach * 0.35);
		const tx = px(-tipInset, 0);
		const ty = py(-tipInset, 0);
		const b1x = px(-metrics.length, -metrics.halfWidth);
		const b1y = py(-metrics.length, -metrics.halfWidth);
		const b2x = px(-metrics.length, metrics.halfWidth);
		const b2y = py(-metrics.length, metrics.halfWidth);
		pushRoughSegment(ops, b1x, b1y, tx, ty, strokeWidth, seed, slotBase + 0, 2);
		pushRoughSegment(ops, b2x, b2y, tx, ty, strokeWidth, seed, slotBase + 1, 2);
		pushRoughSegment(
			ops,
			b1x,
			b1y,
			b2x,
			b2y,
			strokeWidth,
			seed,
			slotBase + 2,
			1,
		);
		return;
	}

	if (tip === "chevron") {
		if (metrics.length <= 0.01 || metrics.halfWidth <= 0.01) return;
		const tx = px(-reach, 0);
		const ty = py(-reach, 0);
		const bx = -reach - metrics.length;
		pushRoughSegment(
			ops,
			px(bx, -metrics.halfWidth),
			py(bx, -metrics.halfWidth),
			tx,
			ty,
			strokeWidth,
			seed,
			slotBase + 0,
			2,
		);
		pushRoughSegment(
			ops,
			px(bx, metrics.halfWidth),
			py(bx, metrics.halfWidth),
			tx,
			ty,
			strokeWidth,
			seed,
			slotBase + 1,
			2,
		);
		return;
	}

	if (tip === "dot") {
		const r = metrics.halfWidth;
		if (r <= 0.25) return;
		const cx = px(-r, 0);
		const cy = py(-r, 0);
		const steps = 8;
		const stepAngle = (Math.PI * 2) / steps;
		const k = roughScale(strokeWidth);
		const radialWobble = Math.min(
			0.08,
			(strokeWidth * 0.2 + 0.8 * k) / Math.max(6 * k, r),
		);
		for (let pass = 0; pass < 2; pass++) {
			const scale = pass === 0 ? 1 : 1.25;
			const base = 700 + slotBase * 32 + pass * 24;
			const startAngle = randUnit(seed, base) * 0.4 + pass * 1.1;
			const xs: number[] = [];
			const ys: number[] = [];
			for (let i = 0; i < steps + 2; i++) {
				const angle = startAngle + i * stepAngle;
				const wobble = 1 + randUnit(seed, base + 2 + i) * radialWobble * scale;
				xs.push(cx + r * wobble * Math.cos(angle));
				ys.push(cy + r * wobble * Math.sin(angle));
			}
			pushCatmullRomStroke(ops, xs, ys, false);
		}
		return;
	}

	// "bar"
	if (metrics.halfWidth <= 0.01) return;
	pushRoughSegment(
		ops,
		px(-reach, -metrics.halfWidth),
		py(-reach, -metrics.halfWidth),
		px(-reach, metrics.halfWidth),
		py(-reach, metrics.halfWidth),
		strokeWidth,
		seed,
		slotBase + 0,
		2,
	);
}

/**
 * Generates deterministic hand-drawn stroke ops for any shape kind centered
 * on its origin.
 */
export function roughShapeStrokeOps(
	shape: ShapeKind,
	halfWidth: number,
	halfHeight: number,
	strokeWidth: number,
	cornerRadius: number,
	seed: number,
	params: ShapeParams | null | undefined,
	frame: LineFrame,
): RoughOp[] {
	"worklet";
	if (isLineShape(shape)) {
		const ops: RoughOp[] = [];
		const reach = strokeWidth / 2;
		if (isLegacyStraightLine(shape, params)) {
			const startX = Math.min(0, -halfWidth + reach);
			if (shape === "line") {
				const endX = Math.max(0, halfWidth - reach);
				pushRoughSegment(ops, startX, 0, endX, 0, strokeWidth, seed, 0, 2);
				return ops;
			}
			const head = arrowHead(strokeWidth, halfWidth * 2);
			const base = halfWidth - head.length;
			const tipX = Math.max(base, halfWidth - reach * 0.35);
			const shaftStart = Math.min(tipX, startX);
			pushRoughSegment(ops, shaftStart, 0, tipX, 0, strokeWidth, seed, 0, 2);
			pushRoughSegment(
				ops,
				base,
				-head.halfWidth,
				tipX,
				0,
				strokeWidth,
				seed,
				1,
				2,
			);
			pushRoughSegment(
				ops,
				base,
				head.halfWidth,
				tipX,
				0,
				strokeWidth,
				seed,
				2,
				2,
			);
			return ops;
		}

		const geo = lineEndGeometry(shape, halfWidth, strokeWidth, params, frame);
		const shaft = lineShaftOps(
			shape,
			halfWidth,
			strokeWidth,
			"dashed",
			params,
			frame,
		);
		let curX = 0;
		let curY = 0;
		let segIdx = 0;
		let arcIdx = 0;
		for (let i = 0; i < shaft.length; i++) {
			const op = shaft[i];
			if (op.op === "move") {
				curX = op.x;
				curY = op.y;
			} else if (op.op === "line") {
				pushRoughSegment(
					ops,
					curX,
					curY,
					op.x,
					op.y,
					strokeWidth,
					seed,
					segIdx++,
					2,
				);
				curX = op.x;
				curY = op.y;
			} else if (op.op === "cubic") {
				pushRoughCubicArc(
					ops,
					curX,
					curY,
					op.cp1x,
					op.cp1y,
					op.cp2x,
					op.cp2y,
					op.x,
					op.y,
					strokeWidth,
					seed,
					arcIdx++,
					2,
				);
				curX = op.x;
				curY = op.y;
			}
		}
		pushRoughTip(
			ops,
			geo.startTip,
			-halfWidth,
			0,
			geo.startTangent,
			strokeWidth,
			geo.startMetrics,
			seed,
			10,
		);
		pushRoughTip(
			ops,
			geo.endTip,
			halfWidth,
			0,
			geo.endTangent,
			strokeWidth,
			geo.endMetrics,
			seed,
			14,
		);
		return ops;
	}

	const thickness = Math.min(strokeWidth, halfWidth * 2, halfHeight * 2);
	const a = Math.max(0, halfWidth - thickness / 2);
	const b = Math.max(0, halfHeight - thickness / 2);
	if (a < 0.25 || b < 0.25) return [];

	if (isRoughEllipse(shape, a, b)) {
		const ops: RoughOp[] = [];
		pushRoughEllipse(ops, a, b, thickness, seed);
		return ops;
	}

	const r =
		shape === "badge"
			? Math.min(a, b)
			: Math.max(
					0,
					clampedCornerRadius(halfWidth, halfHeight, cornerRadius) -
						thickness / 2,
				);
	if (shape === "callout") {
		const tail = calloutTail(halfWidth, halfHeight, params);
		const contour = calloutPathOps(a, b, r, tail);
		const ops: RoughOp[] = [];
		let curX = 0;
		let curY = 0;
		let startX = 0;
		let startY = 0;
		let segIdx = 0;
		let arcIdx = 0;
		for (let i = 0; i < contour.length; i++) {
			const op = contour[i];
			if (op.op === "move") {
				curX = op.x;
				curY = op.y;
				startX = op.x;
				startY = op.y;
			} else if (op.op === "line") {
				pushRoughSegment(
					ops,
					curX,
					curY,
					op.x,
					op.y,
					thickness,
					seed,
					segIdx++,
					2,
				);
				curX = op.x;
				curY = op.y;
			} else if (op.op === "cubic") {
				pushRoughCubicArc(
					ops,
					curX,
					curY,
					op.cp1x,
					op.cp1y,
					op.cp2x,
					op.cp2y,
					op.x,
					op.y,
					thickness,
					seed,
					arcIdx++,
					2,
				);
				curX = op.x;
				curY = op.y;
			} else if (Math.hypot(startX - curX, startY - curY) > 0.25) {
				pushRoughSegment(
					ops,
					curX,
					curY,
					startX,
					startY,
					thickness,
					seed,
					segIdx++,
					2,
				);
			}
		}
		return ops;
	}
	if (isPolygonShape(shape)) {
		const verts = shapeVertices(shape, a, b, params);
		if (r < 0.5) {
			return roughPolygonOps(verts, true, thickness, seed);
		}
		const count = Math.floor(verts.length / 2);
		if (count < 3) return [];
		const fillets = [];
		for (let i = 0; i < count; i++) {
			const prev = (i - 1 + count) % count;
			const next = (i + 1) % count;
			fillets.push(
				cornerFilletAt(
					verts[prev * 2],
					verts[prev * 2 + 1],
					verts[i * 2],
					verts[i * 2 + 1],
					verts[next * 2],
					verts[next * 2 + 1],
					r,
				),
			);
		}
		const ops: RoughOp[] = [];
		for (let i = 0; i < count; i++) {
			const curr = fillets[i];
			const next = fillets[(i + 1) % count];
			if (curr.rounded) {
				pushRoughCubicArc(
					ops,
					curr.inX,
					curr.inY,
					curr.cp1x,
					curr.cp1y,
					curr.cp2x,
					curr.cp2y,
					curr.outX,
					curr.outY,
					thickness,
					seed,
					i,
					2,
				);
			}
			pushRoughSegment(
				ops,
				curr.outX,
				curr.outY,
				next.inX,
				next.inY,
				thickness,
				seed,
				i,
				2,
			);
		}
		return ops;
	}

	if (r < 0.5) {
		return roughPolygonOps([-a, -b, a, -b, a, b, -a, b], true, thickness, seed);
	}

	const ops: RoughOp[] = [];
	const cr = Math.min(r, a, b);
	// Four shortened sides + four quarter-circle arcs.
	pushRoughSegment(ops, -a + cr, -b, a - cr, -b, thickness, seed, 0, 2);
	pushRoughQuarterArc(
		ops,
		a - cr,
		-b + cr,
		cr,
		-Math.PI / 2,
		thickness,
		seed,
		0,
		2,
	);
	pushRoughSegment(ops, a, -b + cr, a, b - cr, thickness, seed, 1, 2);
	pushRoughQuarterArc(ops, a - cr, b - cr, cr, 0, thickness, seed, 1, 2);
	pushRoughSegment(ops, a - cr, b, -a + cr, b, thickness, seed, 2, 2);
	pushRoughQuarterArc(
		ops,
		-a + cr,
		b - cr,
		cr,
		Math.PI / 2,
		thickness,
		seed,
		2,
		2,
	);
	pushRoughSegment(ops, -a, b - cr, -a, -b + cr, thickness, seed, 3, 2);
	pushRoughQuarterArc(
		ops,
		-a + cr,
		-b + cr,
		cr,
		Math.PI,
		thickness,
		seed,
		3,
		2,
	);
	return ops;
}

function pushBowedEdge(
	ops: RoughOp[],
	x1: number,
	y1: number,
	x2: number,
	y2: number,
	maxBow: number,
	seed: number,
	edgeIndex: number,
): void {
	"worklet";
	const dx = x2 - x1;
	const dy = y2 - y1;
	const len = Math.hypot(dx, dy);
	if (len < 0.01) {
		ops.push({ op: "line", x: x2, y: y2 });
		return;
	}
	const nx = -dy / len;
	const ny = dx / len;
	const bow = randUnit(seed, edgeIndex * 24 + 4) * Math.min(len * 0.02, maxBow);
	const cp1x = x1 + dx * 0.33 + nx * bow;
	const cp1y = y1 + dy * 0.33 + ny * bow;
	const cp2x = x1 + dx * 0.67 + nx * bow * 0.9;
	const cp2y = y1 + dy * 0.67 + ny * bow * 0.9;
	ops.push({ op: "cubic", cp1x, cp1y, cp2x, cp2y, x: x2, y: y2 });
}

/**
 * Generates a single closed, subtly organic contour for filled/tinted rough
 * box shapes so the fill edge harmonizes with the hand-drawn stroke.
 */
export function roughShapeFillOps(
	shape: BoxShapeKind,
	halfWidth: number,
	halfHeight: number,
	cornerRadius: number,
	inset: number,
	strokeWidth: number,
	seed: number,
	params?: ShapeParams | null,
): RoughOp[] {
	"worklet";
	const hw = halfWidth - inset;
	const hh = halfHeight - inset;
	if (hw < 0.25 || hh < 0.25) return [];
	// The stroke wobbles by its width clamped to the box, and the fill follows it.
	const k = roughScale(Math.min(strokeWidth, halfWidth * 2, halfHeight * 2));

	if (shape === "ellipse" || (shape === "badge" && Math.abs(hw - hh) < 0.5)) {
		const minR = Math.min(hw, hh);
		const radialWobble = Math.min(0.024, (1.8 * k) / Math.max(12 * k, minR));
		const startAngle = randUnit(seed, 400) * 0.3;
		const stepAngle = (Math.PI * 2) / ELLIPSE_STEPS;
		const xs: number[] = [];
		const ys: number[] = [];
		for (let i = 0; i < ELLIPSE_STEPS; i++) {
			const angle = startAngle + i * stepAngle;
			const wobble = 1 + randUnit(seed, 405 + i * 2) * radialWobble;
			xs.push(hw * wobble * Math.cos(angle));
			ys.push(hh * wobble * Math.sin(angle));
		}
		const ops: RoughOp[] = [];
		pushCatmullRomStroke(ops, xs, ys, true);
		return ops;
	}

	const r =
		shape === "badge"
			? Math.min(hw, hh)
			: Math.min(
					Math.max(
						0,
						clampedCornerRadius(halfWidth, halfHeight, cornerRadius) - inset,
					),
					hw,
					hh,
				);
	const maxBow = Math.min(Math.min(hw, hh) * 0.03, 3.5 * k);
	const ops: RoughOp[] = [];

	if (shape === "callout") {
		const tail = calloutTail(halfWidth, halfHeight, params);
		const contour = calloutPathOps(hw, hh, r, tail);
		let curX = 0;
		let curY = 0;
		let segIdx = 0;
		for (let i = 0; i < contour.length; i++) {
			const op = contour[i];
			if (op.op === "move") {
				curX = op.x;
				curY = op.y;
				ops.push(op);
			} else if (op.op === "line") {
				pushBowedEdge(ops, curX, curY, op.x, op.y, maxBow, seed, segIdx++);
				curX = op.x;
				curY = op.y;
			} else if (op.op === "cubic") {
				ops.push(op);
				curX = op.x;
				curY = op.y;
			} else {
				ops.push(op);
			}
		}
		return ops;
	}

	if (isPolygonShape(shape)) {
		const verts = shapeVertices(shape, hw, hh, params);
		const count = Math.floor(verts.length / 2);
		if (count < 3) return [];
		if (r < 0.5) {
			const j = Math.min(Math.min(hw, hh) * 0.02, 2.2 * k);
			const jx: number[] = [];
			const jy: number[] = [];
			for (let i = 0; i < count; i++) {
				jx.push(verts[i * 2] + randUnit(seed, 600 + i * 2) * j);
				jy.push(verts[i * 2 + 1] + randUnit(seed, 601 + i * 2) * j);
			}
			ops.push({ op: "move", x: jx[0], y: jy[0] });
			for (let i = 0; i < count; i++) {
				const next = (i + 1) % count;
				pushBowedEdge(ops, jx[i], jy[i], jx[next], jy[next], maxBow, seed, i);
			}
			ops.push({ op: "close" });
			return ops;
		}
		const fillets = [];
		for (let i = 0; i < count; i++) {
			const prev = (i - 1 + count) % count;
			const next = (i + 1) % count;
			fillets.push(
				cornerFilletAt(
					verts[prev * 2],
					verts[prev * 2 + 1],
					verts[i * 2],
					verts[i * 2 + 1],
					verts[next * 2],
					verts[next * 2 + 1],
					r,
				),
			);
		}
		ops.push({ op: "move", x: fillets[0].inX, y: fillets[0].inY });
		for (let i = 0; i < count; i++) {
			const curr = fillets[i];
			const next = fillets[(i + 1) % count];
			if (curr.rounded) {
				ops.push({
					op: "cubic",
					cp1x: curr.cp1x,
					cp1y: curr.cp1y,
					cp2x: curr.cp2x,
					cp2y: curr.cp2y,
					x: curr.outX,
					y: curr.outY,
				});
			}
			pushBowedEdge(
				ops,
				curr.outX,
				curr.outY,
				next.inX,
				next.inY,
				maxBow,
				seed,
				i,
			);
		}
		ops.push({ op: "close" });
		return ops;
	}

	if (r < 0.5) {
		const j = Math.min(Math.min(hw, hh) * 0.02, 2.2 * k);
		const x0 = -hw + randUnit(seed, 600) * j;
		const y0 = -hh + randUnit(seed, 601) * j;
		const x1 = hw + randUnit(seed, 602) * j;
		const y1 = -hh + randUnit(seed, 603) * j;
		const x2 = hw + randUnit(seed, 604) * j;
		const y2 = hh + randUnit(seed, 605) * j;
		const x3 = -hw + randUnit(seed, 606) * j;
		const y3 = hh + randUnit(seed, 607) * j;
		ops.push({ op: "move", x: x0, y: y0 });
		pushBowedEdge(ops, x0, y0, x1, y1, maxBow, seed, 0);
		pushBowedEdge(ops, x1, y1, x2, y2, maxBow, seed, 1);
		pushBowedEdge(ops, x2, y2, x3, y3, maxBow, seed, 2);
		pushBowedEdge(ops, x3, y3, x0, y0, maxBow, seed, 3);
		ops.push({ op: "close" });
		return ops;
	}

	const h = r * CIRCLE_KAPPA;
	ops.push({ op: "move", x: -hw + r, y: -hh });
	pushBowedEdge(ops, -hw + r, -hh, hw - r, -hh, maxBow, seed, 0);
	ops.push({
		op: "cubic",
		cp1x: hw - r + h,
		cp1y: -hh,
		cp2x: hw,
		cp2y: -hh + r - h,
		x: hw,
		y: -hh + r,
	});
	pushBowedEdge(ops, hw, -hh + r, hw, hh - r, maxBow, seed, 1);
	ops.push({
		op: "cubic",
		cp1x: hw,
		cp1y: hh - r + h,
		cp2x: hw - r + h,
		cp2y: hh,
		x: hw - r,
		y: hh,
	});
	pushBowedEdge(ops, hw - r, hh, -hw + r, hh, maxBow, seed, 2);
	ops.push({
		op: "cubic",
		cp1x: -hw + r - h,
		cp1y: hh,
		cp2x: -hw,
		cp2y: hh - r + h,
		x: -hw,
		y: hh - r,
	});
	pushBowedEdge(ops, -hw, hh - r, -hw, -hh + r, maxBow, seed, 3);
	ops.push({
		op: "cubic",
		cp1x: -hw,
		cp1y: -hh + r - h,
		cp2x: -hw + r - h,
		cp2y: -hh,
		x: -hw + r,
		y: -hh,
	});
	ops.push({ op: "close" });
	return ops;
}
