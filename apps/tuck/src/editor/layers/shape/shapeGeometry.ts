import {
	type Box,
	boundingBox,
	type Point,
	type Rect,
	type Transform,
	toDocumentSpace,
} from "../../document/geometry";
import { elbowRouteInLayer, type LineFrame, lineFrame } from "./elbowRoute";
import { lineBounds } from "./lineGeometry";
import {
	type BoxShape,
	type BoxShapeKind,
	type CalloutTail,
	calloutTail,
	isLine,
	isLineShape,
	type LineParams,
	lineBend,
	lineRouting,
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

// Circle cubic Bezier tangent factor: 4/3 * tan(pi/8).
const CIRCLE_KAPPA = 0.55228475;
// Straight sides around an ellipse, for hit testing: enough that a tap near
// its curve is near one of them.
export const ELLIPSE_SEGMENTS = 48;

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

// Clamps tangent distance to half the shorter adjacent edge so adjacent fillets
// never overlap on sharp stars or thin triangles.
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
 * Single closed CW contour combining a rounded-rect bubble with its tail tip
 * so strokes run continuously with no internal seam.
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
 * Asymmetric layer-space bounds covering bubble, tail tip, and stroke reach so
 * saved-layer clips never truncate the tail at any opacity.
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
		? lineBounds(
				layer.shape,
				layer.length / 2,
				layer.strokeWidth,
				layer,
				lineFrame(layer),
			)
		: { halfWidth: layer.width / 2, halfHeight: layer.height / 2 };
}

/** Where a line's label sits, in layer space: on its shaft, halfway or on an elbow's middle run. */
export function lineMidpoint(
	halfLength: number,
	strokeWidth: number,
	params: LineParams | null | undefined,
	frame: LineFrame,
): Point {
	"worklet";
	const routing = lineRouting(params);
	if (routing === "straight") return { x: 0, y: 0 };
	const bend = lineBend(params);
	if (routing === "elbow") {
		return elbowRouteInLayer(halfLength, strokeWidth, bend, frame).middle;
	}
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
 * The angle a shape's label turns about its middle, in layer space. An elbow's
 * undoes the line's own, so it reads level on the canvas; every other label
 * follows its layer.
 */
export function shapeLabelTurn(
	shape: ShapeKind,
	params: ShapeParams | null | undefined,
	frame: LineFrame,
): number {
	"worklet";
	// Subtracted from 0 so a level line turns by 0, not -0.
	return isLineShape(shape) && lineRouting(params as LineParams) === "elbow"
		? 0 - frame.rotation
		: 0;
}

/** The upright box around `rect` once it turns by `turn` about its middle. */
export function turnedRect(rect: Rect, turn: number): Rect {
	"worklet";
	if (turn === 0) return rect;
	const { halfWidth, halfHeight } = boundingBox(
		{ x: 0, y: 0, rotation: turn, scaleX: 1, scaleY: 1 },
		{ halfWidth: rect.width / 2, halfHeight: rect.height / 2 },
	);
	return {
		x: rect.x + rect.width / 2 - halfWidth,
		y: rect.y + rect.height / 2 - halfHeight,
		width: halfWidth * 2,
		height: halfHeight * 2,
	};
}

/** Safe interior text rect (layer-local space) for a shape geometry. */
export function shapeLabelBoxFor(
	shape: ShapeKind,
	halfWidth: number,
	halfHeight: number,
	strokeWidth: number,
	params: ShapeParams | null | undefined,
	frame: LineFrame,
): Rect {
	"worklet";
	if (isLineShape(shape)) {
		const mid = lineMidpoint(halfWidth, strokeWidth, params, frame);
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

export function shapeLabelBox(layer: ShapeLayer): Rect {
	"worklet";
	if (isLine(layer)) {
		return shapeLabelBoxFor(
			layer.shape,
			layer.length / 2,
			layer.strokeWidth / 2,
			layer.strokeWidth,
			layer,
			lineFrame(layer),
		);
	}
	return shapeLabelBoxFor(
		layer.shape,
		layer.width / 2,
		layer.height / 2,
		layer.strokeWidth,
		layer,
		lineFrame(layer),
	);
}

/**
 * Where the space a shape's label is laid out in lands on the canvas: the
 * layer's own, turned about the label's middle by `shapeLabelTurn`.
 */
export function shapeLabelTransform(layer: ShapeLayer): Transform {
	const turn = shapeLabelTurn(layer.shape, layer, lineFrame(layer));
	const { transform } = layer;
	if (turn === 0) return transform;
	const box = shapeLabelBox(layer);
	const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
	// Lines scale evenly, so turning before or after the scale is the same.
	const turned = { ...transform, rotation: transform.rotation + turn };
	const from = toDocumentSpace(turned, middle);
	const to = toDocumentSpace(transform, middle);
	return {
		...turned,
		x: transform.x + to.x - from.x,
		y: transform.y + to.y - from.y,
	};
}

// Conservative estimate for a line/arrow label pill (plain TS, no Skia) used for
// visual bounds, marquee intersection, and hit-test coverage. It's in the
// label's own space, which an elbow turns about the pill's middle.
export function estimateLineLabelPill(layer: ShapeLayer): Rect | null {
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
	const mid = lineMidpoint(
		layer.length / 2,
		layer.strokeWidth,
		layer,
		lineFrame(layer),
	);
	return { x: mid.x - w / 2, y: mid.y - h / 2, width: w, height: h };
}

/**
 * Symmetric layer-space bounds including callout tails and line label pills
 * (resize handles stay on `shapeBox`).
 */
export function shapeVisualBox(layer: ShapeLayer): Box {
	"worklet";
	const box = shapeBox(layer);
	if (isLine(layer)) {
		const level = estimateLineLabelPill(layer);
		if (!level) return box;
		const pill = turnedRect(
			level,
			shapeLabelTurn(layer.shape, layer, lineFrame(layer)),
		);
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
