import { useState } from "react";
import { PixelRatio, Platform } from "react-native";
import type { ImageLayer } from "../layers/image/image";
import type { Layer } from "../layers/layer";
import {
	type FullImageView,
	fullImageLayerIds,
} from "../render/imageResolution";
import {
	canvasPhotos,
	maxCanvasTextureSize,
	PHOTO_TEXTURE_BUDGET,
} from "../render/photoCaches";
import { useDecodedImage } from "../render/useDecodedImage";

const NO_FULL_IMAGES: ReadonlySet<string> = new Set();

export type PhotoPreviews = {
	previewUri?: (uri: string) => string | null;
	previewLongSide?: number;
};

/**
 * Which photos a canvas draws from their full file rather than their preview.
 * Null for `view` before the canvas has a size.
 */
export function useFullImageIds(
	layers: readonly Layer[],
	{ previewUri, previewLongSide }: PhotoPreviews,
	view: Pick<
		FullImageView,
		| "viewScale"
		| "visibleDocument"
		| "visibleFrame"
		| "drawnArea"
		| "croppedLayerId"
	> | null,
): ReadonlySet<string> {
	const [ids, setIds] = useState(NO_FULL_IMAGES);
	const next =
		view && previewUri && previewLongSide
			? fullImageLayerIds(layers, ids, {
					...view,
					pixelRatio:
						Platform.OS === "web"
							? window.devicePixelRatio || 1
							: PixelRatio.get(),
					hasPreview: (uri) => previewUri(uri) !== null,
					previewLongSide,
					maxTextureSize: maxCanvasTextureSize(),
					textureBudget: PHOTO_TEXTURE_BUDGET,
				})
			: NO_FULL_IMAGES;
	if (next !== ids) setIds(next);
	return next;
}

/**
 * The ID of the photo being cropped, once its full file is ready to draw: opening the
 * tool mounts a new view of the photo, which should have a decoded file from the start.
 */
export function useCroppedLayerId(
	layer: ImageLayer | null,
): string | undefined {
	const full = useDecodedImage(
		layer?.uri ?? null,
		handleCroppedError,
		canvasPhotos,
	);
	return layer && full ? layer.id : undefined;
}

/**
 * Goes inside a `<Canvas>` while a photo is cropped: keeps its preview decoded for the
 * view that closing the tool mounts. That happens in Skia's React tree, some frames
 * after the app's has closed the tool, so a hold in the app's could be gone by then.
 */
export function HeldPreview({ uri }: { uri: string }) {
	useDecodedImage(uri, handleCroppedError, canvasPhotos);
	return null;
}

function handleCroppedError(error: unknown) {
	console.warn("Couldn't load the photo to crop", error);
}
