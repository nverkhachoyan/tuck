import { ImageFormat } from "react-native-skia";
import { writeTemporaryPng } from "@/platform/temporaryFile";
import {
	type Box,
	groupBounds,
	type Rect,
	rectFromCorners,
	type Size,
} from "../document/geometry";
import { isClippedToCanvas, type Layer } from "../layers/layer";
import { renderLayers } from "../render/renderDocument";
import {
	fullSizeLayer,
	newStickerId,
	SAVED_STICKER_MAX_SIDE,
	type SavedSticker,
	type StickerImage,
} from "./savedStickers";
import { addSticker } from "./stickerStorage";

type Listener = (sticker: SavedSticker) => void;

const listeners = new Set<Listener>();

/**
 * Keeps `image`, whose URI it takes over, as a new saved sticker, and tells
 * whoever lists the stickers (`onStickerSaved`). Throws if it fails.
 */
export async function saveSticker(image: StickerImage): Promise<SavedSticker> {
	const now = Date.now();
	const sticker: SavedSticker = {
		id: newStickerId(now),
		width: image.width,
		height: image.height,
		opaque: image.opaque,
		usedAt: now,
	};
	await addSticker(sticker, image.uri);
	for (const listener of listeners) listener(sticker);
	return sticker;
}

/** Calls `listener` with each sticker saved from now on, until unsubscribed. */
export function onStickerSaved(listener: Listener): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/**
 * The layers as one sticker's image, just as they're shown on a `canvasSize`
 * canvas, trimmed to what they draw on a transparent background. Without a
 * canvas size, a layer alone is drawn whole.
 */
export async function drawSticker(
	layers: readonly Layer[],
	boundsOf: (layer: Layer) => Box,
	canvasSize?: Size,
	trimLayers?: readonly Layer[],
): Promise<StickerImage> {
	const measured = trimLayers && trimLayers.length > 0 ? trimLayers : layers;
	const alone = layers.length === 1;
	const singleMeasured = measured.length === 1;
	// The canvas crops the photo, so it stays in place even alone. Any other
	// layer alone is moved off the canvas to draw at its full size.
	const inPlace =
		canvasSize && (!alone || isClippedToCanvas(layers[0]))
			? canvasSize
			: undefined;
	const drawn = alone && !inPlace ? layers.map(fullSizeLayer) : [...layers];
	const measuredDrawn = alone && !inPlace ? drawn : [...measured];
	const bounds = groupBounds(
		measuredDrawn.map((layer) => ({
			transform: layer.transform,
			box: boundsOf(layer),
		})),
	);
	if (!bounds) throw new Error("Nothing is selected.");
	const { transform, box } = bounds;
	const area = {
		x: transform.x - box.halfWidth,
		y: transform.y - box.halfHeight,
		width: box.halfWidth * 2,
		height: box.halfHeight * 2,
	};
	const [first] = measuredDrawn;
	const image = await renderLayers(
		drawn,
		// Trimming leaves a margin, which would be empty past the canvas's edge.
		singleMeasured && inPlace && isClippedToCanvas(first)
			? withinCanvas(area, inPlace)
			: area,
		{
			maxSide: SAVED_STICKER_MAX_SIDE,
			// A photo has no more detail than its own pixels. The rest draws sharp
			// at any size, so a small one still makes a sticker to use large.
			maxScale:
				singleMeasured && first.type === "image"
					? 1 / Math.max(first.transform.scaleX, first.transform.scaleY)
					: Infinity,
		},
		inPlace,
		measuredDrawn.length < drawn.length ? measuredDrawn : undefined,
	);
	try {
		return {
			uri: writeTemporaryPng(await image.encodeToBytes(ImageFormat.PNG)),
			width: image.width(),
			height: image.height(),
			opaque: false,
		};
	} finally {
		image.dispose();
	}
}

// Empty, at the canvas's edge, when `area` is all outside it.
function withinCanvas(area: Rect, { width, height }: Size): Rect {
	const clamp = (value: number, max: number) =>
		Math.min(max, Math.max(0, value));
	return rectFromCorners(
		{ x: clamp(area.x, width), y: clamp(area.y, height) },
		{
			x: clamp(area.x + area.width, width),
			y: clamp(area.y + area.height, height),
		},
	);
}
