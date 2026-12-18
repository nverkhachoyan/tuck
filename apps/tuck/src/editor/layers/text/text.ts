import { type Rect, type Size, shortSide } from "../../document/geometry";
import { isColorOrNull, isFields, isPositive } from "../../document/values";
import {
	areaTransform,
	canvasArea,
	createLayerId,
	type LayerBase,
} from "../base";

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

export const MIN_TEXT_WIDTH_EM = 1.5;

// In font sizes: how far a background box reaches past each line's text,
// how round its corners are, and the gap from what's drawn to the selection.
export const TEXT_BOX_PADDING = { x: 0.3, y: 0.08 } as const;
export const TEXT_BOX_RADIUS = 0.2;
const TEXT_SELECTION_GAP = 0.2;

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

export function textWidthMode(
	layer: Pick<TextLayer, "widthMode">,
): TextWidthMode {
	return layer.widthMode ?? "auto";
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
	// A filled box behind each line; null draws none.
	backgroundColor: string | null;
	align: TextAlign;
	maxWidth: number;
	widthMode?: TextWidthMode;
};

/**
 * What editing can change on an existing text layer. Its size is set once
 * at creation (`fontSize`); resizing it afterwards goes through its transform.
 */
export type TextLayerEdit = Partial<
	Pick<
		TextLayer,
		| "text"
		| "align"
		| "font"
		| "fontWeight"
		| "color"
		| "outlineColor"
		| "backgroundColor"
	>
>;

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

export type TextLayerStyle = Pick<
	TextLayer,
	"font" | "fontWeight" | "color" | "outlineColor" | "backgroundColor" | "align"
>;

export const defaultTextStyle = {
	font: "classic",
	color: "#FFFFFF",
	outlineColor: "#000000",
	backgroundColor: null,
	align: "center",
} as const satisfies TextLayerStyle;

export function createTextLayer(
	canvas: Size,
	text: string,
	style: Partial<TextLayerStyle> = {},
	area: Rect = canvasArea(canvas),
): TextLayer {
	const { fontWeight, ...restStyle } = style;
	return {
		type: "text",
		id: createLayerId("text"),
		text,
		fontSize: initialFontSize(area),
		...defaultTextStyle,
		...restStyle,
		...(fontWeight !== undefined ? { fontWeight } : {}),
		// Meme captions span most of the photo before wrapping.
		maxWidth: area.width * 0.9,
		transform: areaTransform(area),
		hidden: false,
		locked: false,
	};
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
		isColorOrNull(value.backgroundColor) &&
		["left", "center", "right"].includes(value.align as string)
	);
}
