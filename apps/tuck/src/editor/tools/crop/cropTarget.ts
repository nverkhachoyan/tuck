import { canCropImage, type ImageLayer } from "../../layers/image/image";
import type { Layer } from "../../layers/layer";

/** The photo a general Crop button crops; null means it crops the canvas. */
export function photoToCrop(selected: readonly Layer[]): ImageLayer | null {
	const [only] = selected;
	return selected.length === 1 &&
		only.type === "image" &&
		!only.hidden &&
		canCropImage(only)
		? only
		: null;
}
