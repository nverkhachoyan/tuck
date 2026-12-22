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

/**
 * How many bytes of photo textures the canvas may ask for in one frame.
 *
 * Skia's `ImageProvider` keeps 128 MB (`kDefaultBudgetInBytes`) and drops the
 * least recently drawn first, so a frame that needs more uploads every photo
 * again, every frame. The rest is for masks, fills, and textures being replaced.
 */
export const PHOTO_TEXTURE_BUDGET = 112 * 1024 * 1024;

export function imageMemorySnapshot(): ImageCacheSnapshot {
	return decodedImages.snapshot();
}
