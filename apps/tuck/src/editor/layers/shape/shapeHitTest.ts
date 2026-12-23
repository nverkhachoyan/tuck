import { cosSin, type Point } from "../../document/geometry";
import {
	hitTestDrawing,
	type MaskStroke,
	segmentDistanceSquared,
	segmentsNear,
} from "../strokes";
import { lineFrame } from "./elbowRoute";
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
	isLine,
	isPolygonShape,
	type LineTip,
	type ShapeLayer,
	type ShapeParams,
	shapeHasLabel,
	shapeLabelFontSize,
	supportsCornerRadius,
} from "./shape";
import {
	calloutPathOps,
	ELLIPSE_SEGMENTS,
	estimateLineLabelPill,
	isFilledShape,
	outlineThickness,
	type PathOp,
	roundedPolygonOps,
	shapeBox,
	shapeLabelBox,
	shapeLabelTurn,
	shapeVertices,
} from "./shapeGeometry";

// Segments per corner arc when sampling rounded shapes for outline/hit testing.
const CORNER_SEGMENTS = 6;
// Segments sampled along a curved line for hit testing, marquee, and eraser.
const CURVE_SEGMENTS = 24;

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
	segmentsPerCorner?: number,
): number[] {
	"worklet";
	const cornerSegments = segmentsPerCorner ?? CORNER_SEGMENTS;
	if (shape === "callout") {
		const tail = calloutTail(halfWidth, halfHeight, params);
		return samplePathOps(
			calloutPathOps(halfWidth, halfHeight, cornerRadius, tail),
			cornerSegments,
		);
	}
	const verts = shapeVertices(shape, halfWidth, halfHeight, params);
	if (verts.length < 6 || cornerRadius <= 0.25) return verts;
	return samplePathOps(roundedPolygonOps(verts, cornerRadius), cornerSegments);
}

/** Even-odd point-in-polygon (supports concave stars), with optional edge `padding`. */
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

// Along the middle of a line label's pill, turned with it.
function lineLabelStroke(layer: ShapeLayer): MaskStroke | null {
	const pill = estimateLineLabelPill(layer);
	if (!pill) return null;
	const middle = { x: pill.x + pill.width / 2, y: pill.y + pill.height / 2 };
	const start = pill.x + pill.height / 2;
	const end = Math.max(start, pill.x + pill.width - pill.height / 2);
	const turn = shapeLabelTurn(layer.shape, layer, lineFrame(layer));
	const { cos, sin } = cosSin(turn);
	const turned = (x: number) =>
		turn === 0
			? [x, middle.y]
			: [middle.x + (x - middle.x) * cos, middle.y + (x - middle.x) * sin];
	return {
		type: "pen",
		width: pill.height,
		points: [...turned(start), ...turned(end)],
	};
}

function outlineStrokes(layer: ShapeLayer): MaskStroke[] {
	const box = shapeBox(layer);
	const { strokeWidth } = layer;
	if (isLine(layer)) {
		const labelStroke = lineLabelStroke(layer);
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
		const frame = lineFrame(layer);
		const geo = lineEndGeometry(
			layer.shape,
			halfLen,
			strokeWidth,
			layer,
			frame,
		);
		const shaftOps = lineShaftOps(
			layer.shape,
			halfLen,
			strokeWidth,
			"solid",
			layer,
			frame,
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
