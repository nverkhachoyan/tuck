import {
	type LayerShadow,
	normalizeLayerShadow,
	shadowsEqual,
	softShadow,
} from "../../layers/shadow";
import {
	resolveTextFontWeight,
	type TextLayerEdit,
	type TextLayerStyle,
	textBackgroundOpacity,
	textBackgroundRadius,
	textBackgroundStyle,
	textCaseOf,
	textLetterSpacing,
	textLineHeight,
	textOutlineWidth,
} from "../../layers/text/text";

export const textPresetIds = [
	"clean",
	"caption",
	"pill",
	"label",
	"highlight",
] as const;

export type TextPresetId = (typeof textPresetIds)[number];

export type TextPresetStyle = Omit<TextLayerStyle, "align">;

export type TextPreset = {
	id: TextPresetId;
	label: string;
	style: TextPresetStyle;
};

const MATCH_EPSILON = 1e-6;

export const TEXT_PRESETS: readonly TextPreset[] = [
	{
		id: "clean",
		label: "Clean",
		style: {
			font: "sans",
			fontWeight: "bold",
			color: "#FFFFFF",
			outlineColor: null,
			backgroundColor: null,
			shadow: softShadow(),
		},
	},
	{
		id: "caption",
		label: "Caption",
		style: {
			font: "classic",
			color: "#FFFFFF",
			outlineColor: "#000000",
			backgroundColor: null,
			shadow: null,
		},
	},
	{
		id: "pill",
		label: "Pill",
		style: {
			font: "sans",
			fontWeight: "bold",
			color: "#FFFFFF",
			outlineColor: null,
			backgroundColor: "#18191A",
			backgroundStyle: "block",
			backgroundRadius: 0.45,
			shadow: softShadow(),
		},
	},
	{
		id: "label",
		label: "Label",
		style: {
			font: "mono",
			fontWeight: "bold",
			color: "#FFFFFF",
			outlineColor: null,
			backgroundColor: "#18191A",
			backgroundStyle: "block",
			backgroundRadius: 0.15,
			backgroundOpacity: 0.85,
			shadow: null,
		},
	},
	{
		id: "highlight",
		label: "Highlight",
		style: {
			font: "serif",
			color: "#18191A",
			outlineColor: null,
			backgroundColor: "#FFD60A",
			backgroundStyle: "lines",
			backgroundRadius: 0.12,
			shadow: null,
		},
	},
];

function resolvePreset(preset: TextPreset | TextPresetId): TextPreset {
	if (typeof preset !== "string") return preset;
	const found = TEXT_PRESETS.find((candidate) => candidate.id === preset);
	if (!found) {
		throw new Error(`Unknown text preset: ${preset}`);
	}
	return found;
}

/**
 * Atomic `TextLayerEdit` that resets every non-alignment style field to
 * `preset`, clearing any previous optional overrides while preserving the
 * layer's `text` and `align`.
 */
export function textPresetEdit(
	preset: TextPreset | TextPresetId,
): TextLayerEdit {
	const { style } = resolvePreset(preset);
	return {
		font: style.font,
		fontWeight: style.fontWeight,
		color: style.color,
		outlineColor: style.outlineColor,
		outlineWidth: style.outlineWidth,
		backgroundColor: style.backgroundColor,
		backgroundStyle: style.backgroundStyle,
		backgroundRadius: style.backgroundRadius,
		backgroundOpacity: style.backgroundOpacity,
		shadow: style.shadow ? { ...style.shadow } : null,
		lineHeight: style.lineHeight,
		letterSpacing: style.letterSpacing,
		textCase: style.textCase,
	};
}

function sameColor(a: string | null, b: string | null): boolean {
	if (a === null || b === null) return a === b;
	return a.toUpperCase() === b.toUpperCase();
}

function sameShadow(
	a: LayerShadow | null | undefined,
	b: LayerShadow | null | undefined,
): boolean {
	const left = normalizeLayerShadow(a);
	const right = normalizeLayerShadow(b);
	if (!left && !right) return true;
	if (!left || !right) return false;
	return shadowsEqual(
		{ ...left, color: left.color.toUpperCase() },
		{ ...right, color: right.color.toUpperCase() },
	);
}

function sameLineHeight(a: number | undefined, b: number | undefined): boolean {
	if (a === undefined || b === undefined) return a === b;
	return Math.abs(a - b) <= MATCH_EPSILON;
}

/**
 * Returns the `TextPresetId` whose visual style matches `layer` (ignoring
 * `text` and `align`), or `null` if any style field was customized.
 */
export function matchingTextPreset(
	layer: TextPresetStyle,
): TextPresetId | null {
	for (const preset of TEXT_PRESETS) {
		const target = preset.style;
		if (
			layer.font === target.font &&
			resolveTextFontWeight(layer.font, layer.fontWeight) ===
				resolveTextFontWeight(target.font, target.fontWeight) &&
			sameColor(layer.color, target.color) &&
			sameColor(layer.outlineColor, target.outlineColor) &&
			Math.abs(textOutlineWidth(layer) - textOutlineWidth(target)) <=
				MATCH_EPSILON &&
			sameColor(layer.backgroundColor, target.backgroundColor) &&
			textBackgroundStyle(layer) === textBackgroundStyle(target) &&
			Math.abs(textBackgroundRadius(layer) - textBackgroundRadius(target)) <=
				MATCH_EPSILON &&
			Math.abs(textBackgroundOpacity(layer) - textBackgroundOpacity(target)) <=
				MATCH_EPSILON &&
			sameShadow(layer.shadow, target.shadow) &&
			sameLineHeight(textLineHeight(layer), textLineHeight(target)) &&
			Math.abs(textLetterSpacing(layer) - textLetterSpacing(target)) <=
				MATCH_EPSILON &&
			textCaseOf(layer) === textCaseOf(target)
		) {
			return preset.id;
		}
	}
	return null;
}
