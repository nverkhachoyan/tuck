import type { SkImage } from "react-native-skia";
import { deleteTemporaryFile } from "@/platform/temporaryFile";
import { findBoxedObject } from "../../detection/subjectDetection";
import type { ImageLayer } from "../../layers/image/image";
import { decodeImage } from "../../render/decodedImages";
import { flattenedCut } from "./cutMask";
import { brushedBox, brushesObject, type FillMark } from "./fillBrush";
import { drawPixels, stretched } from "./fillSelection";

// Enough to compare two shapes.
const COMPARED_SIDE = 256;
// An object is looked for only inside a box, and the brush rarely reaches all of
// it, so the box gets this much room. With less, the second try finds some that
// the first mixes up with what's behind them.
const ROOMS = [0.3, 0.15];

/**
 * The object `marks` were brushed over, as a mask's file the caller deletes, or
 * null when there's none to be sure of. `brushed` is the image with a cut that
 * shows only the marks.
 */
export async function brushedObject(
	brushed: ImageLayer,
	marks: readonly FillMark[],
): Promise<string | null> {
	const scale = COMPARED_SIDE / Math.max(brushed.width, brushed.height);
	const width = Math.max(1, Math.round(brushed.width * scale));
	const height = Math.max(1, Math.round(brushed.height * scale));
	const pixelsOf = async (image: SkImage) => {
		try {
			const small = stretched(image, { width, height });
			return await drawPixels(small, width, height);
		} finally {
			image.dispose();
		}
	};
	const brush = await pixelsOf(await flattenedCut(brushed));
	for (const room of ROOMS) {
		const box = brushedBox(brushed, marks, room);
		const found = await findBoxedObject(brushed.uri, box);
		if (!found) return null;
		let fits = false;
		try {
			fits = brushesObject(brush, await pixelsOf(await decodeImage(found)));
			if (fits) return found;
		} finally {
			if (!fits) deleteTemporaryFile(found);
		}
	}
	return null;
}
