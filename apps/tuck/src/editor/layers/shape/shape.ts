import { normalizeAngle } from "../../document/geometry";
import { isFields, isPositive } from "../../document/values";
import {
	createLayerId,
	identityTransform,
	type LayerBase,
	nearestSize,
} from "../base";
import {
	isLayerShadow,
	type LayerShadow,
	normalizeLayerShadow,
	shadowsEqual,
} from "../shadow";
import type { FlipAxis } from "../strokes";
import { type TextAlign, type TextFont, textFonts } from "../text/text";

// Outlines the draw tool drags out. Named for how they look; `ShapeLayerView`
// draws each.
export const shapeKinds = [
	"rectangle",
	"ellipse",
	"triangle",
	"diamond",
	"polygon",
	"star",
	"callout",
	"badge",
	"line",
	"arrow",
] as const;
export type ShapeKind = (typeof shapeKinds)[number];
export type LineShapeKind = "line" | "arrow";
export type BoxShapeKind = Exclude<ShapeKind, LineShapeKind>;
export type PolygonShapeKind = "triangle" | "diamond" | "polygon" | "star";

export const badgeSequences = ["numbers", "letters"] as const;
export type BadgeSequence = (typeof badgeSequences)[number];
export const DEFAULT_BADGE_SEQUENCE: BadgeSequence = "numbers";
export const DEFAULT_CALLOUT_CORNER_RADIUS = 16;
export const MAX_BADGE_TEXT_LENGTH = 6;
export const DEFAULT_SHAPE_LABEL_FONT: TextFont = "modern";
export const DEFAULT_SHAPE_LABEL_ALIGN: TextAlign = "center";
export const MIN_SHAPE_LABEL_FONT_SIZE = 8;
export const MAX_SHAPE_LABEL_FONT_SIZE = 400;
export const MIN_SHAPE_SHADOW_SCALE = 24;
export const MAX_SHAPE_SHADOW_SCALE = 160;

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
	callout: "Callout",
	badge: "Step badge",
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

export type CalloutTail = {
	x: number;
	y: number;
};

export type ShapeParams = LineParams & {
	sides?: number;
	points?: number;
	innerRatio?: number;
	tail?: CalloutTail;
	badgeText?: string;
	badgeSequence?: BadgeSequence;
};

export type ShapeLabelStyle = {
	font?: TextFont;
	color?: string;
	fontSize?: number;
	align?: TextAlign;
};

export type ShapeLabelStyleEdit = {
	font?: TextFont;
	// Null clears an explicit color override back to WCAG auto-contrast.
	color?: string | null;
	// Null clears an explicit font size back to shape-scaled auto sizing.
	fontSize?: number | null;
	align?: TextAlign;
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
	// Optional embedded label (absent/empty draws no text; unused on "badge").
	label?: string;
	// Optional embedded label overrides; omitted fields use sensible auto-defaults.
	labelStyle?: ShapeLabelStyle;
	// Optional drop shadow behind the entire shape (omitted when off).
	shadow?: LayerShadow | null;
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
	// Callout tail tip in layer-local coordinates (omitted at default or non-callout).
	tail?: CalloutTail;
	// Step badge label (e.g. "1", "2", "A"; omitted at default or non-badge).
	badgeText?: string;
	// Step badge sequence mode ("numbers" | "letters"; omitted at default "numbers" or non-badge).
	badgeSequence?: BadgeSequence;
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
		label?: string;
		labelStyle?: ShapeLabelStyle;
		shadow?: LayerShadow | null;
	};

// Restyling only changes `shape` within the same geometry: boxes or lines.
export type ShapeEdit = Partial<
	Pick<ShapeLayer, "shape" | "color" | "strokeWidth"> & {
		fill: string | null;
		fillMode: ShapeFillMode;
		cornerRadius: number;
		strokeStyle: ShapeStrokeStyle;
		roughSeed: number;
		label: string | null;
		labelStyle: ShapeLabelStyleEdit | null;
		shadow: LayerShadow | null;
		sides: number;
		points: number;
		innerRatio: number;
		tail: CalloutTail | null;
		badgeText: string;
		badgeSequence: BadgeSequence;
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

/**
 * Reference unit (in layer-local pixels) for scaling `LayerShadow` blur and
 * offsets on box shapes: `clamp(min(width, height) * 0.25, 24, 160)`.
 */
export function shapeShadowScaleForBox(width: number, height: number): number {
	"worklet";
	const raw = Math.min(width, height) * 0.25;
	if (!Number.isFinite(raw)) return MIN_SHAPE_SHADOW_SCALE;
	return Math.max(
		MIN_SHAPE_SHADOW_SCALE,
		Math.min(raw, MAX_SHAPE_SHADOW_SCALE),
	);
}

/**
 * Reference unit (in layer-local pixels) for scaling `LayerShadow` blur and
 * offsets on lines/arrows: `clamp(max(strokeWidth * 3, length * 0.12), 24, 160)`.
 */
export function shapeShadowScaleForLine(
	length: number,
	strokeWidth: number,
): number {
	"worklet";
	const raw = Math.max(strokeWidth * 3, length * 0.12);
	if (!Number.isFinite(raw)) return MIN_SHAPE_SHADOW_SCALE;
	return Math.max(
		MIN_SHAPE_SHADOW_SCALE,
		Math.min(raw, MAX_SHAPE_SHADOW_SCALE),
	);
}

/**
 * Reference unit for `LayerShadow` blur and offsets on a `ShapeLayer`, reused
 * across `ShapeLayerView`, `LiveShape`, SVG lesson views, and clip bounds so
 * `SOFT` / `CRISP` presets stay balanced across small badges, callouts, boxes,
 * and lines/arrows without exploding blur sigma on 4K canvases.
 */
export function shapeShadowScale(layer: ShapeLayer): number {
	"worklet";
	return isLine(layer)
		? shapeShadowScaleForLine(layer.length, layer.strokeWidth)
		: shapeShadowScaleForBox(layer.width, layer.height);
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
	return !isLineShape(shape) && shape !== "ellipse" && shape !== "badge";
}

export function defaultCalloutTail(
	halfWidth: number,
	halfHeight: number,
): CalloutTail {
	"worklet";
	const offset = Math.max(24, Math.min(halfHeight * 0.65, 72));
	return {
		x: -halfWidth * 0.42,
		y: halfHeight + offset,
	};
}

export function calloutTail(
	halfWidth: number,
	halfHeight: number,
	params?: Pick<ShapeParams, "tail"> | null,
): CalloutTail {
	"worklet";
	const tail = params?.tail;
	if (tail && Number.isFinite(tail.x) && Number.isFinite(tail.y)) {
		return tail;
	}
	return defaultCalloutTail(halfWidth, halfHeight);
}

export function shapeBadgeSequence(
	params?: Pick<ShapeParams, "badgeSequence"> | null,
): BadgeSequence {
	"worklet";
	return params?.badgeSequence === "letters" ? "letters" : "numbers";
}

export function defaultBadgeText(sequence: BadgeSequence): string {
	"worklet";
	return sequence === "letters" ? "A" : "1";
}

export function normalizeBadgeText(text: string): string {
	"worklet";
	return text.trim().slice(0, MAX_BADGE_TEXT_LENGTH);
}

export function shapeBadgeText(
	params?: Pick<ShapeParams, "badgeText" | "badgeSequence"> | null,
): string {
	"worklet";
	const raw = params?.badgeText;
	if (typeof raw === "string") {
		const trimmed = normalizeBadgeText(raw);
		if (trimmed.length > 0) return trimmed;
	}
	return defaultBadgeText(shapeBadgeSequence(params));
}

export function parseBadgeSequenceValue(
	text: string,
	sequence: BadgeSequence,
): number | null {
	const trimmed = text.trim();
	if (trimmed.length === 0) return null;
	if (sequence === "numbers") {
		if (!/^[1-9]\d*$/.test(trimmed)) return null;
		const parsed = Number.parseInt(trimmed, 10);
		return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
	}
	if (!/^[A-Za-z]{1,4}$/.test(trimmed)) return null;
	const upper = trimmed.toUpperCase();
	let value = 0;
	for (let i = 0; i < upper.length; i++) {
		value = value * 26 + (upper.charCodeAt(i) - 64);
	}
	return value > 0 ? value : null;
}

export function formatBadgeSequenceValue(
	index: number,
	sequence: BadgeSequence,
): string {
	const safe = Math.max(1, Math.floor(Number.isFinite(index) ? index : 1));
	if (sequence === "numbers") return String(safe);
	let n = safe;
	let out = "";
	while (n > 0) {
		const rem = (n - 1) % 26;
		out = String.fromCharCode(65 + rem) + out;
		n = Math.floor((n - 1) / 26);
	}
	return out;
}

export function nextBadgeText(
	layers: readonly {
		type: string;
		shape?: string;
		badgeText?: string;
		badgeSequence?: BadgeSequence;
	}[],
	sequence: BadgeSequence,
): string {
	let max = 0;
	for (const layer of layers) {
		if (layer.type !== "shape" || layer.shape !== "badge") continue;
		const value = parseBadgeSequenceValue(shapeBadgeText(layer), sequence);
		if (value !== null && value > max) max = value;
	}
	return formatBadgeSequenceValue(max + 1, sequence);
}

export function incrementBadgeText(
	text: string,
	sequence: BadgeSequence,
): string {
	const parsed = parseBadgeSequenceValue(text, sequence);
	if (parsed === null)
		return normalizeBadgeText(text) || defaultBadgeText(sequence);
	return formatBadgeSequenceValue(parsed + 1, sequence);
}

function hexChannelValue(code: number): number {
	"worklet";
	if (code >= 48 && code <= 57) return code - 48;
	if (code >= 65 && code <= 70) return code - 55;
	if (code >= 97 && code <= 102) return code - 87;
	return -1;
}

function srgbLinear(channel: number): number {
	"worklet";
	const v = channel / 255;
	return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

function isLightHex(hex: string): boolean {
	"worklet";
	if (hex.length !== 7 || hex.charCodeAt(0) !== 35) return false;
	const r1 = hexChannelValue(hex.charCodeAt(1));
	const r2 = hexChannelValue(hex.charCodeAt(2));
	const g1 = hexChannelValue(hex.charCodeAt(3));
	const g2 = hexChannelValue(hex.charCodeAt(4));
	const b1 = hexChannelValue(hex.charCodeAt(5));
	const b2 = hexChannelValue(hex.charCodeAt(6));
	if (r1 < 0 || r2 < 0 || g1 < 0 || g2 < 0 || b1 < 0 || b2 < 0) return false;
	const lum =
		0.2126 * srgbLinear(r1 * 16 + r2) +
		0.7152 * srgbLinear(g1 * 16 + g2) +
		0.0722 * srgbLinear(b1 * 16 + b2);
	return lum > 0.5;
}

/**
 * High-contrast text color for a step badge numeral: dark ink on light fills,
 * crisp white on dark/saturated fills, and stroke ink on hollow/tinted badges.
 */
export function badgeTextColor(
	fillMode: ShapeFillMode,
	color: string,
	fillColor: string | null,
): string {
	"worklet";
	if (fillMode !== "filled") return color;
	return isLightHex(fillColor ?? color) ? "#18191A" : "#FFFFFF";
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

export function supportsShapeLabel(shape: ShapeKind): boolean {
	"worklet";
	return shape !== "badge";
}

export function shapeHasLabel(
	layer: Pick<ShapeLayer, "shape" | "label">,
): boolean {
	"worklet";
	return (
		supportsShapeLabel(layer.shape) &&
		typeof layer.label === "string" &&
		layer.label.trim().length > 0
	);
}

export function shapeLabelFont(
	layer: Pick<ShapeLayer, "labelStyle">,
): TextFont {
	"worklet";
	return layer.labelStyle?.font ?? DEFAULT_SHAPE_LABEL_FONT;
}

export function shapeLabelAlign(
	layer: Pick<ShapeLayer, "labelStyle">,
): TextAlign {
	"worklet";
	return layer.labelStyle?.align ?? DEFAULT_SHAPE_LABEL_ALIGN;
}

export function shapeLabelColor(layer: ShapeLayer): string {
	"worklet";
	if (layer.labelStyle?.color) return layer.labelStyle.color;
	if (isLine(layer)) {
		return badgeTextColor("filled", layer.color, layer.color);
	}
	return badgeTextColor(
		shapeFillMode(layer),
		layer.color,
		shapeFillColor(layer),
	);
}

export function clampShapeLabelFontSize(size: number): number {
	"worklet";
	if (!Number.isFinite(size)) return 24;
	return Math.min(
		MAX_SHAPE_LABEL_FONT_SIZE,
		Math.max(MIN_SHAPE_LABEL_FONT_SIZE, Math.round(size)),
	);
}

function defaultShapeLabelFontSize(layer: ShapeLayer): number {
	"worklet";
	if (isLine(layer)) {
		const byStroke = Math.max(20, layer.strokeWidth * 3);
		const byLength = Math.max(16, layer.length * 0.14);
		return clampShapeLabelFontSize(Math.min(byStroke, byLength));
	}
	const minSide = Math.min(layer.width, layer.height);
	const factor =
		layer.shape === "diamond" ||
		layer.shape === "triangle" ||
		layer.shape === "star"
			? 0.12
			: layer.shape === "ellipse" || layer.shape === "polygon"
				? 0.15
				: 0.18;
	return clampShapeLabelFontSize(Math.max(14, minSide * factor));
}

export function shapeLabelFontSize(layer: ShapeLayer): number {
	"worklet";
	const custom = layer.labelStyle?.fontSize;
	if (typeof custom === "number" && Number.isFinite(custom) && custom > 0) {
		return clampShapeLabelFontSize(custom);
	}
	return defaultShapeLabelFontSize(layer);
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

function labelStylesEqual(
	a: ShapeLabelStyle | undefined,
	b: ShapeLabelStyle | undefined,
): boolean {
	if (a === b) return true;
	if (!a || !b) return false;
	return (
		a.font === b.font &&
		a.color === b.color &&
		a.fontSize === b.fontSize &&
		a.align === b.align
	);
}

function normalizeLabelFields(
	shape: ShapeKind,
	label: string | null | undefined,
	baseStyle: ShapeLabelStyle | undefined,
	stylePatch: ShapeLabelStyleEdit | null | undefined,
): Pick<ShapeBase, "label" | "labelStyle"> {
	if (!supportsShapeLabel(shape) || typeof label !== "string") return {};
	const trimmed = label.trim();
	if (trimmed.length === 0) return {};
	const merged: ShapeLabelStyle =
		stylePatch === null
			? {}
			: {
					...(baseStyle ?? {}),
					...(stylePatch?.font !== undefined ? { font: stylePatch.font } : {}),
					...(stylePatch?.align !== undefined
						? { align: stylePatch.align }
						: {}),
					...(stylePatch?.color === null
						? { color: undefined }
						: stylePatch?.color !== undefined
							? { color: stylePatch.color }
							: {}),
					...(stylePatch?.fontSize === null
						? { fontSize: undefined }
						: stylePatch?.fontSize !== undefined
							? { fontSize: stylePatch.fontSize }
							: {}),
				};
	const nextStyle: ShapeLabelStyle = {};
	if (
		merged.font !== undefined &&
		merged.font !== DEFAULT_SHAPE_LABEL_FONT &&
		textFonts.some((f) => f === merged.font)
	) {
		nextStyle.font = merged.font;
	}
	if (typeof merged.color === "string" && merged.color.length > 0) {
		nextStyle.color = merged.color;
	}
	if (
		typeof merged.fontSize === "number" &&
		Number.isFinite(merged.fontSize) &&
		merged.fontSize > 0
	) {
		nextStyle.fontSize = clampShapeLabelFontSize(merged.fontSize);
	}
	if (
		merged.align !== undefined &&
		merged.align !== DEFAULT_SHAPE_LABEL_ALIGN &&
		(merged.align === "left" ||
			merged.align === "center" ||
			merged.align === "right")
	) {
		nextStyle.align = merged.align;
	}
	return {
		label: trimmed,
		...(Object.keys(nextStyle).length > 0 ? { labelStyle: nextStyle } : {}),
	};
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

function roundTail(tail: CalloutTail): CalloutTail {
	return {
		x: Math.round(tail.x * 100) / 100,
		y: Math.round(tail.y * 100) / 100,
	};
}

function tailsEqual(
	a: CalloutTail | undefined,
	b: CalloutTail | undefined,
): boolean {
	if (a === b) return true;
	if (!a || !b) return false;
	return a.x === b.x && a.y === b.y;
}

function normalizeBoxFields(
	shape: BoxShapeKind,
	fillMode: ShapeFillMode | undefined,
	fill: string | null | undefined,
	cornerRadius: number | undefined,
	sides: number | undefined,
	points: number | undefined,
	innerRatio: number | undefined,
	tail: CalloutTail | null | undefined,
	badgeText: string | undefined,
	badgeSequence: BadgeSequence | undefined,
): Pick<
	BoxShape,
	| "fillMode"
	| "fill"
	| "cornerRadius"
	| "sides"
	| "points"
	| "innerRatio"
	| "tail"
	| "badgeText"
	| "badgeSequence"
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
	const nextTail =
		shape === "callout" &&
		tail !== null &&
		tail !== undefined &&
		Number.isFinite(tail.x) &&
		Number.isFinite(tail.y)
			? roundTail(tail)
			: undefined;
	const resolvedSeq: BadgeSequence =
		shape === "badge" && badgeSequence === "letters" ? "letters" : "numbers";
	const nextBadgeSequence =
		shape === "badge" && resolvedSeq !== DEFAULT_BADGE_SEQUENCE
			? resolvedSeq
			: undefined;
	const trimmedBadge =
		shape === "badge" && typeof badgeText === "string"
			? normalizeBadgeText(badgeText)
			: "";
	const nextBadgeText =
		shape === "badge" &&
		trimmedBadge.length > 0 &&
		trimmedBadge !== defaultBadgeText(resolvedSeq)
			? trimmedBadge
			: undefined;
	return {
		...(nextMode !== undefined ? { fillMode: nextMode } : {}),
		...(nextFill !== undefined ? { fill: nextFill } : {}),
		...(nextRadius !== undefined ? { cornerRadius: nextRadius } : {}),
		...(nextSides !== undefined ? { sides: nextSides } : {}),
		...(nextPoints !== undefined ? { points: nextPoints } : {}),
		...(nextRatio !== undefined ? { innerRatio: nextRatio } : {}),
		...(nextTail !== undefined ? { tail: nextTail } : {}),
		...(nextBadgeText !== undefined ? { badgeText: nextBadgeText } : {}),
		...(nextBadgeSequence !== undefined
			? { badgeSequence: nextBadgeSequence }
			: {}),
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
	const shadow = normalizeLayerShadow(style.shadow);
	const base = {
		type: "shape" as const,
		id,
		color: style.color,
		strokeWidth: style.strokeWidth,
		...normalizeStrokeFields(style.strokeStyle, style.roughSeed, id),
		...normalizeLabelFields(shape, style.label, style.labelStyle, undefined),
		...(shadow !== undefined ? { shadow } : {}),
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
			style.tail,
			style.badgeText,
			style.badgeSequence,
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
	const labelFields = normalizeLabelFields(
		kind,
		edit.label !== undefined ? edit.label : layer.label,
		layer.labelStyle,
		edit.labelStyle,
	);
	const nextShadow = normalizeLayerShadow(
		edit.shadow !== undefined ? edit.shadow : layer.shadow,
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
			labelFields.label === layer.label &&
			labelStylesEqual(labelFields.labelStyle, layer.labelStyle) &&
			shadowsEqual(nextShadow, layer.shadow) &&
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
			label: _label,
			labelStyle: _labelStyle,
			shadow: _shadow,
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
			...labelFields,
			...(nextShadow !== undefined ? { shadow: nextShadow } : {}),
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
		edit.tail !== undefined ? edit.tail : layer.tail,
		edit.badgeText !== undefined ? edit.badgeText : layer.badgeText,
		edit.badgeSequence !== undefined ? edit.badgeSequence : layer.badgeSequence,
	);
	if (
		boxKind === layer.shape &&
		color === layer.color &&
		strokeWidth === layer.strokeWidth &&
		strokeFields.strokeStyle === layer.strokeStyle &&
		strokeFields.roughSeed === layer.roughSeed &&
		labelFields.label === layer.label &&
		labelStylesEqual(labelFields.labelStyle, layer.labelStyle) &&
		shadowsEqual(nextShadow, layer.shadow) &&
		boxFields.fillMode === layer.fillMode &&
		boxFields.fill === layer.fill &&
		boxFields.cornerRadius === layer.cornerRadius &&
		boxFields.sides === layer.sides &&
		boxFields.points === layer.points &&
		boxFields.innerRatio === layer.innerRatio &&
		tailsEqual(boxFields.tail, layer.tail) &&
		boxFields.badgeText === layer.badgeText &&
		boxFields.badgeSequence === layer.badgeSequence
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
		tail: _tail,
		badgeText: _badgeText,
		badgeSequence: _badgeSequence,
		strokeStyle: _s,
		roughSeed: _seed,
		label: _label,
		labelStyle: _labelStyle,
		shadow: _shadow,
		...rest
	} = layer;
	return {
		...rest,
		shape: boxKind,
		color,
		strokeWidth,
		...strokeFields,
		...labelFields,
		...(nextShadow !== undefined ? { shadow: nextShadow } : {}),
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
	const labelFields = normalizeLabelFields(
		nextShape,
		patch.label !== undefined ? patch.label : layer.label,
		layer.labelStyle,
		patch.labelStyle,
	);
	const nextShadow = normalizeLayerShadow(
		patch.shadow !== undefined ? patch.shadow : layer.shadow,
	);

	const base = {
		type: "shape" as const,
		id: layer.id,
		color,
		strokeWidth,
		...strokeFields,
		...labelFields,
		...(nextShadow !== undefined ? { shadow: nextShadow } : {}),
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
				patch.tail,
				patch.badgeText,
				patch.badgeSequence,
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

function isValidTail(value: unknown): boolean {
	return (
		isFields(value) &&
		typeof value.x === "number" &&
		Number.isFinite(value.x) &&
		typeof value.y === "number" &&
		Number.isFinite(value.y)
	);
}

function isValidLabelStyle(value: unknown): boolean {
	if (!isFields(value)) return false;
	return (
		(value.font === undefined ||
			textFonts.some((font) => font === value.font)) &&
		(value.color === undefined ||
			(typeof value.color === "string" && value.color.length > 0)) &&
		(value.fontSize === undefined || isPositive(value.fontSize)) &&
		(value.align === undefined ||
			value.align === "left" ||
			value.align === "center" ||
			value.align === "right")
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
		(value.roughSeed !== undefined && !isValidRoughSeed(value.roughSeed)) ||
		(value.label !== undefined &&
			(!supportsShapeLabel(shape) || typeof value.label !== "string")) ||
		(value.labelStyle !== undefined &&
			(!supportsShapeLabel(shape) || !isValidLabelStyle(value.labelStyle))) ||
		(value.shadow !== undefined &&
			value.shadow !== null &&
			!isLayerShadow(value.shadow))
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
			value.innerRatio === undefined &&
			value.tail === undefined &&
			value.badgeText === undefined &&
			value.badgeSequence === undefined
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
				value.innerRatio <= MAX_STAR_INNER_RATIO)) &&
		(value.tail === undefined || isValidTail(value.tail)) &&
		(value.badgeText === undefined ||
			(typeof value.badgeText === "string" &&
				value.badgeText.length <= MAX_BADGE_TEXT_LENGTH)) &&
		(value.badgeSequence === undefined ||
			badgeSequences.some((seq) => seq === value.badgeSequence))
	);
}

/**
 * Mirrors a shape across its center along `axis` in document space:
 * - lines/arrows reflect rotation and swap tips (H) or negate bend (V)
 * - callouts reflect rotation and mirror tail x (H) or y (V)
 * - vertically asymmetric polygons (triangle, odd polygon/star) rotate by π − θ on V
 * - symmetric shapes reflect non-zero rotation cleanly
 */
export function flipShape(layer: ShapeLayer, axis: FlipAxis): ShapeLayer {
	if (isLine(layer)) {
		const rotation = normalizeAngle(0 - layer.transform.rotation);
		if (axis === "horizontal") {
			const nextStart = lineEndTip(layer.shape, layer);
			const nextEnd = lineStartTip(layer);
			const startTip = nextStart === "none" ? undefined : nextStart;
			const endTip =
				nextEnd === defaultEndTip(layer.shape) ? undefined : nextEnd;
			if (
				rotation === layer.transform.rotation &&
				startTip === layer.startTip &&
				endTip === layer.endTip
			) {
				return layer;
			}
			const { startTip: _startTip, endTip: _endTip, ...rest } = layer;
			return {
				...rest,
				transform: { ...layer.transform, rotation },
				...(startTip !== undefined ? { startTip } : {}),
				...(endTip !== undefined ? { endTip } : {}),
			};
		}
		const prevBend = lineBend(layer);
		const nextBend = prevBend === 0 ? 0 : 0 - prevBend;
		const bend = nextBend === 0 ? undefined : nextBend;
		if (rotation === layer.transform.rotation && bend === layer.bend) {
			return layer;
		}
		const { bend: _bend, ...rest } = layer;
		return {
			...rest,
			transform: { ...layer.transform, rotation },
			...(bend !== undefined ? { bend } : {}),
		};
	}

	if (layer.shape === "callout") {
		const current = calloutTail(layer.width / 2, layer.height / 2, layer);
		const nextTail: CalloutTail =
			axis === "horizontal"
				? { x: 0 - current.x, y: current.y }
				: { x: current.x, y: 0 - current.y };
		const rotation = normalizeAngle(0 - layer.transform.rotation);
		return {
			...layer,
			transform: { ...layer.transform, rotation },
			tail: nextTail,
		};
	}

	const verticallyAsymmetric =
		layer.shape === "triangle" ||
		(layer.shape === "polygon" && shapeSides(layer) % 2 === 1) ||
		(layer.shape === "star" && shapePoints(layer) % 2 === 1);
	const rotation =
		axis === "vertical" && verticallyAsymmetric
			? normalizeAngle(Math.PI - layer.transform.rotation)
			: normalizeAngle(0 - layer.transform.rotation);
	if (rotation === layer.transform.rotation) return layer;
	return {
		...layer,
		transform: { ...layer.transform, rotation },
	};
}
