import { isHexColor } from "../../../ui/color/color.ts";
import {
	defaultTextStyle,
	type TextAlign,
	type TextLayer,
	type TextLayerEdit,
	type TextLayerStyle,
	textFonts,
} from "../../layers/text/text.ts";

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

export const ALIGNS: TextAlign[] = ["left", "center", "right"];

export const NEXT_ALIGN: Record<TextAlign, TextAlign> = {
	left: "center",
	center: "right",
	right: "left",
};

export const ALIGN_ICONS = {
	left: "format-align-left",
	center: "format-align-center",
	right: "format-align-right",
} as const satisfies Record<TextAlign, string>;

export const ALIGN_NAMES: Record<TextAlign, string> = {
	left: "Left",
	center: "Center",
	right: "Right",
};

export function alignLabel(align: TextAlign) {
	return `Alignment: ${ALIGN_NAMES[align]}`;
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
