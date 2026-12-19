import { isHexColor } from "../../../ui/color/color";
import {
	ALIGN_ICONS,
	ALIGN_NAMES,
	ALIGNS,
	alignLabel,
	NEXT_ALIGN,
} from "../../controls/TextControls";
import { normalizeLayerShadow } from "../../layers/shadow";
import {
	clampShapeLabelFontSize,
	DEFAULT_SHAPE_LABEL_ALIGN,
	DEFAULT_SHAPE_LABEL_FONT,
	type ShapeEdit,
	type ShapeLabelStyle,
	type ShapeLabelStyleEdit,
} from "../../layers/shape/shape";
import {
	applyTextStyleEdit,
	defaultTextStyle,
	isTextBackgroundStyle,
	isTextCase,
	isTextFontWeight,
	normalizeTextLayer,
	supportsFontWeight,
	type TextFont,
	type TextLayer,
	type TextLayerEdit,
	type TextLayerStyle,
	textFonts,
} from "../../layers/text/text";

export { ALIGN_ICONS, ALIGN_NAMES, ALIGNS, alignLabel, NEXT_ALIGN };

export type TextColorKey = "color" | "outlineColor" | "backgroundColor";
export type TextPickerKey = TextColorKey | "shadowColor";

export const COLOR_NAMES: Record<TextColorKey, string> = {
	color: "Text color",
	outlineColor: "Outline",
	backgroundColor: "Box",
};

export const PICKER_NAMES: Record<TextPickerKey, string> = {
	...COLOR_NAMES,
	shadowColor: "Shadow",
};

// In document pixels, as the layer is scaled.
export function textSize(layer: Pick<TextLayer, "fontSize" | "transform">) {
	return layer.fontSize * Math.abs(layer.transform.scaleY);
}

// Clears `fontWeight` when switching to a single-weight display face so stale
// weights never linger on the layer or reactivate on a later font switch.
export function fontEdit(font: TextFont): TextLayerEdit {
	return supportsFontWeight(font) ? { font } : { font, fontWeight: undefined };
}

// Each part an older build or a damaged save got wrong is the default's. An
// outline, box, or shadow saved as off (or omitted in older saves) stays off.
export function parseTextStyle(saved: unknown): TextLayerStyle {
	if (typeof saved !== "object" || saved === null || Array.isArray(saved)) {
		return normalizeTextLayer({
			...defaultTextStyle,
			shadow: defaultTextStyle.shadow
				? { ...defaultTextStyle.shadow }
				: undefined,
		});
	}
	const {
		font,
		fontWeight,
		color,
		outlineColor,
		outlineWidth,
		backgroundColor,
		backgroundStyle,
		backgroundRadius,
		backgroundOpacity,
		shadow,
		align,
		lineHeight,
		letterSpacing,
		textCase,
	} = saved as Record<string, unknown>;
	const optionalColor = (value: unknown, fallback: string | null) =>
		value === null || isHexColor(value) ? value : fallback;
	const parsedFont =
		textFonts.find((each) => each === font) ?? defaultTextStyle.font;
	const parsedShadow = normalizeLayerShadow(shadow as TextLayerStyle["shadow"]);
	return normalizeTextLayer({
		font: parsedFont,
		fontWeight: isTextFontWeight(fontWeight) ? fontWeight : undefined,
		color: isHexColor(color) ? color : defaultTextStyle.color,
		outlineColor: optionalColor(outlineColor, defaultTextStyle.outlineColor),
		outlineWidth: typeof outlineWidth === "number" ? outlineWidth : undefined,
		backgroundColor: optionalColor(
			backgroundColor,
			defaultTextStyle.backgroundColor,
		),
		backgroundStyle: isTextBackgroundStyle(backgroundStyle)
			? backgroundStyle
			: undefined,
		backgroundRadius:
			typeof backgroundRadius === "number" ? backgroundRadius : undefined,
		backgroundOpacity:
			typeof backgroundOpacity === "number" ? backgroundOpacity : undefined,
		shadow:
			parsedShadow && isHexColor(parsedShadow.color) ? parsedShadow : undefined,
		align: ALIGNS.find((each) => each === align) ?? defaultTextStyle.align,
		lineHeight: typeof lineHeight === "number" ? lineHeight : undefined,
		letterSpacing:
			typeof letterSpacing === "number" ? letterSpacing : undefined,
		textCase: isTextCase(textCase) ? textCase : undefined,
	});
}

export function withTextEdit(
	style: TextLayerStyle,
	edit: TextLayerEdit,
): TextLayerStyle {
	return applyTextStyleEdit(style, edit);
}

/** Merges a live style edit into an in-place shape label draft (preserving overrides even while empty). */
export function applyShapeLabelStyleDraft(
	current: ShapeLabelStyle | undefined,
	patch: ShapeLabelStyleEdit,
): ShapeLabelStyle | undefined {
	const next: ShapeLabelStyle = { ...(current ?? {}) };
	if (patch.font !== undefined) {
		if (patch.font === DEFAULT_SHAPE_LABEL_FONT) delete next.font;
		else next.font = patch.font;
	}
	if (patch.align !== undefined) {
		if (patch.align === DEFAULT_SHAPE_LABEL_ALIGN) delete next.align;
		else next.align = patch.align;
	}
	if (patch.color === null) {
		delete next.color;
	} else if (patch.color !== undefined) {
		next.color = patch.color;
	}
	if (patch.fontSize === null) {
		delete next.fontSize;
	} else if (
		patch.fontSize !== undefined &&
		Number.isFinite(patch.fontSize) &&
		patch.fontSize > 0
	) {
		next.fontSize = clampShapeLabelFontSize(patch.fontSize);
	}
	return Object.keys(next).length > 0 ? next : undefined;
}

/** Converts an in-place shape label draft into one atomic `ShapeEdit` on commit. */
export function shapeLabelCommitEdit(
	text: string,
	labelStyle: ShapeLabelStyle | undefined,
): ShapeEdit {
	const trimmed = text.trim();
	if (trimmed.length === 0) {
		return { label: null, labelStyle: null };
	}
	return {
		label: trimmed,
		labelStyle: {
			font: labelStyle?.font ?? DEFAULT_SHAPE_LABEL_FONT,
			align: labelStyle?.align ?? DEFAULT_SHAPE_LABEL_ALIGN,
			color: labelStyle?.color ?? null,
			fontSize: labelStyle?.fontSize ?? null,
		},
	};
}
