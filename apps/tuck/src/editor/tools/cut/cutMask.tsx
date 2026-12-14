import { Platform } from "react-native";
import {
	AlphaType,
	ColorType,
	Fill,
	Group,
	ImageFormat,
	type SkImage,
	Skia,
	ColorMatrix as SkiaColorMatrix,
	Image as SkiaImage,
} from "react-native-skia";
import type { Rect, Size } from "../../document/geometry";
import { CutMask } from "../../layers/image/ImageLayerView";
import type { ImageLayer } from "../../layers/image/image";
import { decodedImages } from "../../render/decodedImages";
import { drawOffscreen } from "../../render/drawOffscreen";
import { FILL_SIDE, type Hole } from "./fillMath";

// A flattened cut's longer side, at most, when strokes refine it: soft
// edges hide the difference on a larger photo.
const FLAT_MAX_SIDE = 2048;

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

// Out of 255: a mask that shows this much everywhere hides nothing.
const WHOLE = 250;

/**
 * `shown`, the gray image of a cut, with `hole` (see `fillMath`) shown too, as
 * a grayscale PNG's bytes, or null when that leaves nothing hidden. The hole
 * is a square stretched over `crop` of an image of `size`.
 */
export async function revealedMask(
	shown: SkImage,
	hole: Hole,
	crop: Rect,
	size: Size,
): Promise<Uint8Array | null> {
	const pixels = new Uint8Array(hole.length * 4);
	for (let i = 0; i < hole.length; i++) {
		pixels.fill(hole[i] * 255, i * 4, i * 4 + 3);
		pixels[i * 4 + 3] = 255;
	}
	const patch = Skia.Image.MakeRaster(
		{
			width: FILL_SIDE,
			height: FILL_SIDE,
			colorType: ColorType.RGBA_8888,
			alphaType: AlphaType.Opaque,
		},
		Skia.Data.fromBytes(pixels),
		FILL_SIDE * 4,
	);
	if (!patch) throw new Error("Couldn't read the mask");
	const width = shown.width();
	const height = shown.height();
	try {
		const revealed = await drawOffscreen(
			<Group>
				<SkiaImage
					image={shown}
					x={0}
					y={0}
					width={width}
					height={height}
					fit="fill"
				/>
				<SkiaImage
					image={patch}
					x={(crop.x * width) / size.width}
					y={(crop.y * height) / size.height}
					width={(crop.width * width) / size.width}
					height={(crop.height * height) / size.height}
					fit="fill"
					blendMode="lighten"
				/>
			</Group>,
			{ width, height },
		);
		if (!revealed) throw new Error("Couldn't read the mask");
		const gray = await grayPixels(revealed);
		return gray.every((value) => value >= WHOLE)
			? null
			: await encodeGray(gray, width, height);
	} finally {
		patch.dispose();
	}
}

/**
 * What `layer`'s cut shows, its mask with its strokes painted over it, as
 * one gray image stretched over the image like any mask. Without strokes it
 * has its mask's pixels; with them, the image's, up to `FLAT_MAX_SIDE`, so
 * a stroke on a small mask keeps its edge.
 */
export async function flattenedCut(layer: ImageLayer): Promise<SkImage> {
	const held =
		layer.mask === undefined ? null : decodedImages.acquire(layer.mask);
	try {
		const mask = held ? await held.decoded : undefined;
		let width = mask?.width() ?? 1;
		let height = mask?.height() ?? 1;
		if (layer.maskStrokes) {
			const scale = Math.min(
				1,
				FLAT_MAX_SIDE / Math.max(layer.width, layer.height),
			);
			width = Math.max(width, Math.round(layer.width * scale));
			height = Math.max(height, Math.round(layer.height * scale));
		}
		const flat = await drawOffscreen(
			<Group>
				<Fill color="black" />
				<Group
					transform={[
						{ scaleX: width / layer.width },
						{ scaleY: height / layer.height },
						{ translateX: layer.width / 2 },
						{ translateY: layer.height / 2 },
					]}
				>
					<CutMask layer={layer} mask={mask} />
				</Group>
			</Group>,
			{ width, height },
		);
		if (!flat) throw new Error("Couldn't read the selection");
		return flat;
	} finally {
		held?.release();
	}
}

/** A gray `image` as a grayscale PNG's bytes, disposing of it. */
async function encodeGrayPng(image: SkImage): Promise<Uint8Array> {
	const width = image.width();
	const height = image.height();
	return encodeGray(await grayPixels(image), width, height);
}

const web = Platform.OS === "web";

/**
 * A gray `image`'s pixels, a byte each, disposing of it. CanvasKit returns null
 * for `Gray_8` on a GPU surface, so web reads RGBA and keeps one channel.
 */
async function grayPixels(image: SkImage): Promise<Uint8Array> {
	const width = image.width();
	const height = image.height();
	let pixels: Float32Array | Uint8Array | null;
	try {
		pixels = await image.readPixels(
			0,
			0,
			web
				? {
						width,
						height,
						colorType: ColorType.RGBA_8888,
						alphaType: AlphaType.Unpremul,
					}
				: {
						width,
						height,
						colorType: ColorType.Gray_8,
						alphaType: AlphaType.Opaque,
					},
		);
	} finally {
		image.dispose();
	}
	if (!(pixels instanceof Uint8Array)) {
		throw new Error("Couldn't read the mask");
	}
	if (!web) return pixels;
	const gray = new Uint8Array(width * height);
	for (let i = 0; i < gray.length; i++) gray[i] = pixels[i * 4];
	return gray;
}

async function encodeGray(
	gray: Uint8Array,
	width: number,
	height: number,
): Promise<Uint8Array> {
	const grayImage = Skia.Image.MakeRaster(
		{ width, height, colorType: ColorType.Gray_8, alphaType: AlphaType.Opaque },
		Skia.Data.fromBytes(gray),
		width,
	);
	if (!grayImage) throw new Error("Couldn't read the mask");
	try {
		return await grayImage.encodeToBytes(ImageFormat.PNG);
	} finally {
		grayImage.dispose();
	}
}
