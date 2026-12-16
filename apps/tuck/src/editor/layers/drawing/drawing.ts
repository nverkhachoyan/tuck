import { isFields } from "../../document/values.ts";
import {
	createLayerId,
	identityTransform,
	type LayerBase,
	nearestSize,
} from "../base.ts";
import {
	boxesOverlap,
	drawingBox,
	type Extent,
	isMaskStroke,
	lineBox,
	nearLine,
	pointInBox,
	recenterDrawing,
	segmentsNear,
} from "../strokes.ts";

// `marker` is the highlighter, and `ink` the see-through marker.
const penTips = ["marker", "ink", "neon"] as const;
export type PenTip = (typeof penTips)[number];

// Pen's quick-pick widths for each tip (`pen` is the round pen), as shares of
// the canvas's shorter side.
export const PEN_SIZES: Record<"pen" | PenTip, number[]> = {
	pen: [0.005, 0.01, 0.02, 0.035, 0.06],
	marker: [0.015, 0.025, 0.04, 0.06, 0.09],
	ink: [0.015, 0.025, 0.04, 0.06, 0.09],
	neon: [0.012, 0.022, 0.038, 0.06, 0.09],
};

export const penEnds = ["square", "rounded", "round"] as const;
export type PenEnds = (typeof penEnds)[number];

// Strokes saved before `ends` and `opacity` existed have neither: their ends
// are square, and their opacity is the tip's own.
export type Brush =
	| {
			type: "pen";
			color: string;
			width: number;
			tip?: PenTip;
			ends?: PenEnds;
			opacity?: number;
	  }
	| { type: "eraser"; width: number };

export type PenBrush = Extract<Brush, { type: "pen" }>;

// Flattened x, y pairs to keep saved projects compact.
// `widths` are whole percents of the stroke's width, one for each point, and read
// through `strokeWidths`.
export type Stroke = Brush & { points: number[]; widths?: number[] };

const validWidths = new WeakMap<number[], boolean>();

// Null for an even stroke. A tip other than the pen's ignores its widths but keeps
// them, so changing back restores the line. Bad ones are ignored too, as older
// versions ignore them all.
export function strokeWidths(stroke: Stroke): number[] | null {
	if (stroke.type !== "pen" || stroke.tip !== undefined) return null;
	const { points, widths } = stroke;
	if (!Array.isArray(widths) || widths.length * 2 !== points.length) {
		return null;
	}
	let valid = validWidths.get(widths);
	if (valid === undefined) {
		valid = widths.every(
			(each) => Number.isFinite(each) && each > 0 && each <= 100,
		);
		validWidths.set(widths, valid);
	}
	return valid ? widths : null;
}

// Neon stroke proportions as shares of width, shared by rendering and hit-testing.
export const NEON_GLOW = 0.55;
export const NEON_GLOW_BLUR = 0.16;
export const NEON_TUBE = 0.2;
export const NEON_CORE = 0.08;
export const NEON_CORE_WHITE = 0.75;

// Saved strokes omit default opacity, so changing this restyles existing marker strokes.
export const MARKER_OPACITY = 0.45;

export const MIN_OPACITY = 0.1;

export function strokeSizeIndex(
	stroke: PenBrush,
	scale: number,
	shortSide: number,
): number {
	return nearestSize(
		PEN_SIZES[stroke.tip ?? "pen"],
		(stroke.width * scale) / shortSide,
	);
}

export function tipOpacity(tip: PenTip | undefined): number {
	return tip === "ink" || tip === "marker" ? MARKER_OPACITY : 1;
}

export function hasOpacity(tip: PenTip | undefined): boolean {
	return tip !== "marker";
}

export function hasEnds(tip: PenTip | undefined): boolean {
	return tip === "marker" || tip === "ink";
}

export function strokeEnds(brush: PenBrush): PenEnds {
	if (!hasEnds(brush.tip)) return "round";
	return brush.ends === "rounded" || brush.ends === "round"
		? brush.ends
		: "square";
}

export function strokeOpacity(brush: PenBrush): number {
	const { opacity } = brush;
	if (!hasOpacity(brush.tip) || typeof opacity !== "number") {
		return tipOpacity(brush.tip);
	}
	return Number.isFinite(opacity)
		? Math.min(1, Math.max(MIN_OPACITY, opacity))
		: tipOpacity(brush.tip);
}

// A highlighter in a layer that multiplies (`full`) draws at full strength,
// since the blend already shows what's under it.
export function inkOpacity(brush: PenBrush, full: boolean): number {
	return full && brush.tip === "marker" ? 1 : strokeOpacity(brush);
}

export function penBrush(style: {
	color: string;
	width: number;
	tip?: PenTip;
	ends?: PenEnds;
	opacity?: number;
}): PenBrush {
	const { color, width, tip, ends, opacity } = style;
	const brush: PenBrush = { type: "pen", color, width };
	if (tip !== undefined) brush.tip = tip;
	if (hasEnds(tip) && (ends === "rounded" || ends === "round")) {
		brush.ends = ends;
	}
	if (
		hasOpacity(tip) &&
		typeof opacity === "number" &&
		Number.isFinite(opacity)
	) {
		const clamped = Math.min(1, Math.max(MIN_OPACITY, opacity));
		if (clamped !== tipOpacity(tip)) brush.opacity = clamped;
	}
	return brush;
}

export function sameLook(a: PenBrush, b: PenBrush): boolean {
	return (
		a.tip === b.tip &&
		a.color.toLowerCase() === b.color.toLowerCase() &&
		strokeEnds(a) === strokeEnds(b) &&
		strokeOpacity(a) === strokeOpacity(b)
	);
}

function isStroke(value: unknown): boolean {
	return (
		isMaskStroke(value) &&
		isFields(value) &&
		(value.type === "eraser" ||
			(typeof value.color === "string" &&
				(value.tip === undefined || penTips.some((tip) => tip === value.tip))))
	);
}

// Strokes are in the layer's own space, centered on its pens' ink
// (`recenterDrawing`).
export type DrawingLayer = LayerBase & {
	type: "drawing";
	strokes: Stroke[];
	// Any other saved value draws normally, so a newer blend still opens.
	blend?: "multiply";
};

export function strokeBlend(stroke: Brush): "multiply" | undefined {
	return stroke.type === "pen" && stroke.tip === "marker"
		? "multiply"
		: undefined;
}

export function layerBlend(layer: { blend?: unknown }): "multiply" | undefined {
	return layer.blend === "multiply" ? "multiply" : undefined;
}

export function createDrawingLayer(
	stroke: Stroke & { type: "pen" },
): DrawingLayer {
	const blend = strokeBlend(stroke);
	return recenterDrawing({
		type: "drawing",
		id: createLayerId("drawing"),
		strokes: [stroke],
		...(blend ? { blend } : {}),
		transform: identityTransform,
		hidden: false,
		locked: false,
	});
}

export function isDrawingLayer(value: unknown): boolean {
	return (
		isFields(value) &&
		value.type === "drawing" &&
		Array.isArray(value.strokes) &&
		value.strokes.every(isStroke)
	);
}

// Saved strokes store only `ends: "rounded"`, so changing this reshapes existing strokes.
export const ROUNDED_END = 0.25;

export function visibleReach(stroke: Brush): number {
	if (stroke.type !== "pen") return stroke.width / 2;
	if (stroke.tip === "neon") {
		return stroke.width * (NEON_GLOW / 2 + 3 * NEON_GLOW_BLUR);
	}
	const ends = strokeEnds(stroke);
	if (ends === "square") return stroke.width * Math.SQRT1_2;
	if (ends === "rounded") {
		// Skia's corner effect is a quadratic, not an arc: its middle lies a
		// quarter of the corner in from the square's.
		const corner = stroke.width * ROUNDED_END;
		return Math.SQRT2 * (stroke.width / 2 - corner / 4);
	}
	return stroke.width / 2;
}

export function markStyle(layer: DrawingLayer): PenBrush | null {
	for (let i = layer.strokes.length - 1; i >= 0; i--) {
		const stroke = layer.strokes[i];
		if (stroke.type === "pen") {
			const { color, width, tip } = stroke;
			return penBrush({
				color,
				width,
				tip,
				ends: strokeEnds(stroke),
				opacity: strokeOpacity(stroke),
			});
		}
	}
	return null;
}

// Plain source-over ink skips a saved layer because every saved layer costs a render pass.
export function needsOwnLayer(layer: DrawingLayer): boolean {
	return (
		layerBlend(layer) === "multiply" ||
		layer.strokes.some((stroke) => stroke.type === "eraser")
	);
}

// Room for antialiasing, in the layer's units.
const EDGE = 2;

export function inkRect(layer: DrawingLayer): {
	x: number;
	y: number;
	width: number;
	height: number;
} {
	const { halfWidth, halfHeight } = drawingBox(layer);
	let pad = EDGE;
	for (const stroke of layer.strokes) {
		if (stroke.type === "pen") {
			pad = Math.max(pad, visibleReach(stroke) - stroke.width / 2 + EDGE);
		}
	}
	return {
		x: -halfWidth - pad,
		y: -halfHeight - pad,
		width: 2 * (halfWidth + pad),
		height: 2 * (halfHeight + pad),
	};
}

// Each stroke's points padded by `visibleReach`. A sample outside a line's box,
// grown by the test's reach, can't be near it, so the box check only skips work.
type ReachBoxes = Map<Stroke, Extent>;

function erasedAway(
	strokes: Stroke[],
	index: number,
	boxes: ReachBoxes,
): boolean {
	const pen = strokes[index];
	const reach = visibleReach(pen);
	const penBox = boxes.get(pen) as Extent;
	const erasers = strokes
		.slice(index + 1)
		.filter(
			(stroke) =>
				stroke.type === "eraser" &&
				stroke.width / 2 > reach &&
				boxesOverlap(penBox, boxes.get(stroke) as Extent),
		);
	if (erasers.length === 0) return false;
	return !segmentsNear(
		pen.points,
		identityTransform,
		pen.width / 4,
		(point) =>
			!erasers.some(
				(eraser) =>
					pointInBox(boxes.get(eraser) as Extent, point, -reach) &&
					nearLine(eraser.points, point, eraser.width / 2 - reach),
			),
	);
}

function erasesAnything(
	strokes: Stroke[],
	index: number,
	boxes: ReachBoxes,
): boolean {
	const eraser = strokes[index];
	const half = eraser.width / 2;
	const eraserBox = boxes.get(eraser) as Extent;
	return strokes.slice(0, index).some((pen) => {
		if (pen.type !== "pen") return false;
		const penBox = boxes.get(pen) as Extent;
		if (!boxesOverlap(eraserBox, penBox)) return false;
		const reach = visibleReach(pen);
		// Half a step more, since the eraser is sampled at steps of `half`.
		return segmentsNear(
			eraser.points,
			identityTransform,
			half,
			(point) =>
				pointInBox(penBox, point, half * 1.5) &&
				nearLine(pen.points, point, half * 1.5 + reach),
		);
	});
}

// Errs toward keeping a stroke: a pen goes only when wider, later erasers clear
// all of it, and an eraser only when it passes over no pen before it.
export function pruneErased(strokes: Stroke[]): Stroke[] {
	const boxes: ReachBoxes = new Map(
		strokes.map((stroke) => [
			stroke,
			lineBox(stroke.points, visibleReach(stroke)),
		]),
	);
	const pens = strokes.filter(
		(stroke, index) =>
			stroke.type !== "pen" || !erasedAway(strokes, index, boxes),
	);
	const kept = pens.filter(
		(stroke, index) =>
			stroke.type !== "eraser" || erasesAnything(pens, index, boxes),
	);
	return kept.length === strokes.length ? strokes : kept;
}
