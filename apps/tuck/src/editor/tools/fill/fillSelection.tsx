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
import type { Rect, Size } from "../../document/geometry";
import { CutMask, FilledImage } from "../../layers/image/ImageLayerView";
import type { ImageFill, ImageLayer } from "../../layers/image/image";
import { decodedImages } from "../../render/decodedImages";
import { decodeImageLayers } from "../../render/decodeImageLayers";
import { drawOffscreen } from "../../render/drawOffscreen";
import { offscreenPhotos } from "../../render/offscreenPhotos";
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
import { flattenedCut, revealedMask } from "./grayMask";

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
	let shown: SkImage | null = null;
	try {
		const quick = Math.min(1, FILL_SIDE / Math.max(size.width, size.height));
		const width = Math.max(1, Math.round(size.width * quick));
		const height = Math.max(1, Math.round(size.height * quick));
		const { plan, hole } = await withCutMask(selection, async (cutMask) => {
			const found = selectedPixels(
				await drawScaled(cutMask, size, { width, height }),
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
			const hole = holeFrom(await drawCrop(cutMask, plan.crop), plan);
			return { plan, hole };
		});
		shown = from && (await flattenedCut(from));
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
		shown?.dispose();
	}
}

async function withCutMask<T>(
	layer: ImageLayer,
	use: (cutMask: ReactNode) => Promise<T>,
): Promise<T> {
	const held =
		layer.mask === undefined ? null : decodedImages.acquire(layer.mask);
	try {
		const mask = held ? await held.decoded : undefined;
		return await use(
			<Group
				transform={[
					{ translateX: layer.width / 2 },
					{ translateY: layer.height / 2 },
				]}
			>
				<CutMask layer={layer} mask={mask} sampling={SMOOTH} />
			</Group>,
		);
	} finally {
		held?.release();
	}
}

export function drawCutPixels(
	layer: ImageLayer,
	size: Size,
): Promise<Uint8Array> {
	return withCutMask(layer, (cutMask) => drawScaled(cutMask, layer, size));
}

function drawScaled(
	content: ReactNode,
	from: Size,
	to: Size,
): Promise<Uint8Array> {
	return drawPixels(
		<Group
			transform={[
				{ scaleX: to.width / from.width },
				{ scaleY: to.height / from.height },
			]}
		>
			{content}
		</Group>,
		to.width,
		to.height,
	);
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
