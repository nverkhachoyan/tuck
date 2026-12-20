import type { ReactElement } from "react";
import { drawAsPicture, type SkImage, Skia } from "react-native-skia";
import { retainDrawingPictures } from "./drawingPainter";

/**
 * Draws `element` into an image `size` pixels across, offscreen. Disposes
 * the picture, GPU surface, and GPU snapshot as soon as they're no longer
 * needed — Skia's own `drawAsImage` leaves all three to GC, keeping large
 * offscreen textures pinned on Android. Web draws into one shared surface
 * instead (see `drawOffscreen.web.ts`).
 */
export async function drawOffscreen(
	element: ReactElement,
	size: { width: number; height: number },
): Promise<SkImage | null> {
	const release = retainDrawingPictures();
	try {
		const picture = await drawAsPicture(element);
		let snapshot: SkImage | null = null;
		try {
			const surface = Skia.Surface.MakeOffscreen(size.width, size.height);
			if (!surface) return null;
			try {
				surface.getCanvas().drawPicture(picture);
				surface.flush();
				snapshot = surface.makeImageSnapshot();
			} finally {
				surface.dispose();
			}
		} finally {
			picture.dispose();
		}
		if (!snapshot) return null;
		try {
			return await snapshot.makeRasterImage();
		} finally {
			snapshot.dispose();
		}
	} finally {
		release();
	}
}
