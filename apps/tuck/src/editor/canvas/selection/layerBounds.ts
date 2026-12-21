import type { Box } from "../../document/geometry";
import { assertNever } from "../../document/values";
import { imageFrameBounds } from "../../layers/image/image";
import type { Layer } from "../../layers/layer";
import { loupeVisualBounds } from "../../layers/loupe/loupe";
import { shapeBox, shapeVisualBox } from "../../layers/shape/shapeGeometry";
import { drawingBox } from "../../layers/strokes";
import { textLayerBounds } from "../../layers/text/textLayerLayout";

/** Layer-space box centered on the origin; `minPadding` only widens it. */
export function layerBounds(layer: Layer, minPadding = 0): Box {
	switch (layer.type) {
		case "text":
			return textLayerBounds(layer, minPadding);
		case "image": {
			const { width, height } = imageFrameBounds(layer);
			return padded(
				{ halfWidth: width / 2, halfHeight: height / 2 },
				minPadding,
			);
		}
		case "drawing":
			return padded(drawingBox(layer), minPadding);
		case "redaction":
			return layer.shape === "strokes"
				? padded(drawingBox(layer), minPadding)
				: padded(
						{ halfWidth: layer.width / 2, halfHeight: layer.height / 2 },
						minPadding,
					);
		case "shape":
			return padded(shapeBox(layer), minPadding);
		case "spotlight":
		case "loupe":
			return padded(
				{ halfWidth: layer.width / 2, halfHeight: layer.height / 2 },
				minPadding,
			);
		default:
			return assertNever(layer);
	}
}

/**
 * Layer-space box covering every rendered pixel of `layer`, including callout
 * tails extending outside the bubble's resize box.
 */
export function layerVisualBounds(layer: Layer, minPadding = 0): Box {
	if (layer.type === "shape") {
		return padded(shapeVisualBox(layer), minPadding);
	}
	if (layer.type === "loupe") {
		return padded(loupeVisualBounds(layer), minPadding);
	}
	return layerBounds(layer, minPadding);
}

function padded({ halfWidth, halfHeight }: Box, padding: number): Box {
	return { halfWidth: halfWidth + padding, halfHeight: halfHeight + padding };
}
