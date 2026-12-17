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

// Each part an older build or a damaged save got wrong is the default's. An
// outline or box saved as off stays off.
export function parseTextStyle(saved: unknown): TextLayerStyle {
	if (typeof saved !== "object" || saved === null) return defaultTextStyle;
	const { font, color, outlineColor, backgroundColor, align } = saved as Record<
		string,
		unknown
	>;
	const optionalColor = (value: unknown, fallback: string | null) =>
		value === null || isHexColor(value) ? value : fallback;
	return {
		font: textFonts.find((each) => each === font) ?? defaultTextStyle.font,
		color: isHexColor(color) ? color : defaultTextStyle.color,
		outlineColor: optionalColor(outlineColor, defaultTextStyle.outlineColor),
		backgroundColor: optionalColor(
			backgroundColor,
			defaultTextStyle.backgroundColor,
		),
		align: ALIGNS.find((each) => each === align) ?? defaultTextStyle.align,
	};
}

export function withTextEdit(
	style: TextLayerStyle,
	edit: TextLayerEdit,
): TextLayerStyle {
	const next = { ...style };
	for (const key of Object.keys(style) as (keyof TextLayerStyle)[]) {
		const value = edit[key];
		if (value !== undefined) Object.assign(next, { [key]: value });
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
