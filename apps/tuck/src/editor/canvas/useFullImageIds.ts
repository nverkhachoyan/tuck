import { useCallback, useState } from "react";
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
 * The ID of the photo being cropped, once its full file is ready to draw.
 *
 * Opening and closing the tool each mount a new view of the photo, which is
 * blank until its file has decoded. Holding both files meanwhile means it
 * always mounts with one that has.
 */
export function useCroppedLayerId(
	layer: ImageLayer | null,
	previewUri: PhotoPreviews["previewUri"],
): string | undefined {
	const handleError = useCallback((error: unknown) => {
		console.warn("Couldn't load the photo to crop", error);
	}, []);
	const full = useDecodedImage(layer?.uri ?? null, handleError, canvasPhotos);
	useDecodedImage(
		(layer && previewUri?.(layer.uri)) ?? null,
		handleError,
		canvasPhotos,
	);
	return layer && full ? layer.id : undefined;
}
