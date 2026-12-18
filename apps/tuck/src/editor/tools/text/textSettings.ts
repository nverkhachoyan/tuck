import { isHexColor } from "../../../ui/color/color";
import {
	ALIGN_ICONS,
	ALIGN_NAMES,
	ALIGNS,
	alignLabel,
	NEXT_ALIGN,
} from "../../controls/TextControls";
import {
	clampShapeLabelFontSize,
	DEFAULT_SHAPE_LABEL_ALIGN,
	DEFAULT_SHAPE_LABEL_FONT,
	type ShapeEdit,
	type ShapeLabelStyle,
	type ShapeLabelStyleEdit,
} from "../../layers/shape/shape";
import {
	defaultTextStyle,
	isTextFontWeight,
	supportsFontWeight,
	type TextFont,
	type TextLayer,
	type TextLayerEdit,
	type TextLayerStyle,
	textFonts,
} from "../../layers/text/text";

export { ALIGN_ICONS, ALIGN_NAMES, ALIGNS, alignLabel, NEXT_ALIGN };

export type TextColorKey = "color" | "outlineColor" | "backgroundColor";

export const COLOR_NAMES: Record<TextColorKey, string> = {
	color: "Text color",
	outlineColor: "Outline",
	backgroundColor: "Box",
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
// outline or box saved as off stays off.
export function parseTextStyle(saved: unknown): TextLayerStyle {
	if (typeof saved !== "object" || saved === null) return defaultTextStyle;
	const { font, fontWeight, color, outlineColor, backgroundColor, align } =
		saved as Record<string, unknown>;
	const optionalColor = (value: unknown, fallback: string | null) =>
		value === null || isHexColor(value) ? value : fallback;
	const parsedFont =
		textFonts.find((each) => each === font) ?? defaultTextStyle.font;
	const parsedWeight =
		supportsFontWeight(parsedFont) && isTextFontWeight(fontWeight)
			? fontWeight
			: undefined;
	return {
		font: parsedFont,
		...(parsedWeight !== undefined ? { fontWeight: parsedWeight } : {}),
		color: isHexColor(color) ? color : defaultTextStyle.color,
		outlineColor: optionalColor(outlineColor, defaultTextStyle.outlineColor),
		backgroundColor: optionalColor(
			backgroundColor,
			defaultTextStyle.backgroundColor,
		),
		align: ALIGNS.find((each) => each === align) ?? defaultTextStyle.align,
	};
}

const TEXT_STYLE_KEYS = [
	"font",
	"color",
	"outlineColor",
	"backgroundColor",
	"align",
] as const;

export function withTextEdit(
	style: TextLayerStyle,
	edit: TextLayerEdit,
): TextLayerStyle {
	const next: TextLayerStyle = { ...style };
	for (const key of TEXT_STYLE_KEYS) {
		const value = edit[key];
		if (value !== undefined) Object.assign(next, { [key]: value });
	}
	if ("fontWeight" in edit) {
		if (edit.fontWeight !== undefined && isTextFontWeight(edit.fontWeight)) {
			next.fontWeight = edit.fontWeight;
		} else {
			delete next.fontWeight;
		}
	}
	if (!supportsFontWeight(next.font)) {
		delete next.fontWeight;
	}
	return next;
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
