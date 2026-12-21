import { bundledAsset } from "@/platform/bundledAsset";
import type { StickerImage } from "../../savedStickers/savedStickers";
import { STICKER_SIZE, type Sticker } from "./bundledStickers";

/**
 * A bundled sticker's image by its URL, which a project fetches its own
 * copy from, and which works as a layer's image as is.
 */
export async function bundledStickerImage(
	sticker: Sticker,
): Promise<StickerImage> {
	return {
		uri: bundledAsset(sticker.image).uri,
		width: STICKER_SIZE,
		height: STICKER_SIZE,
		opaque: false,
	};
}
