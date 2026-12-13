import { getSharedWebGLContext } from "react-native-skia/lib/module/skia/web/SharedWebGLContext";
import { afterSkiaDraws, decodedImages } from "./decodedImages";
import { createImageCache, type ImageCacheSnapshot } from "./imageCache";
import { decodePhoto } from "./offscreenPhotos.web";

// Browser-decoded GPU photos for interactive `<Canvas>` views (shared WebGL
// context). Kept separate from `offscreenPhotos` (own WebGL context) and from
// `decodedImages` (WASM heap, which never shrinks).
export const canvasPhotos = createImageCache(decodePhoto, afterSkiaDraws);

let cachedMaxTextureSize: number | null = null;

export function maxCanvasTextureSize(): number {
	if (cachedMaxTextureSize !== null) return cachedMaxTextureSize;
	const shared = getSharedWebGLContext(CanvasKit);
	const gl = shared?.gl;
	if (!gl || gl.isContextLost()) return 0;
	const limit: unknown = gl.getParameter(gl.MAX_TEXTURE_SIZE);
	if (typeof limit === "number" && limit > 0) {
		cachedMaxTextureSize = limit;
		return limit;
	}
	return 0;
}

export function imageMemorySnapshot(): ImageCacheSnapshot {
	const raster = decodedImages.snapshot();
	const photos = canvasPhotos.snapshot();
	return {
		count: raster.count + photos.count,
		bytes: raster.bytes + photos.bytes,
	};
}
