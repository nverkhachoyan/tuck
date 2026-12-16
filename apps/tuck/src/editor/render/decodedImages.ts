import { type SkImage, Skia } from "react-native-skia";
import { measurePerfSpan } from "../../platform/perf";
import { createImageCache } from "./imageCache";
import { afterSkiaDraws } from "./skiaMemory";

/**
 * Reads and decodes an image layer's file. Unlike `useImage`, whose `onError`
 * only covers decoding, this rejects when the file can't be read either.
 */
export async function decodeImage(uri: string): Promise<SkImage> {
	return measurePerfSpan("tuck:image-decode", async () => {
		const image = Skia.Image.MakeFromEncoded(await Skia.Data.fromURI(uri));
		if (!image) throw new Error("Couldn't decode the image.");
		return image;
	});
}

/**
 * Image layers' decoded images, one copy per file: the canvas and the crop tool
 * draw preview textures (when oversized) while export decodes the stored file,
 * each sharing decodes of identical URIs.
 */
export const decodedImages = createImageCache(decodeImage, afterSkiaDraws);
