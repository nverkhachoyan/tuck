import { decodedImages } from "./decodedImages";
import type { ImageCacheSnapshot } from "./imageCache";

// On native, canvas photos share `decodedImages`; web keeps them outside
// CanvasKit's WASM heap (`canvasPhotos.web.ts`).
export { decodedImages as canvasPhotos } from "./decodedImages";

export function maxCanvasTextureSize(): number {
	return Number.POSITIVE_INFINITY;
}

export function imageMemorySnapshot(): ImageCacheSnapshot {
	return decodedImages.snapshot();
}
