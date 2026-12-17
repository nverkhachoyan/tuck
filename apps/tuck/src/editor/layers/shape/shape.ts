import { isFields, isPositive } from "../../document/values";
import {
	createLayerId,
	identityTransform,
	type LayerBase,
	nearestSize,
} from "../base";

// Outlines the draw tool drags out. Named for how they look; `ShapeLayerView`
// draws each.
export const shapeKinds = [
	"rectangle",
	"ellipse",
	"triangle",
	"diamond",
	"polygon",
	"star",
	"line",
	"arrow",
] as const;
export type ShapeKind = (typeof shapeKinds)[number];
export type LineShapeKind = "line" | "arrow";
export type BoxShapeKind = Exclude<ShapeKind, LineShapeKind>;
export type PolygonShapeKind = "triangle" | "diamond" | "polygon" | "star";

export const shapeFillModes = ["outline", "filled", "tinted"] as const;
export type ShapeFillMode = (typeof shapeFillModes)[number];

export const shapeStrokeStyles = [
	"solid",
	"dashed",
	"dotted",
	"rough",
] as const;
export type ShapeStrokeStyle = (typeof shapeStrokeStyles)[number];

export const lineTips = ["none", "arrow", "chevron", "dot", "bar"] as const;
export type LineTip = (typeof lineTips)[number];

export const lineRoutings = ["straight", "curved", "elbow"] as const;
export type LineRouting = (typeof lineRoutings)[number];

export const TINT_FILL_OPACITY = 0.2;

export const MIN_POLYGON_SIDES = 3;
export const MAX_POLYGON_SIDES = 12;
export const DEFAULT_POLYGON_SIDES = 6;

export const MIN_STAR_POINTS = 3;
export const MAX_STAR_POINTS = 12;
export const DEFAULT_STAR_POINTS = 5;

export const MIN_STAR_INNER_RATIO = 0.15;
export const MAX_STAR_INNER_RATIO = 0.85;
export const DEFAULT_STAR_INNER_RATIO = 0.45;

export const SHAPE_NAMES: Record<ShapeKind, string> = {
	rectangle: "Rectangle",
	ellipse: "Ellipse",
	triangle: "Triangle",
	diamond: "Diamond",
	polygon: "Polygon",
	star: "Star",
	line: "Line",
	arrow: "Arrow",
};

// The Shape tool's quick-pick widths, as shares of the canvas's shorter side.
export const SHAPE_SIZES = [0.004, 0.008, 0.013, 0.02, 0.03];

export type LineParams = {
	startTip?: LineTip;
	endTip?: LineTip;
	routing?: LineRouting;
	bend?: number;
};

export type ShapeParams = LineParams & {
	sides?: number;
	points?: number;
	innerRatio?: number;
};

type ShapeBase = LayerBase & {
	type: "shape";
	color: string;
	// The outline's or the line's thickness, in the layer's own units.
	strokeWidth: number;
	// Absent defaults to "solid".
	strokeStyle?: ShapeStrokeStyle;
	// Deterministic PRNG seed for "rough" strokes; absent falls back to a hash of `id`.
	roughSeed?: number;
};

// Outlined inside a `width` by `height` box centered on its origin so its
// outer edge lands where it was dragged.
export type BoxShape = ShapeBase & {
	shape: BoxShapeKind;
	width: number;
	height: number;
	// Explicit fill color; omitted or null matches `color` when filled/tinted.
	fill?: string | null;
	// Absent defaults to "outline".
	fillMode?: ShapeFillMode;
	// In layer units, clamped to min(width, height) / 2 when drawn; absent = 0.
	cornerRadius?: number;
	// Polygon side count (integer 3–12, default 6; omitted at default or non-polygon).
	sides?: number;
	// Star point count (integer 3–12, default 5; omitted at default or non-star).
	points?: number;
	// Star inner-to-outer radius ratio (0.15–0.85, default 0.45; omitted at default or non-star).
	innerRatio?: number;
};

// Centered on its origin along its x axis (turned by `transform`). An arrow
// points toward +x. Optional tips, routing, and bend default to straight legacy
// line ("none"/"none") or arrow ("none"/"arrow") when omitted.
export type LineShape = ShapeBase & {
	shape: LineShapeKind;
	length: number;
	startTip?: LineTip;
	endTip?: LineTip;
	routing?: LineRouting;
	// Signed perpendicular offset in layer-local units: quadratic Bezier midpoint
	// y for "curved", or orthogonal detour height for "elbow"; absent = 0.
	bend?: number;
};

export type ShapeLayer = BoxShape | LineShape;

export function shapeSizeIndex(layer: ShapeLayer, shortSide: number): number {
	return nearestSize(
		SHAPE_SIZES,
		(layer.strokeWidth * layer.transform.scaleX) / shortSide,
	);
}

export type ShapeStyle = Pick<ShapeLayer, "color" | "strokeWidth"> &
	ShapeParams & {
		fill?: string | null;
		fillMode?: ShapeFillMode;
		cornerRadius?: number;
		strokeStyle?: ShapeStrokeStyle;
		roughSeed?: number;
	};

// Restyling only changes `shape` within the same geometry: boxes or lines.
export type ShapeEdit = Partial<
	Pick<ShapeLayer, "shape" | "color" | "strokeWidth"> & {
		fill: string | null;
		fillMode: ShapeFillMode;
		cornerRadius: number;
		strokeStyle: ShapeStrokeStyle;
		roughSeed: number;
		sides: number;
		points: number;
		innerRatio: number;
		startTip: LineTip;
		endTip: LineTip;
		routing: LineRouting;
		bend: number;
	}
>;

// Document-space center, angle, and box size. For lines, `width` is length
// and `height` is ignored.
export type ShapePlacement = {
	x: number;
	y: number;
	rotation: number;
	width: number;
	height: number;
};

export function isLineShape(shape: ShapeKind): shape is LineShapeKind {
	"worklet";
	return shape === "line" || shape === "arrow";
}

export function isLine(layer: ShapeLayer): layer is LineShape {
	"worklet";
	return isLineShape(layer.shape);
}

export function defaultEndTip(shape: LineShapeKind): LineTip {
	"worklet";
	return shape === "arrow" ? "arrow" : "none";
}

export function lineStartTip(
	params?: Pick<LineParams, "startTip"> | null,
): LineTip {
	"worklet";
	return params?.startTip ?? "none";
}

export function lineEndTip(
	shape: LineShapeKind,
	params?: Pick<LineParams, "endTip"> | null,
): LineTip {
	"worklet";
	return params?.endTip ?? defaultEndTip(shape);
}

export function lineRouting(
	params?: Pick<LineParams, "routing"> | null,
): LineRouting {
	"worklet";
	return params?.routing ?? "straight";
}

export function lineBend(params?: Pick<LineParams, "bend"> | null): number {
	"worklet";
	const bend = params?.bend;
	return typeof bend === "number" && Number.isFinite(bend) ? bend : 0;
}

export function defaultBendForLength(
	routing: LineRouting,
	length: number,
): number {
	"worklet";
	if (routing === "straight" || !Number.isFinite(length) || length <= 0) {
		return 0;
	}
	return -Math.round(Math.min(Math.max(length * 0.22, 16), 140));
}

export function isLegacyStraightLine(
	shape: LineShapeKind,
	params?: LineParams | null,
): boolean {
	"worklet";
	return (
		lineRouting(params) === "straight" &&
		Math.abs(lineBend(params)) < 0.01 &&
		lineStartTip(params) === "none" &&
		lineEndTip(shape, params) === defaultEndTip(shape)
	);
}

export function isPolygonShape(shape: ShapeKind): shape is PolygonShapeKind {
	"worklet";
	return (
		shape === "triangle" ||
		shape === "diamond" ||
		shape === "polygon" ||
		shape === "star"
	);
}

export function supportsCornerRadius(shape: ShapeKind): boolean {
	"worklet";
	return !isLineShape(shape) && shape !== "ellipse";
}

export function clampPolygonSides(sides: number): number {
	"worklet";
	if (!Number.isFinite(sides)) return DEFAULT_POLYGON_SIDES;
	return Math.min(
		MAX_POLYGON_SIDES,
		Math.max(MIN_POLYGON_SIDES, Math.round(sides)),
	);
}

export function clampStarPoints(points: number): number {
	"worklet";
	if (!Number.isFinite(points)) return DEFAULT_STAR_POINTS;
	return Math.min(
		MAX_STAR_POINTS,
		Math.max(MIN_STAR_POINTS, Math.round(points)),
	);
}

export function clampStarInnerRatio(ratio: number): number {
	"worklet";
	if (!Number.isFinite(ratio)) return DEFAULT_STAR_INNER_RATIO;
	const rounded = Math.round(ratio * 100) / 100;
	return Math.min(
		MAX_STAR_INNER_RATIO,
		Math.max(MIN_STAR_INNER_RATIO, rounded),
	);
}

export function shapeSides(params?: ShapeParams | null): number {
	"worklet";
	return params?.sides !== undefined
		? clampPolygonSides(params.sides)
		: DEFAULT_POLYGON_SIDES;
}

export function shapePoints(params?: ShapeParams | null): number {
	"worklet";
	return params?.points !== undefined
		? clampStarPoints(params.points)
		: DEFAULT_STAR_POINTS;
}

export function shapeInnerRatio(params?: ShapeParams | null): number {
	"worklet";
	return params?.innerRatio !== undefined
		? clampStarInnerRatio(params.innerRatio)
		: DEFAULT_STAR_INNER_RATIO;
}

export function shapeFillMode(layer: ShapeLayer): ShapeFillMode {
	"worklet";
	return isLine(layer) ? "outline" : (layer.fillMode ?? "outline");
}

export function shapeFillColor(layer: ShapeLayer): string | null {
	"worklet";
	if (isLine(layer) || shapeFillMode(layer) === "outline") return null;
	return layer.fill ?? layer.color;
}

export function clampedCornerRadius(
	halfWidth: number,
	halfHeight: number,
	cornerRadius = 0,
): number {
	"worklet";
	if (cornerRadius <= 0 || !Number.isFinite(cornerRadius)) return 0;
	return Math.min(cornerRadius, halfWidth, halfHeight);
}

export function shapeStrokeStyle(
	layer: Pick<ShapeLayer, "strokeStyle">,
): ShapeStrokeStyle {
	"worklet";
	return layer.strokeStyle ?? "solid";
}

// Deterministic non-zero 31-bit seed derived from a layer id (FNV-1a + avalanche).
export function seedFromId(id: string): number {
	"worklet";
	let h = 0x811c9dc5;
	for (let i = 0; i < id.length; i++) {
		h ^= id.charCodeAt(i);
		h = Math.imul(h, 0x01000193);
	}
	h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
	h = (h ^ (h >>> 13)) & 0x7fffffff;
	return h === 0 ? 1 : h;
}

export function createRoughSeed(): number {
	return Math.floor(Math.random() * 0x7ffffffe) + 1;
}

export function shapeRoughSeed(
	layer: Pick<ShapeLayer, "id" | "roughSeed">,
): number {
	"worklet";
	const seed = layer.roughSeed;
	if (typeof seed === "number" && Number.isInteger(seed) && seed > 0) {
		return seed;
	}
	return seedFromId(layer.id);
}

function isValidRoughSeed(value: unknown): value is number {
	return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function normalizeStrokeFields(
	strokeStyle: ShapeStrokeStyle | undefined,
	roughSeed: number | undefined,
	fallbackId: string,
): Pick<ShapeBase, "strokeStyle" | "roughSeed"> {
	const nextStyle =
		strokeStyle && strokeStyle !== "solid" ? strokeStyle : undefined;
	const nextSeed =
		nextStyle === "rough"
			? isValidRoughSeed(roughSeed)
				? roughSeed
				: seedFromId(fallbackId)
			: undefined;
	return {
		...(nextStyle !== undefined ? { strokeStyle: nextStyle } : {}),
		...(nextSeed !== undefined ? { roughSeed: nextSeed } : {}),
	};
}

function normalizeBoxFields(
	shape: BoxShapeKind,
	fillMode: ShapeFillMode | undefined,
	fill: string | null | undefined,
	cornerRadius: number | undefined,
	sides: number | undefined,
	points: number | undefined,
	innerRatio: number | undefined,
): Pick<
	BoxShape,
	"fillMode" | "fill" | "cornerRadius" | "sides" | "points" | "innerRatio"
> {
	const nextMode = fillMode && fillMode !== "outline" ? fillMode : undefined;
	const nextFill =
		nextMode !== undefined && typeof fill === "string" ? fill : undefined;
	const nextRadius =
		supportsCornerRadius(shape) &&
		typeof cornerRadius === "number" &&
		Number.isFinite(cornerRadius) &&
		cornerRadius > 0
			? cornerRadius
			: undefined;
	const clampedSides =
		shape === "polygon" && typeof sides === "number" && Number.isFinite(sides)
			? clampPolygonSides(sides)
			: undefined;
	const nextSides =
		clampedSides !== undefined && clampedSides !== DEFAULT_POLYGON_SIDES
			? clampedSides
			: undefined;
	const clampedPoints =
		shape === "star" && typeof points === "number" && Number.isFinite(points)
			? clampStarPoints(points)
			: undefined;
	const nextPoints =
		clampedPoints !== undefined && clampedPoints !== DEFAULT_STAR_POINTS
			? clampedPoints
			: undefined;
	const clampedRatio =
		shape === "star" &&
		typeof innerRatio === "number" &&
		Number.isFinite(innerRatio)
			? clampStarInnerRatio(innerRatio)
			: undefined;
	const nextRatio =
		clampedRatio !== undefined && clampedRatio !== DEFAULT_STAR_INNER_RATIO
			? clampedRatio
			: undefined;
	return {
		...(nextMode !== undefined ? { fillMode: nextMode } : {}),
		...(nextFill !== undefined ? { fill: nextFill } : {}),
		...(nextRadius !== undefined ? { cornerRadius: nextRadius } : {}),
		...(nextSides !== undefined ? { sides: nextSides } : {}),
		...(nextPoints !== undefined ? { points: nextPoints } : {}),
		...(nextRatio !== undefined ? { innerRatio: nextRatio } : {}),
	};
}

function normalizeLineFields(
	shape: LineShapeKind,
	startTip: LineTip | undefined,
	endTip: LineTip | undefined,
	routing: LineRouting | undefined,
	bend: number | undefined,
): Pick<LineShape, "startTip" | "endTip" | "routing" | "bend"> {
	const nextStartTip = startTip && startTip !== "none" ? startTip : undefined;
	const nextEndTip =
		endTip && endTip !== defaultEndTip(shape) ? endTip : undefined;
	const nextRouting = routing && routing !== "straight" ? routing : undefined;
	const roundedBend =
		nextRouting !== undefined &&
		typeof bend === "number" &&
		Number.isFinite(bend)
			? Math.round(bend * 100) / 100
			: 0;
	const nextBend = Math.abs(roundedBend) >= 0.01 ? roundedBend : undefined;
	return {
		...(nextStartTip !== undefined ? { startTip: nextStartTip } : {}),
		...(nextEndTip !== undefined ? { endTip: nextEndTip } : {}),
		...(nextRouting !== undefined ? { routing: nextRouting } : {}),
		...(nextBend !== undefined ? { bend: nextBend } : {}),
	};
}

export function createShapeLayer(
	shape: ShapeKind,
	placement: ShapePlacement,
	style: ShapeStyle,
): ShapeLayer {
	const { x, y, rotation, width, height } = placement;
	const id = createLayerId("shape");
	const base = {
		type: "shape" as const,
		id,
		color: style.color,
		strokeWidth: style.strokeWidth,
		...normalizeStrokeFields(style.strokeStyle, style.roughSeed, id),
		transform: { ...identityTransform, x, y, rotation },
		hidden: false,
		locked: false,
	};
	if (isLineShape(shape)) {
		const routing = style.routing;
		const bend =
			style.bend !== undefined
				? style.bend
				: routing && routing !== "straight"
					? defaultBendForLength(routing, width)
					: undefined;
		return {
			...base,
			shape,
			length: width,
			...normalizeLineFields(
				shape,
				style.startTip,
				style.endTip,
				routing,
				bend,
			),
		};
	}
	return {
		...base,
		shape,
		width,
		height,
		...normalizeBoxFields(
			shape,
			style.fillMode,
			style.fill,
			style.cornerRadius,
			style.sides,
			style.points,
			style.innerRatio,
		),
	};
}

// It's `layer` itself when nothing would change. A kind with other geometry than
// the layer's is ignored.
export function restyleShape(layer: ShapeLayer, edit: ShapeEdit): ShapeLayer {
	const { shape = layer.shape, color = layer.color } = edit;
	const strokeWidth =
		edit.strokeWidth !== undefined && isPositive(edit.strokeWidth)
			? edit.strokeWidth
			: layer.strokeWidth;
	const kind = isLineShape(shape) === isLine(layer) ? shape : layer.shape;
	const strokeFields = normalizeStrokeFields(
		edit.strokeStyle !== undefined ? edit.strokeStyle : layer.strokeStyle,
		edit.roughSeed !== undefined ? edit.roughSeed : layer.roughSeed,
		layer.id,
	);
	if (isLine(layer)) {
		const lineKind = kind as LineShapeKind;
		const lineFields = normalizeLineFields(
			lineKind,
			edit.startTip !== undefined ? edit.startTip : layer.startTip,
			edit.endTip !== undefined ? edit.endTip : layer.endTip,
			edit.routing !== undefined ? edit.routing : layer.routing,
			edit.bend !== undefined ? edit.bend : layer.bend,
		);
		if (
			lineKind === layer.shape &&
			color === layer.color &&
			strokeWidth === layer.strokeWidth &&
			strokeFields.strokeStyle === layer.strokeStyle &&
			strokeFields.roughSeed === layer.roughSeed &&
			lineFields.startTip === layer.startTip &&
			lineFields.endTip === layer.endTip &&
			lineFields.routing === layer.routing &&
			lineFields.bend === layer.bend
		) {
			return layer;
		}
		const {
			strokeStyle: _s,
			roughSeed: _seed,
			startTip: _st,
			endTip: _et,
			routing: _rt,
			bend: _bd,
			...rest
		} = layer;
		return {
			...rest,
			shape: lineKind,
			color,
			strokeWidth,
			...strokeFields,
			...lineFields,
		};
	}
	const boxKind = kind as BoxShapeKind;
	const boxFields = normalizeBoxFields(
		boxKind,
		edit.fillMode !== undefined ? edit.fillMode : layer.fillMode,
		edit.fill !== undefined ? edit.fill : layer.fill,
		edit.cornerRadius !== undefined ? edit.cornerRadius : layer.cornerRadius,
		edit.sides !== undefined ? edit.sides : layer.sides,
		edit.points !== undefined ? edit.points : layer.points,
		edit.innerRatio !== undefined ? edit.innerRatio : layer.innerRatio,
	);
	if (
		boxKind === layer.shape &&
		color === layer.color &&
		strokeWidth === layer.strokeWidth &&
		strokeFields.strokeStyle === layer.strokeStyle &&
		strokeFields.roughSeed === layer.roughSeed &&
		boxFields.fillMode === layer.fillMode &&
		boxFields.fill === layer.fill &&
		boxFields.cornerRadius === layer.cornerRadius &&
		boxFields.sides === layer.sides &&
		boxFields.points === layer.points &&
		boxFields.innerRatio === layer.innerRatio
	) {
		return layer;
	}
	const {
		fill: _f,
		fillMode: _m,
		cornerRadius: _r,
		sides: _sides,
		points: _points,
		innerRatio: _ratio,
		strokeStyle: _s,
		roughSeed: _seed,
		...rest
	} = layer;
	return {
		...rest,
		shape: boxKind,
		color,
		strokeWidth,
		...strokeFields,
		...boxFields,
	};
}

// Like `restyleShape`, but converts between box and line geometries.
export function convertShape(layer: ShapeLayer, patch: ShapeEdit): ShapeLayer {
	const nextShape = patch.shape ?? layer.shape;
	const color = patch.color ?? layer.color;
	const strokeWidth =
		patch.strokeWidth !== undefined && isPositive(patch.strokeWidth)
			? patch.strokeWidth
			: layer.strokeWidth;

	const wasLine = isLine(layer);
	const willBeLine = isLineShape(nextShape);

	if (wasLine === willBeLine) {
		return restyleShape(layer, patch);
	}

	const strokeFields = normalizeStrokeFields(
		patch.strokeStyle !== undefined ? patch.strokeStyle : layer.strokeStyle,
		patch.roughSeed !== undefined ? patch.roughSeed : layer.roughSeed,
		layer.id,
	);

	const base = {
		type: "shape" as const,
		id: layer.id,
		color,
		strokeWidth,
		...strokeFields,
		transform: layer.transform,
		hidden: layer.hidden,
		locked: layer.locked,
		...(layer.opacity !== undefined ? { opacity: layer.opacity } : {}),
		...(layer.resizable !== undefined ? { resizable: layer.resizable } : {}),
	};

	if (isLine(layer)) {
		const boxKind = nextShape as BoxShapeKind;
		const width = layer.length;
		const height = Math.max(24, Math.round(layer.length * 0.65));
		return {
			...base,
			shape: boxKind,
			width,
			height,
			...normalizeBoxFields(
				boxKind,
				patch.fillMode,
				patch.fill,
				patch.cornerRadius,
				patch.sides,
				patch.points,
				patch.innerRatio,
			),
		};
	}

	const length = Math.max(layer.width, layer.height);
	const lineKind = nextShape as LineShapeKind;
	const routing = patch.routing;
	const bend =
		patch.bend !== undefined
			? patch.bend
			: routing && routing !== "straight"
				? defaultBendForLength(routing, length)
				: undefined;
	return {
		...base,
		shape: lineKind,
		length,
		...normalizeLineFields(
			lineKind,
			patch.startTip,
			patch.endTip,
			routing,
			bend,
		),
	};
}

function isValidCount(value: unknown, min: number, max: number): boolean {
	return (
		typeof value === "number" &&
		Number.isInteger(value) &&
		value >= min &&
		value <= max
	);
}

export function isShapeLayer(value: unknown): boolean {
	if (!isFields(value) || value.type !== "shape") return false;
	const shape = shapeKinds.find((kind) => kind === value.shape);
	if (
		shape === undefined ||
		typeof value.color !== "string" ||
		!isPositive(value.strokeWidth) ||
		(value.strokeStyle !== undefined &&
			!shapeStrokeStyles.some((style) => style === value.strokeStyle)) ||
		(value.roughSeed !== undefined && !isValidRoughSeed(value.roughSeed))
	) {
		return false;
	}
	if (isLineShape(shape)) {
		return (
			isPositive(value.length) &&
			(value.startTip === undefined ||
				lineTips.some((tip) => tip === value.startTip)) &&
			(value.endTip === undefined ||
				lineTips.some((tip) => tip === value.endTip)) &&
			(value.routing === undefined ||
				lineRoutings.some((route) => route === value.routing)) &&
			(value.bend === undefined ||
				(typeof value.bend === "number" && Number.isFinite(value.bend))) &&
			value.fill === undefined &&
			value.fillMode === undefined &&
			value.cornerRadius === undefined &&
			value.sides === undefined &&
			value.points === undefined &&
			value.innerRatio === undefined
		);
	}
	return (
		isPositive(value.width) &&
		isPositive(value.height) &&
		value.startTip === undefined &&
		value.endTip === undefined &&
		value.routing === undefined &&
		value.bend === undefined &&
		(value.fill === undefined ||
			value.fill === null ||
			typeof value.fill === "string") &&
		(value.fillMode === undefined ||
			shapeFillModes.some((mode) => mode === value.fillMode)) &&
		(value.cornerRadius === undefined ||
			(typeof value.cornerRadius === "number" &&
				Number.isFinite(value.cornerRadius) &&
				value.cornerRadius >= 0)) &&
		(value.sides === undefined ||
			isValidCount(value.sides, MIN_POLYGON_SIDES, MAX_POLYGON_SIDES)) &&
		(value.points === undefined ||
			isValidCount(value.points, MIN_STAR_POINTS, MAX_STAR_POINTS)) &&
		(value.innerRatio === undefined ||
			(typeof value.innerRatio === "number" &&
				Number.isFinite(value.innerRatio) &&
				value.innerRatio >= MIN_STAR_INNER_RATIO &&
				value.innerRatio <= MAX_STAR_INNER_RATIO))
	);
}
