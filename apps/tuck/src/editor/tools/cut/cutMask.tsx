import {
	Fill,
	Group,
	type SkImage,
	ColorMatrix as SkiaColorMatrix,
	Image as SkiaImage,
} from "react-native-skia";
import type { ImageLayer } from "../../layers/image/image";
import { decodedImages } from "../../render/decodedImages";
import { drawOffscreen } from "../../render/drawOffscreen";
import { encodeGrayPng, flattenedCut } from "../fill/grayMask";

// Turns white into black and black into white. Its last column is in 0–1
// units.
const INVERT = [-1, 0, 0, 0, 1, 0, -1, 0, 0, 1, 0, 0, -1, 0, 1, 0, 0, 0, 1, 0];

// A pick taken out of the selection takes out all of what it covers by at
// least 1/TAKE_OUT_GAIN. Its own mask's partly covered pixels, where an
// unsure object's edge winds through it, would otherwise stay half selected
// after taking out what was just added.
const TAKE_OUT_GAIN = 8;
const TAKE_OUT = INVERT.map((value, i) =>
	i % 5 < 3 ? value * TAKE_OUT_GAIN : value,
);

/**
 * `subject` added to `mask`, removed from it, or taken out as a pick is (see
 * `TAKE_OUT_GAIN`), as a grayscale PNG's bytes. Both masks cover the whole
 * image, so the result has the larger one's pixels, and the other is
 * stretched to fit.
 */
export async function combineMasks(
	mask: SkImage | null,
	subject: SkImage,
	mode: "add" | "remove" | "takeOut",
): Promise<Uint8Array> {
	const width = Math.max(mask?.width() ?? 0, subject.width());
	const height = Math.max(mask?.height() ?? 0, subject.height());
	const box = { x: 0, y: 0, width, height };
	const combined = await drawOffscreen(
		<Group>
			<Fill color="black" />
			{mask && <SkiaImage image={mask} {...box} fit="fill" />}
			<SkiaImage
				image={subject}
				{...box}
				fit="fill"
				blendMode={mode === "add" ? "lighten" : "darken"}
			>
				{mode !== "add" && (
					<SkiaColorMatrix matrix={mode === "remove" ? INVERT : TAKE_OUT} />
				)}
			</SkiaImage>
		</Group>,
		{ width, height },
	);
	if (!combined) throw new Error("Couldn't combine the masks");
	return encodeGrayPng(combined);
}

/**
 * Without a `mask`, inverts one that shows the whole image, which gives a black
 * pixel, stretched over the image like any mask. Returns a grayscale PNG's
 * bytes.
 */
export async function invertedMask(
	mask: SkImage | undefined,
): Promise<Uint8Array> {
	const width = mask?.width() ?? 1;
	const height = mask?.height() ?? 1;
	const inverted = await drawOffscreen(
		<Group>
			<Fill color="black" />
			{mask && (
				<SkiaImage image={mask} x={0} y={0} width={width} height={height}>
					<SkiaColorMatrix matrix={INVERT} />
				</SkiaImage>
			)}
		</Group>,
		{ width, height },
	);
	if (!inverted) throw new Error("Couldn't invert the cut");
	return encodeGrayPng(inverted);
}

/**
 * The mask Cut's Remove leaves an image with, as a grayscale PNG's bytes:
 * `selection`'s cut taken out of `from`'s, or out of the whole image when
 * `from` is null (see `removalOf`).
 */
export async function removedMask(
	from: ImageLayer | null,
	selection: ImageLayer,
): Promise<Uint8Array> {
	const selected = await flattenedCut(selection);
	try {
		if (!from) return await invertedMask(selected);
		const kept = await flattenedCut(from);
		try {
			return await combineMasks(kept, selected, "remove");
		} finally {
			kept.dispose();
		}
	} finally {
		selected.dispose();
	}
}

export async function withMask<T>(
	uri: string,
	use: (mask: SkImage) => Promise<T>,
): Promise<T> {
	const held = decodedImages.acquire(uri);
	try {
		return await use(await held.decoded);
	} finally {
		held.release();
	}
}
