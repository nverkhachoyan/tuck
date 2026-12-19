import { type Rect, type Size, shortSide } from "../../document/geometry";
import { isColorOrNull, isFields, isPositive } from "../../document/values";
import {
	areaTransform,
	canvasArea,
	createLayerId,
	type LayerBase,
} from "../base";
import {
	isLayerShadow,
	type LayerShadow,
	normalizeLayerShadow,
	softShadow,
} from "../shadow";

export type TextAlign = "left" | "center" | "right";

// Named for how they look; `editor/render/fonts.ts` registers each static face
// under `textFontFamily(font, weight)`.
export const textFonts = [
	"classic",
	"modern",
	"serif",
	"marker",
	"typewriter",
	"sans",
	"rounded",
	"mono",
] as const;
export type TextFont = (typeof textFonts)[number];

export const textFontWeights = ["regular", "bold"] as const;
export type TextFontWeight = (typeof textFontWeights)[number];

export const textWidthModes = ["auto", "fixed"] as const;
export type TextWidthMode = (typeof textWidthModes)[number];

export const textBackgroundStyles = ["lines", "block"] as const;
export type TextBackgroundStyle = (typeof textBackgroundStyles)[number];

export const textCases = ["none", "uppercase"] as const;
export type TextCase = (typeof textCases)[number];

export const MIN_TEXT_WIDTH_EM = 1.5;

// In font sizes: how far a background box reaches past each line's text,
// how round its corners are, and the gap from what's drawn to the selection.
export const TEXT_BOX_PADDING = { x: 0.3, y: 0.08 } as const;
export const TEXT_BOX_RADIUS = 0.2;
const TEXT_SELECTION_GAP = 0.2;

// Shares of `fontSize` (or multipliers) for Phase 3 text styling controls.
export const TEXT_OUTLINE_WIDTH_RANGE = { min: 0.05, max: 0.4 } as const;
export const TEXT_BG_RADIUS_RANGE = { min: 0, max: 0.6 } as const;
export const TEXT_BG_OPACITY_RANGE = { min: 0.1, max: 1 } as const;
export const TEXT_LINE_HEIGHT_RANGE = { min: 0.85, max: 2.2 } as const;
export const TEXT_LETTER_SPACING_RANGE = { min: -0.05, max: 0.3 } as const;

const DEFAULT_EPSILON = 1e-9;

// The outline's stroke, as a share of the font size. The fill covers its
// inner half, so a tenth of the size shows: enough to read on a busy photo,
// short of merging Anton's close-set letters. Playfair's hairlines and the
// lighter regular/medium markup stems clot at that, so their strokes are
// narrower.
export const TEXT_OUTLINE_WIDTH: Record<TextFont, number> = {
	classic: 0.2,
	modern: 0.2,
	serif: 0.14,
	marker: 0.2,
	typewriter: 0.2,
	sans: 0.15,
	rounded: 0.16,
	mono: 0.15,
};

export const TEXT_FONT_FAMILIES: Record<TextFont, string> = {
	classic: "Anton",
	modern: "Montserrat-ExtraBold",
	serif: "PlayfairDisplay-Bold",
	marker: "PermanentMarker",
	typewriter: "CourierPrime-Bold",
	sans: "Inter-Regular",
	rounded: "Nunito-Regular",
	mono: "JetBrainsMono-Medium",
};

// Only fonts with a real bundled bold `.ttf` have an entry, so Skia never
// synthesizes faux bold for single-weight display fonts.
const BOLD_FONT_FAMILIES: Partial<Record<TextFont, string>> = {
	sans: "Inter-Bold",
	rounded: "Nunito-Bold",
	mono: "JetBrainsMono-Bold",
};

const NATURAL_FONT_WEIGHTS: Record<TextFont, TextFontWeight> = {
	classic: "regular",
	modern: "bold",
	serif: "bold",
	marker: "regular",
	typewriter: "bold",
	sans: "regular",
	rounded: "regular",
	mono: "regular",
};

export const TEXT_FONT_LABELS: Record<TextFont, string> = {
	classic: "Classic",
	modern: "Modern",
	serif: "Serif",
	marker: "Marker",
	typewriter: "Typewriter",
	sans: "Sans",
	rounded: "Rounded",
	mono: "Mono",
};

export function isTextFontWeight(value: unknown): value is TextFontWeight {
	return value === "regular" || value === "bold";
}

export function isTextWidthMode(value: unknown): value is TextWidthMode {
	return value === "auto" || value === "fixed";
}

export function isTextBackgroundStyle(
	value: unknown,
): value is TextBackgroundStyle {
	return value === "lines" || value === "block";
}

export function isTextCase(value: unknown): value is TextCase {
	return value === "none" || value === "uppercase";
}

function clampInRange(value: number, min: number, max: number): number {
	"worklet";
	return Math.min(max, Math.max(min, value));
}

function isNumberInRange(
	value: unknown,
	range: { readonly min: number; readonly max: number },
): value is number {
	return (
		typeof value === "number" &&
		Number.isFinite(value) &&
		value >= range.min &&
		value <= range.max
	);
}

export function textWidthMode(
	layer: Pick<TextLayer, "widthMode">,
): TextWidthMode {
	"worklet";
	return layer.widthMode ?? "auto";
}

export function textOutlineWidth(
	layer: Pick<TextLayer, "font" | "outlineWidth">,
): number {
	"worklet";
	const width = layer.outlineWidth;
	if (typeof width === "number" && Number.isFinite(width)) {
		return clampInRange(
			width,
			TEXT_OUTLINE_WIDTH_RANGE.min,
			TEXT_OUTLINE_WIDTH_RANGE.max,
		);
	}
	return TEXT_OUTLINE_WIDTH[layer.font];
}

export function textBackgroundStyle(
	layer: Pick<TextLayer, "backgroundStyle">,
): TextBackgroundStyle {
	"worklet";
	return layer.backgroundStyle === "block" ? "block" : "lines";
}

export function textBackgroundRadius(
	layer: Pick<TextLayer, "backgroundRadius">,
): number {
	"worklet";
	const radius = layer.backgroundRadius;
	if (typeof radius === "number" && Number.isFinite(radius)) {
		return clampInRange(
			radius,
			TEXT_BG_RADIUS_RANGE.min,
			TEXT_BG_RADIUS_RANGE.max,
		);
	}
	return TEXT_BOX_RADIUS;
}

export function textBackgroundOpacity(
	layer: Pick<TextLayer, "backgroundOpacity">,
): number {
	"worklet";
	const opacity = layer.backgroundOpacity;
	if (typeof opacity === "number" && Number.isFinite(opacity)) {
		return clampInRange(
			opacity,
			TEXT_BG_OPACITY_RANGE.min,
			TEXT_BG_OPACITY_RANGE.max,
		);
	}
	return 1;
}

export function textLineHeight(
	layer: Pick<TextLayer, "lineHeight">,
): number | undefined {
	"worklet";
	const height = layer.lineHeight;
	if (typeof height === "number" && Number.isFinite(height)) {
		return clampInRange(
			height,
			TEXT_LINE_HEIGHT_RANGE.min,
			TEXT_LINE_HEIGHT_RANGE.max,
		);
	}
	return undefined;
}

export function textLetterSpacing(
	layer: Pick<TextLayer, "letterSpacing">,
): number {
	"worklet";
	const spacing = layer.letterSpacing;
	if (typeof spacing === "number" && Number.isFinite(spacing)) {
		return clampInRange(
			spacing,
			TEXT_LETTER_SPACING_RANGE.min,
			TEXT_LETTER_SPACING_RANGE.max,
		);
	}
	return 0;
}

export function textCaseOf(layer: Pick<TextLayer, "textCase">): TextCase {
	"worklet";
	return layer.textCase === "uppercase" ? "uppercase" : "none";
}

export type DisplayTextMap = {
	text: string;
	// `toDisplay[i]` is the display UTF-16 offset for source UTF-16 offset `i` (`0..source.length`).
	toDisplay: number[];
	// `toSource[j]` is the source UTF-16 offset for display UTF-16 offset `j` (`0..display.length`).
	toSource: number[];
};

function isHighSurrogate(code: number): boolean {
	"worklet";
	return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code: number): boolean {
	"worklet";
	return code >= 0xdc00 && code <= 0xdfff;
}

function codePointUnitCount(text: string, index: number): 1 | 2 {
	"worklet";
	if (
		index + 1 < text.length &&
		isHighSurrogate(text.charCodeAt(index)) &&
		isLowSurrogate(text.charCodeAt(index + 1))
	) {
		return 2;
	}
	return 1;
}

function clampIndex(index: number, max: number): number {
	"worklet";
	if (Number.isNaN(index) || index <= 0) return 0;
	if (index >= max) return max;
	return Math.floor(index);
}

/**
 * Formats `text` for rendering under `textCase` without mutating `layer.text`.
 * Uses locale-independent Unicode case folding per code point so surrogate-pair
 * emoji and combining marks stay intact.
 */
export function formatDisplayText(
	text: string,
	textCase: TextCase = "none",
): string {
	"worklet";
	if (textCase !== "uppercase" || text.length === 0) return text;
	let out = "";
	for (let i = 0; i < text.length; ) {
		const units = codePointUnitCount(text, i);
		const chunk = units === 2 ? text.slice(i, i + 2) : text[i];
		out += chunk.toUpperCase();
		i += units;
	}
	return out;
}

/**
 * Builds the display string and bidirectional UTF-16 offset tables between
 * `text` (edited by `HiddenTextInput`) and its rendered `textCase` form,
 * keeping caret/selection/hit-test indices aligned even when characters like
 * `"ß" -> "SS"` expand UTF-16 length.
 */
export function mapDisplayText(
	text: string,
	textCase: TextCase = "none",
): DisplayTextMap {
	"worklet";
	const len = text.length;
	if (textCase !== "uppercase" || len === 0) {
		const identity = new Array<number>(len + 1);
		for (let i = 0; i <= len; i++) identity[i] = i;
		return { text, toDisplay: identity, toSource: identity };
	}
	const toDisplay = new Array<number>(len + 1);
	const toSource: number[] = [];
	let display = "";
	for (let i = 0; i < len; ) {
		const units = codePointUnitCount(text, i);
		const chunk = units === 2 ? text.slice(i, i + 2) : text[i];
		const upper = chunk.toUpperCase();
		const d = display.length;
		const upperLen = upper.length;
		if (units === upperLen) {
			for (let u = 0; u < units; u++) {
				toDisplay[i + u] = d + u;
				toSource.push(i + u);
			}
		} else {
			for (let u = 0; u < units; u++) {
				toDisplay[i + u] = d;
			}
			for (let k = 0; k < upperLen; k++) {
				toSource.push(i);
			}
		}
		display += upper;
		i += units;
	}
	toDisplay[len] = display.length;
	toSource.push(len);
	return { text: display, toDisplay, toSource };
}

export function sourceToDisplayIndex(
	source: DisplayTextMap | string,
	index: number,
	textCase: TextCase = "uppercase",
): number {
	"worklet";
	if (typeof source === "string") {
		if (textCase !== "uppercase") return clampIndex(index, source.length);
		const mapped = mapDisplayText(source, textCase);
		return mapped.toDisplay[clampIndex(index, mapped.toDisplay.length - 1)];
	}
	return source.toDisplay[clampIndex(index, source.toDisplay.length - 1)];
}

export function displayToSourceIndex(
	source: DisplayTextMap | string,
	index: number,
	textCase: TextCase = "uppercase",
): number {
	"worklet";
	if (typeof source === "string") {
		if (textCase !== "uppercase") return clampIndex(index, source.length);
		const mapped = mapDisplayText(source, textCase);
		return mapped.toSource[clampIndex(index, mapped.toSource.length - 1)];
	}
	return source.toSource[clampIndex(index, source.toSource.length - 1)];
}

export function minTextWidth(fontSize: number): number {
	"worklet";
	return fontSize * MIN_TEXT_WIDTH_EM;
}

/** Horizontal and vertical padding added around a text block's selection box. */
export function textSelectionPadding(
	fontSize: number,
	hasBackground: boolean,
): { x: number; y: number } {
	"worklet";
	const boxX = hasBackground ? TEXT_BOX_PADDING.x : 0;
	const boxY = hasBackground ? TEXT_BOX_PADDING.y : 0;
	return {
		x: (boxX + TEXT_SELECTION_GAP) * fontSize,
		y: (boxY + TEXT_SELECTION_GAP) * fontSize,
	};
}

/** Converts a text selection box `halfWidth` back into a clamped wrap `maxWidth`. */
export function textMaxWidthFromHalfWidth(
	halfWidth: number,
	fontSize: number,
	hasBackground: boolean,
): number {
	"worklet";
	const padX = textSelectionPadding(fontSize, hasBackground).x;
	return Math.max(minTextWidth(fontSize), (halfWidth - padX) * 2);
}

export function supportsFontWeight(font: TextFont): boolean {
	return BOLD_FONT_FAMILIES[font] !== undefined;
}

export function defaultTextFontWeight(font: TextFont): TextFontWeight {
	return NATURAL_FONT_WEIGHTS[font];
}

export function resolveTextFontWeight(
	font: TextFont,
	weight?: TextFontWeight,
): TextFontWeight {
	if (!supportsFontWeight(font)) return NATURAL_FONT_WEIGHTS[font];
	return weight ?? NATURAL_FONT_WEIGHTS[font];
}

export function textFontFamily(
	font: TextFont,
	weight?: TextFontWeight,
): string {
	if (weight === "bold") {
		return BOLD_FONT_FAMILIES[font] ?? TEXT_FONT_FAMILIES[font];
	}
	return TEXT_FONT_FAMILIES[font];
}

// transform.x/y is the center of the text block in document space. Lines wrap
// at `maxWidth` (in the layer's own, unscaled space), and `\n` breaks a line.
export type TextLayer = LayerBase & {
	type: "text";
	text: string;
	font: TextFont;
	fontWeight?: TextFontWeight;
	fontSize: number;
	color: string;
	outlineColor: string | null;
	outlineWidth?: number;
	// A filled box behind each line (or unified block); null draws none.
	backgroundColor: string | null;
	backgroundStyle?: TextBackgroundStyle;
	backgroundRadius?: number;
	backgroundOpacity?: number;
	shadow?: LayerShadow | null;
	align: TextAlign;
	lineHeight?: number;
	letterSpacing?: number;
	// Non-destructive display transform; `text` retains original casing.
	textCase?: TextCase;
	maxWidth: number;
	widthMode?: TextWidthMode;
};

export type TextLayerStyle = Pick<
	TextLayer,
	| "font"
	| "fontWeight"
	| "color"
	| "outlineColor"
	| "outlineWidth"
	| "backgroundColor"
	| "backgroundStyle"
	| "backgroundRadius"
	| "backgroundOpacity"
	| "shadow"
	| "align"
	| "lineHeight"
	| "letterSpacing"
	| "textCase"
>;

/**
 * What editing can change on an existing text layer. Its size is set once
 * at creation (`fontSize`); resizing it afterwards goes through its transform.
 */
export type TextLayerEdit = Partial<Pick<TextLayer, "text"> & TextLayerStyle>;

/**
 * A new text layer's font size, relative to the shorter side of the area
 * it's placed in (the photo, or the part of it in view), so text starts out
 * looking the same on a 1080px screenshot and a 4000px camera photo. It's
 * fixed from then on: the layer's scale resizes it.
 */
export function initialFontSize(area: Size): number {
	return Math.max(1, Math.round(shortSide(area) * 0.08));
}

// Drawn faded in text being edited while it's empty, so the box reads as a
// place to type. Never part of the document.
export const TEXT_PLACEHOLDER = "Your text";

/** `layer` with the placeholder for its text while it has none. */
export function withPlaceholder<T extends { text: string }>(layer: T): T {
	return layer.text === "" ? { ...layer, text: TEXT_PLACEHOLDER } : layer;
}

export const defaultTextStyle = {
	font: "sans",
	fontWeight: "bold",
	color: "#FFFFFF",
	outlineColor: null,
	backgroundColor: null,
	shadow: softShadow(),
	align: "center",
} as const satisfies TextLayerStyle;

const REQUIRED_TEXT_STYLE_KEYS = [
	"font",
	"color",
	"outlineColor",
	"backgroundColor",
	"align",
] as const;

const OPTIONAL_TEXT_STYLE_KEYS = [
	"fontWeight",
	"outlineWidth",
	"backgroundStyle",
	"backgroundRadius",
	"backgroundOpacity",
	"shadow",
	"lineHeight",
	"letterSpacing",
	"textCase",
] as const;

/**
 * Clamps numeric Phase 3 fields and omits any optional field set to its default
 * so saved JSON and preferences stay compact and semantically identical edits
 * compare equal.
 */
export function normalizeTextLayer<T extends TextLayerStyle>(style: T): T {
	const next: T = { ...style };

	if (
		next.fontWeight === undefined ||
		!isTextFontWeight(next.fontWeight) ||
		!supportsFontWeight(next.font)
	) {
		delete next.fontWeight;
	}

	const normalizedShadow = normalizeLayerShadow(next.shadow);
	if (normalizedShadow === undefined) {
		delete next.shadow;
	} else {
		next.shadow = normalizedShadow;
	}

	if (
		typeof next.outlineWidth === "number" &&
		Number.isFinite(next.outlineWidth)
	) {
		const clamped = clampInRange(
			next.outlineWidth,
			TEXT_OUTLINE_WIDTH_RANGE.min,
			TEXT_OUTLINE_WIDTH_RANGE.max,
		);
		if (Math.abs(clamped - TEXT_OUTLINE_WIDTH[next.font]) <= DEFAULT_EPSILON) {
			delete next.outlineWidth;
		} else {
			next.outlineWidth = clamped;
		}
	} else {
		delete next.outlineWidth;
	}

	if (next.backgroundStyle === "block") {
		next.backgroundStyle = "block";
	} else {
		delete next.backgroundStyle;
	}

	if (
		typeof next.backgroundRadius === "number" &&
		Number.isFinite(next.backgroundRadius)
	) {
		const clamped = clampInRange(
			next.backgroundRadius,
			TEXT_BG_RADIUS_RANGE.min,
			TEXT_BG_RADIUS_RANGE.max,
		);
		if (Math.abs(clamped - TEXT_BOX_RADIUS) <= DEFAULT_EPSILON) {
			delete next.backgroundRadius;
		} else {
			next.backgroundRadius = clamped;
		}
	} else {
		delete next.backgroundRadius;
	}

	if (
		typeof next.backgroundOpacity === "number" &&
		Number.isFinite(next.backgroundOpacity)
	) {
		const clamped = clampInRange(
			next.backgroundOpacity,
			TEXT_BG_OPACITY_RANGE.min,
			TEXT_BG_OPACITY_RANGE.max,
		);
		if (Math.abs(clamped - 1) <= DEFAULT_EPSILON) {
			delete next.backgroundOpacity;
		} else {
			next.backgroundOpacity = clamped;
		}
	} else {
		delete next.backgroundOpacity;
	}

	if (typeof next.lineHeight === "number" && Number.isFinite(next.lineHeight)) {
		next.lineHeight = clampInRange(
			next.lineHeight,
			TEXT_LINE_HEIGHT_RANGE.min,
			TEXT_LINE_HEIGHT_RANGE.max,
		);
	} else {
		delete next.lineHeight;
	}

	if (
		typeof next.letterSpacing === "number" &&
		Number.isFinite(next.letterSpacing)
	) {
		const clamped = clampInRange(
			next.letterSpacing,
			TEXT_LETTER_SPACING_RANGE.min,
			TEXT_LETTER_SPACING_RANGE.max,
		);
		if (Math.abs(clamped) <= DEFAULT_EPSILON) {
			delete next.letterSpacing;
		} else {
			next.letterSpacing = clamped;
		}
	} else {
		delete next.letterSpacing;
	}

	if (next.textCase === "uppercase") {
		next.textCase = "uppercase";
	} else {
		delete next.textCase;
	}

	return next;
}

/**
 * Merges `patch` into `target` without letting `{ [requiredKey]: undefined }`
 * clobber required fields while allowing `{ [optionalKey]: undefined }` (or
 * default values) to clear optional Phase 3 style fields.
 */
export function applyTextStyleEdit<T extends TextLayerStyle>(
	target: T,
	patch: TextLayerEdit,
): T {
	const next: T = { ...target };
	for (const key of REQUIRED_TEXT_STYLE_KEYS) {
		const value = patch[key];
		if (value !== undefined) Object.assign(next, { [key]: value });
	}
	for (const key of OPTIONAL_TEXT_STYLE_KEYS) {
		if (key in patch) Object.assign(next, { [key]: patch[key] });
	}
	return normalizeTextLayer(next);
}

export function applyTextLayerEdit(
	layer: TextLayer,
	patch: TextLayerEdit,
): TextLayer {
	const next =
		patch.text !== undefined ? { ...layer, text: patch.text } : layer;
	return applyTextStyleEdit(next, patch);
}

/**
 * Extracts all `TextLayerStyle` fields with explicit own keys so spreading over
 * `defaultTextStyle` or an existing `TextLayer` cleanly clears omitted optional
 * overrides (e.g. `shadow` or `fontWeight`) instead of inheriting stale values.
 */
export function textLayerStylePatch(source: TextLayerStyle): TextLayerStyle {
	return {
		font: source.font,
		fontWeight: supportsFontWeight(source.font) ? source.fontWeight : undefined,
		color: source.color,
		outlineColor: source.outlineColor,
		outlineWidth: source.outlineWidth,
		backgroundColor: source.backgroundColor,
		backgroundStyle: source.backgroundStyle,
		backgroundRadius: source.backgroundRadius,
		backgroundOpacity: source.backgroundOpacity,
		shadow: source.shadow ? { ...source.shadow } : null,
		align: source.align,
		lineHeight: source.lineHeight,
		letterSpacing: source.letterSpacing,
		textCase: source.textCase,
	};
}

export function createTextLayer(
	canvas: Size,
	text: string,
	style: Partial<TextLayerStyle> = {},
	area: Rect = canvasArea(canvas),
): TextLayer {
	return normalizeTextLayer({
		type: "text",
		id: createLayerId("text"),
		text,
		fontSize: initialFontSize(area),
		...defaultTextStyle,
		...style,
		// Meme captions span most of the photo before wrapping.
		maxWidth: area.width * 0.9,
		transform: areaTransform(area),
		hidden: false,
		locked: false,
	});
}

export function isTextLayer(value: unknown): boolean {
	return (
		isFields(value) &&
		value.type === "text" &&
		typeof value.text === "string" &&
		textFonts.some((font) => font === value.font) &&
		(value.fontWeight === undefined || isTextFontWeight(value.fontWeight)) &&
		(value.widthMode === undefined || isTextWidthMode(value.widthMode)) &&
		isPositive(value.fontSize) &&
		isPositive(value.maxWidth) &&
		typeof value.color === "string" &&
		isColorOrNull(value.outlineColor) &&
		(value.outlineWidth === undefined ||
			isNumberInRange(value.outlineWidth, TEXT_OUTLINE_WIDTH_RANGE)) &&
		isColorOrNull(value.backgroundColor) &&
		(value.backgroundStyle === undefined ||
			isTextBackgroundStyle(value.backgroundStyle)) &&
		(value.backgroundRadius === undefined ||
			isNumberInRange(value.backgroundRadius, TEXT_BG_RADIUS_RANGE)) &&
		(value.backgroundOpacity === undefined ||
			isNumberInRange(value.backgroundOpacity, TEXT_BG_OPACITY_RANGE)) &&
		(value.shadow === undefined ||
			value.shadow === null ||
			isLayerShadow(value.shadow)) &&
		["left", "center", "right"].includes(value.align as string) &&
		(value.lineHeight === undefined ||
			isNumberInRange(value.lineHeight, TEXT_LINE_HEIGHT_RANGE)) &&
		(value.letterSpacing === undefined ||
			isNumberInRange(value.letterSpacing, TEXT_LETTER_SPACING_RANGE)) &&
		(value.textCase === undefined || isTextCase(value.textCase))
	);
}
