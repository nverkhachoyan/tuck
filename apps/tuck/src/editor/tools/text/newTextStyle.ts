import { layerCovers } from "../../canvas/selection/layerTargets";
import type { DocumentBackground } from "../../document/background";
import type { EditorDocument } from "../../document/document";
import type { Rect } from "../../document/geometry";
import { areaTransform, canvasArea } from "../../layers/base";
import { hexLuminance, INK_ON_LIGHT } from "../../layers/shape/shape";
import {
	defaultTextStyle,
	type TextLayerStyle,
	textLayerStylePatch,
} from "../../layers/text/text";

function isLightBackground(background: DocumentBackground): boolean {
	if (background === null) return false;
	const stops: readonly string[] =
		typeof background === "string" ? [background] : background.colors;
	const total = stops.reduce((sum, stop) => sum + (hexLuminance(stop) ?? 0), 0);
	return total / stops.length > 0.5;
}

/**
 * The style new text starts in: the remembered one, or dark with no shadow where
 * the default white would be lost on the bare canvas. Never remembered itself.
 */
export function newTextStyle(
	document: EditorDocument,
	remembered: TextLayerStyle,
	area: Rect = canvasArea(document),
): TextLayerStyle {
	const style = textLayerStylePatch(remembered);
	const plainWhite =
		style.color.toUpperCase() === defaultTextStyle.color &&
		style.outlineColor === null &&
		style.backgroundColor === null;
	if (!plainWhite || !isLightBackground(document.background)) return style;
	// Where `createTextLayer` centers the text.
	const center = areaTransform(area);
	const covered = document.layers.some(
		(layer) => !layer.hidden && layerCovers(layer, center),
	);
	return covered ? style : { ...style, color: INK_ON_LIGHT, shadow: null };
}
