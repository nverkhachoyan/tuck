import type { Box, Point } from "../../document/geometry";
import { hitTestDrawing, type MaskStroke, segmentsNear } from "../strokes";
import {
	type BoxShape,
	type BoxShapeKind,
	clampedCornerRadius,
	isLine,
	type LineShapeKind,
	type ShapeLayer,
	type ShapeStrokeStyle,
	shapeFillMode,
} from "./shape";

// An arrow's head, in its line's thickness: how far back from the tip it
// runs, and how far it spreads to each side at its base.
const ARROW_HEAD_LENGTH = 4.5;
const ARROW_HEAD_SPREAD = 2.5;
// Straight sides around an ellipse, for hit testing: enough that a tap near
// its curve is near one of them.
const ELLIPSE_SEGMENTS = 48;
// Segments per quarter-circle corner when approximating a rounded rectangle's outline.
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
 * Whether a layer-space `point` lies inside or within `padding` of a box
 * shape's exact silhouette (rectangle, rounded rectangle, or ellipse).
 */
export function pointInBoxShape(
	shape: BoxShapeKind,
	halfWidth: number,
	halfHeight: number,
	cornerRadius: number,
	point: Point,
	padding = 0,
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
		const cornerRadius =
			layer.shape === "rectangle" ? (layer.cornerRadius ?? 0) : 0;
		return segmentsNear(points, layer.transform, reach, (point) =>
			pointInBoxShape(
				layer.shape,
				halfWidth,
				halfHeight,
				cornerRadius,
				point,
				reach,
			),
		);
	}
	const outline = { strokes: shapeOutline(layer) };
	return segmentsNear(points, layer.transform, reach, (point) =>
		hitTestDrawing(outline, point, reach),
	);
}
