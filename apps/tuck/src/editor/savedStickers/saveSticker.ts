import { ImageFormat } from "react-native-skia";
import { writeTemporaryPng } from "@/platform/temporaryFile";
import { type Box, groupBounds, type Size } from "../document/geometry";
import type { Layer } from "../layers/layer";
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
 * The layers as one sticker's image, just as they're shown, trimmed to what they
 * draw on a transparent background.
 */
export async function drawSticker(
	layers: readonly Layer[],
	boundsOf: (layer: Layer) => Box,
	canvasSize: Size,
): Promise<StickerImage> {
	const alone = layers.length === 1;
	const drawn = alone ? layers.map(fullSizeLayer) : [...layers];
	const bounds = groupBounds(
		drawn.map((layer) => ({
			transform: layer.transform,
			box: boundsOf(layer),
		})),
	);
	if (!bounds) throw new Error("Nothing is selected.");
	const { transform, box } = bounds;
	const image = await renderLayers(
		drawn,
		{
			x: transform.x - box.halfWidth,
			y: transform.y - box.halfHeight,
			width: box.halfWidth * 2,
			height: box.halfHeight * 2,
		},
		{
			maxSide: SAVED_STICKER_MAX_SIDE,
			// A photo has no more detail than its own pixels. The rest draws sharp
			// at any size, so a small one still makes a sticker to use large.
			maxScale: alone && drawn[0].type === "image" ? 1 : Infinity,
		},
		// A layer alone is moved off the canvas to draw at its full size.
		alone ? undefined : canvasSize,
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
