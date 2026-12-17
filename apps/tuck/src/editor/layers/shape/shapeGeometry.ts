import type { Box, Point } from "../../document/geometry";
import {
	hitTestDrawing,
	type MaskStroke,
	segmentDistanceSquared,
	segmentsNear,
} from "../strokes";
import {
	type BoxShape,
	type BoxShapeKind,
	clampedCornerRadius,
	isLine,
	isPolygonShape,
	type LineShapeKind,
	type ShapeLayer,
	type ShapeParams,
	type ShapeStrokeStyle,
	shapeFillMode,
	shapeInnerRatio,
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
// Straight sides around an ellipse, for hit testing: enough that a tap near
// its curve is near one of them.
const ELLIPSE_SEGMENTS = 48;
// Segments per corner arc when sampling rounded shapes for outline/hit testing.
const CORNER_SEGMENTS = 6;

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

/** The box a shape covers in its own space, centered on its origin. */
export function shapeBox(layer: ShapeLayer): Box {
	return isLine(layer)
		? {
				halfWidth: layer.length / 2,
				halfHeight: lineReach(layer.shape, layer.strokeWidth),
			}
		: { halfWidth: layer.width / 2, halfHeight: layer.height / 2 };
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

/**
 * Samples a closed polygon (optionally with rounded corners) into flat
 * `[x0, y0, ...]` contour points for outline hit-testing and point-in-polygon checks.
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
	const verts = shapeVertices(shape, halfWidth, halfHeight, params);
	if (verts.length < 6 || cornerRadius <= 0.25) return verts;
	const ops = roundedPolygonOps(verts, cornerRadius);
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
			if (Math.hypot(op.x - curX, op.y - curY) > 0.05) {
				out.push(op.x, op.y);
			}
			curX = op.x;
			curY = op.y;
		} else if (op.op === "cubic") {
			const x0 = curX;
			const y0 = curY;
			for (let s = 1; s <= segmentsPerCorner; s++) {
				const t = s / segmentsPerCorner;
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
 * diamond, polygon, or star).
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
	const r = clampedCornerRadius(halfWidth, halfHeight, cornerRadius);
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

function outlineStrokes(layer: ShapeLayer): MaskStroke[] {
	const box = shapeBox(layer);
	const { strokeWidth } = layer;
	if (isLine(layer)) {
		const end = Math.max(0, box.halfWidth - strokeWidth / 2);
		const line: MaskStroke = {
			type: "pen",
			width: strokeWidth,
			points: [-end, 0, end, 0],
		};
		if (layer.shape === "line") return [line];
		const head = arrowHead(strokeWidth, layer.length);
		const tip = box.halfWidth;
		return [
			line,
			{
				type: "pen",
				width: head.halfWidth * 2,
				points: [tip - head.length, 0, tip, 0],
			},
		];
	}
	const thickness = outlineThickness(box, strokeWidth);
	const a = box.halfWidth - thickness / 2;
	const b = box.halfHeight - thickness / 2;
	const points: number[] = [];
	if (layer.shape === "rectangle") {
		const r = clampedCornerRadius(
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
	return [{ type: "pen", width: thickness, points }];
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
