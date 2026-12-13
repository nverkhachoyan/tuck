import type { ReactNode } from "react";
import {
	AlphaType,
	ColorType,
	Fill,
	FilterMode,
	Group,
	ImageFormat,
	MipmapMode,
	type SkImage,
	Skia,
	Image as SkiaImage,
} from "react-native-skia";
import { writeTemporaryPng } from "@/platform/temporaryFile";
import type { Rect } from "../../document/geometry";
import { FilledImage } from "../../layers/image/ImageLayerView";
import type { ImageFill, ImageLayer } from "../../layers/image/image";
import { decodedImages } from "../../render/decodedImages";
import { decodeImageLayers } from "../../render/decodeImageLayers";
import { drawOffscreen } from "../../render/drawOffscreen";
import { offscreenPhotos } from "../../render/offscreenPhotos";
import { flattenedCut, revealedMask } from "./cutMask";
import {
	blendCore,
	composite,
	coreOf,
	FILL_SIDE,
	holeFrom,
	networkInput,
	patchFrom,
	planFill,
	selectedPixels,
} from "./fillMath";

// A photo's crop is drawn far smaller, which aliases without mipmaps.
const SMOOTH = { filter: FilterMode.Linear, mipmap: MipmapMode.Linear };

// The photo left around the selection is too little to fill it from.
export class NothingToFillFrom extends Error {}

type PaintHole = (pixels: Uint8Array) => Promise<Uint8Array>;

type SelectionFill = {
	// A PNG's bytes, and where it goes in the image's own pixels.
	patch: Uint8Array;
	box: Rect;
	// The image's cut with the fill shown, as a PNG's bytes or null for none.
	// Undefined when it had no cut.
	mask: Uint8Array | null | undefined;
};

export type FillFiles = { fill: ImageFill; mask: string | null | undefined };

// `fillSelection`'s result in files the document can use, as `addFill` takes it.
export async function fillFiles(
	from: ImageLayer | null,
	selection: ImageLayer,
	paint: PaintHole,
	keep: (uri: string) => Promise<string>,
): Promise<FillFiles> {
	const { patch, box, mask } = await fillSelection(from, selection, paint);
	const uri = await keep(writeTemporaryPng(patch));
	return {
		fill: { uri, ...box },
		mask: mask && (await keep(writeTemporaryPng(mask))),
	};
}

/**
 * What was probably behind `selection`'s cut, painted by `paint` (see
 * `fillHole`). `from` is the image as it's cut without the selection, or null
 * when it's whole, as in `removedMask`.
 */
async function fillSelection(
	from: ImageLayer | null,
	selection: ImageLayer,
	paint: PaintHole,
): Promise<SelectionFill> {
	const size = { width: selection.width, height: selection.height };
	const selected = await flattenedCut(selection);
	let shown: SkImage | null = null;
	try {
		shown = from && (await flattenedCut(from));
		const quick = Math.min(1, FILL_SIDE / Math.max(size.width, size.height));
		const width = Math.max(1, Math.round(size.width * quick));
		const height = Math.max(1, Math.round(size.height * quick));
		const found = selectedPixels(
			await drawPixels(stretched(selected, { width, height }), width, height),
			width,
			height,
		);
		if (!found) throw new Error("Nothing is selected");
		const { bounds } = found;
		const plan = planFill(
			{
				x: bounds.x / quick,
				y: bounds.y / quick,
				width: bounds.width / quick,
				height: bounds.height / quick,
			},
			size,
			found.share,
		);
		const hole = holeFrom(
			await drawCrop(stretched(selected, size), plan.crop),
			plan,
		);
		const input = networkInput(
			await photoCrop(selection, plan.crop),
			hole,
			shown && (await drawCrop(stretched(shown, size), plan.crop)),
		);
		if (!input) throw new NothingToFillFrom();
		let filled = composite(input, await paint(input));
		const core = plan.refillCore ? coreOf(hole, plan) : null;
		const again = core && networkInput(filled, core, null);
		if (again) filled = blendCore(filled, await paint(again), core);
		return {
			patch: await encodePatch(patchFrom(filled, hole, plan)),
			box: plan.crop,
			mask: shown
				? await revealedMask(shown, hole, plan.crop, size)
				: undefined,
		};
	} finally {
		selected.dispose();
		shown?.dispose();
	}
}

export function stretched(
	image: SkImage,
	size: { width: number; height: number },
) {
	return (
		<SkiaImage
			image={image}
			x={0}
			y={0}
			{...size}
			fit="fill"
			sampling={SMOOTH}
		/>
	);
}

// The photo with its fills, but without its adjustments, opacity, or cut.
async function photoCrop(layer: ImageLayer, crop: Rect): Promise<Uint8Array> {
	const { mask: _, maskStrokes: __, ...photo } = layer;
	const decoded = await decodeImageLayers(
		[{ ...photo, hidden: false }],
		decodedImages,
		offscreenPhotos,
	);
	try {
		const image = decoded.images.get(photo.uri);
		if (!image) throw new Error("Couldn't read the image");
		return await drawCrop(
			<Group
				transform={[
					{ translateX: photo.width / 2 },
					{ translateY: photo.height / 2 },
				]}
			>
				<FilledImage
					layer={photo}
					image={image}
					fillImages={decoded.images}
					sampling={SMOOTH}
				/>
			</Group>,
			crop,
		);
	} finally {
		decoded.release();
	}
}

// `content`, in the image's pixels, stretched from `crop` to the square.
function drawCrop(content: ReactNode, crop: Rect): Promise<Uint8Array> {
	return drawPixels(
		<Group
			transform={[
				{ scaleX: FILL_SIDE / crop.width },
				{ scaleY: FILL_SIDE / crop.height },
				{ translateX: -crop.x },
				{ translateY: -crop.y },
			]}
		>
			{content}
		</Group>,
		FILL_SIDE,
		FILL_SIDE,
	);
}

export async function drawPixels(
	content: ReactNode,
	width: number,
	height: number,
): Promise<Uint8Array> {
	const image = await drawOffscreen(
		<Group>
			<Fill color="black" />
			{content}
		</Group>,
		{ width, height },
	);
	if (!image) throw new Error("Couldn't read the photo");
	try {
		const pixels = await image.readPixels(0, 0, {
			width,
			height,
			colorType: ColorType.RGBA_8888,
			alphaType: AlphaType.Unpremul,
		});
		if (!(pixels instanceof Uint8Array)) {
			throw new Error("Couldn't read the photo");
		}
		return pixels;
	} finally {
		image.dispose();
	}
}

async function encodePatch(pixels: Uint8Array): Promise<Uint8Array> {
	const image = Skia.Image.MakeRaster(
		{
			width: FILL_SIDE,
			height: FILL_SIDE,
			colorType: ColorType.RGBA_8888,
			alphaType: AlphaType.Unpremul,
		},
		Skia.Data.fromBytes(pixels),
		FILL_SIDE * 4,
	);
	if (!image) throw new Error("Couldn't save the fill");
	try {
		return await image.encodeToBytes(ImageFormat.PNG);
	} finally {
		image.dispose();
	}
}
