import { type SkImage, Skia } from "react-native-skia";
import { getSharedWebGLContext } from "react-native-skia/lib/module/skia/web/SharedWebGLContext";
import { measurePerfSpan } from "../../platform/perf";
import { decodedImages } from "./decodedImages";
import { createImageCache, type ImageCacheSnapshot } from "./imageCache";
import { afterSkiaDraws } from "./skiaMemory";

/**
 * A photo decoded by the browser, as an image that uploads it straight to
 * the GPU of whatever surface draws it. CanvasKit's own decode keeps the
 * pixels in its WebAssembly heap, which can grow but never shrink, so a
 * few full-size photos for an export held hundreds of megabytes until the
 * tab reloaded. Only a GPU surface can draw this image, and nothing can
 * read its pixels back.
 */
async function decodePhoto(uri: string): Promise<SkImage> {
	return measurePerfSpan("tuck:image-decode", async () => {
		const response = await fetch(uri);
		if (!response.ok) throw new Error("Couldn't read the image.");
		const bitmap = await createImageBitmap(await response.blob(), {
			premultiplyAlpha: "none",
		}).catch(() => {
			throw new Error("Couldn't decode the image.");
		});
		const image = Skia.Image.MakeFromNativeBuffer(bitmap);
		// CanvasKit closes only a `VideoFrame` it's handed, not a bitmap.
		const dispose = image.dispose.bind(image);
		image.dispose = () => {
			dispose();
			bitmap.close();
		};
		return image;
	});
}

// Two caches, since a photo's texture belongs to the WebGL context it was
// uploaded to: every `<Canvas>` shares one, and `drawOffscreen` has its own.
// Only a `<Canvas>` replays an old recording, so only its photos wait to be freed.
export const canvasPhotos = createImageCache(decodePhoto, afterSkiaDraws);
export const offscreenPhotos = createImageCache(decodePhoto);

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

// The browser's textures aren't held to a fixed budget.
export const PHOTO_TEXTURE_BUDGET = Number.POSITIVE_INFINITY;

export function imageMemorySnapshot(): ImageCacheSnapshot {
	const raster = decodedImages.snapshot();
	const photos = canvasPhotos.snapshot();
	return {
		count: raster.count + photos.count,
		bytes: raster.bytes + photos.bytes,
	};
}
