import { decodedImages } from "./decodedImages";
import type { ImageCacheSnapshot } from "./imageCache";

// On native, the canvas and offscreen drawing share `decodedImages`, so export
// reuses a photo the canvas already holds. Web keeps a cache for each, outside
// CanvasKit's WASM heap (`photoCaches.web.ts`).
export {
	decodedImages as canvasPhotos,
	decodedImages as offscreenPhotos,
} from "./decodedImages";

export function maxCanvasTextureSize(): number {
	return Number.POSITIVE_INFINITY;
}

export function imageMemorySnapshot(): ImageCacheSnapshot {
	return decodedImages.snapshot();
}
