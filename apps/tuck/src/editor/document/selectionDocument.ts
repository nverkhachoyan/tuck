import { imageShadowScale } from "../layers/image/image";
import type { Layer } from "../layers/layer";
import { layersToCopy, overlappingRedactionsAbove } from "../layers/layerEdits";
import { loupeShadowScale } from "../layers/loupe/loupe";
import {
	hasLayerShadow,
	type LayerShadow,
	shadowReach,
} from "../layers/shadow";
import { roughClipMargin } from "../layers/shape/roughPath";
import { shapeShadowScale } from "../layers/shape/shape";
import { shapeBox } from "../layers/shape/shapeGeometry";
import { spotlightBorderWidth } from "../layers/spotlight/spotlight";
import type { EditorDocument } from "./document";
import { type Box, type Point, toDocumentSpace } from "./geometry";

type Margins = {
	left: number;
	top: number;
	right: number;
	bottom: number;
};

const AA_MARGIN = 1;

function layerMargins(layer: Layer): Margins {
	const margins: Margins = { left: 0, top: 0, right: 0, bottom: 0 };
	let shadowScale: number | null = null;
	let shadow: LayerShadow | null | undefined;
	switch (layer.type) {
		case "text":
			shadowScale = layer.fontSize;
			shadow = layer.shadow;
			break;
		case "image":
			shadowScale = imageShadowScale(layer);
			shadow = layer.shadow;
			break;
		case "shape":
			shadowScale = shapeShadowScale(layer);
			shadow = layer.shadow;
			break;
		case "loupe":
			shadowScale = loupeShadowScale(layer.width, layer.height);
			shadow = layer.shadow;
			break;
		default:
			break;
	}
	if (shadowScale !== null && hasLayerShadow(shadow)) {
		const reach = shadowReach(shadow, shadowScale);
		margins.left = reach.left + AA_MARGIN;
		margins.top = reach.top + AA_MARGIN;
		margins.right = reach.right + AA_MARGIN;
		margins.bottom = reach.bottom + AA_MARGIN;
	}
	if (layer.type === "shape") {
		const box = shapeBox(layer);
		const pad =
			layer.strokeStyle === "rough"
				? roughClipMargin(
						layer.shape,
						box.halfWidth,
						box.halfHeight,
						layer.strokeWidth,
					)
				: Math.ceil(layer.strokeWidth / 2) + AA_MARGIN;
		margins.left += pad;
		margins.top += pad;
		margins.right += pad;
		margins.bottom += pad;
	}
	if (layer.type === "spotlight") {
		const border = spotlightBorderWidth(layer);
		if (border > 0) {
			const pad = Math.ceil(border / 2);
			margins.left += pad;
			margins.top += pad;
			margins.right += pad;
			margins.bottom += pad;
		}
	}
	return margins;
}

export function documentFromSelection(
	document: EditorDocument,
	selectedLayerIds: readonly string[],
	boundsOf: (layer: Layer) => Box,
): EditorDocument | null {
	const copied = layersToCopy(document, selectedLayerIds).filter(
		(layer) => !layer.hidden,
	);
	if (copied.length === 0) return null;
	const selected = new Set(selectedLayerIds);
	const boundsLayers = copied.filter((layer) => selected.has(layer.id));
	if (boundsLayers.length === 0) return null;
	const covers = overlappingRedactionsAbove(document, copied, boundsOf);
	const included = new Set([
		...copied.map((layer) => layer.id),
		...covers.map((layer) => layer.id),
	]);
	const layers = document.layers.filter((layer) => included.has(layer.id));

	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const layer of boundsLayers) {
		const { halfWidth, halfHeight } = boundsOf(layer);
		const { left, top, right, bottom } = layerMargins(layer);
		const corners: Point[] = [
			{ x: -halfWidth - left, y: -halfHeight - top },
			{ x: halfWidth + right, y: -halfHeight - top },
			{ x: halfWidth + right, y: halfHeight + bottom },
			{ x: -halfWidth - left, y: halfHeight + bottom },
		];
		for (const corner of corners) {
			const point = toDocumentSpace(layer.transform, corner);
			minX = Math.min(minX, point.x);
			minY = Math.min(minY, point.y);
			maxX = Math.max(maxX, point.x);
			maxY = Math.max(maxY, point.y);
		}
	}

	const originX = Math.floor(minX);
	const originY = Math.floor(minY);
	const width = Math.max(1, Math.ceil(maxX) - originX);
	const height = Math.max(1, Math.ceil(maxY) - originY);
	return {
		width,
		height,
		background: null,
		groups: [],
		layers: layers.map((layer) => ({
			...layer,
			transform: {
				...layer.transform,
				x: layer.transform.x - originX,
				y: layer.transform.y - originY,
			},
		})),
	};
}
