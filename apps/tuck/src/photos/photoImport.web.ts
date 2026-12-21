import * as ImagePicker from "expo-image-picker";
import type {
	PickedPhoto,
	PickPhotoOptions,
	PickPhotoResult,
	PickPhotosResult,
} from "./photoImport";
import { JPEG_QUALITY, previewSize, scaledPhotoSize } from "./photoScale";

export const MAX_PICKED_PHOTOS = 12;

export async function pickPhoto(
	options: PickPhotoOptions = {},
): Promise<PickPhotoResult> {
	const result = await ImagePicker.launchImageLibraryAsync({
		mediaTypes: ["images"],
		quality: 1,
	});
	if (result.canceled) {
		return { status: "canceled" };
	}

	const photo = await reencode(result.assets[0].uri, options);
	return { status: "picked", photo };
}

export async function pickPhotos(
	options: PickPhotoOptions = {},
): Promise<PickPhotosResult> {
	const result = await ImagePicker.launchImageLibraryAsync({
		mediaTypes: ["images"],
		quality: 1,
		allowsMultipleSelection: true,
		selectionLimit: MAX_PICKED_PHOTOS,
		orderedSelection: true,
	});
	if (result.canceled || result.assets.length === 0) {
		return { status: "canceled" };
	}

	const assets = result.assets.slice(0, MAX_PICKED_PHOTOS);
	for (const skipped of result.assets.slice(MAX_PICKED_PHOTOS)) {
		if (skipped.uri.startsWith("blob:")) URL.revokeObjectURL(skipped.uri);
	}
	const photos: PickedPhoto[] = [];
	const failed: unknown[] = [];
	for (const asset of assets) {
		try {
			photos.push(await reencode(asset.uri, options));
		} catch (error) {
			failed.push(error);
		} finally {
			if (asset.uri.startsWith("blob:")) URL.revokeObjectURL(asset.uri);
		}
	}
	return {
		status: "picked",
		photos,
		...(failed.length > 0 ? { failed } : {}),
	};
}

export async function importPhoto(
	uri: string,
	options: PickPhotoOptions = {},
): Promise<PickedPhoto> {
	return reencode(uri, options);
}

/**
 * The clipboard's first image, as a URL the importer can read, or null when
 * it holds none. The browser may ask the user first; a refusal throws.
 */
export async function pasteClipboardImage(): Promise<string | null> {
	if (!navigator.clipboard?.read) {
		throw new Error("This browser can't read images from the clipboard.");
	}
	for (const item of await navigator.clipboard.read()) {
		const type = item.types.find((candidate) => candidate.startsWith("image/"));
		if (type) return URL.createObjectURL(await item.getType(type));
	}
	return null;
}

export async function makePreview(
	uri: string,
	size: { width: number; height: number },
	opaque: boolean,
): Promise<string | null> {
	const target = previewSize(size);
	if (!target) return null;
	const response = await fetch(uri);
	if (!response.ok) throw new Error("Couldn't read the photo.");
	const bitmap = await createImageBitmap(await response.blob());
	try {
		return await encodeCanvas(
			drawBitmap(bitmap, target.width, target.height).canvas,
			opaque,
		);
	} finally {
		bitmap.close();
	}
}

const SCAN_PIXELS = 1 << 20;

// Decodes via browser (applies EXIF, stays out of CanvasKit heap) and encodes from OffscreenCanvas.
async function reencode(
	uri: string,
	{ maxShortSide, maxLongSide }: PickPhotoOptions,
): Promise<PickedPhoto> {
	const response = await fetch(uri);
	if (!response.ok) throw new Error("Couldn't read the photo.");
	const blob = await response.blob();
	const bitmap = await createImageBitmap(blob);
	try {
		const { width, height } = scaledPhotoSize(
			bitmap,
			maxShortSide,
			maxLongSide,
		);
		const { canvas, context } = drawBitmap(bitmap, width, height);
		const opaque =
			blob.type === "image/jpeg" || isCanvasOpaque(context, width, height);
		const encoded = await encodeCanvas(canvas, opaque);
		canvas.width = 0;
		canvas.height = 0;
		const previewTarget = previewSize({ width, height });
		if (!previewTarget) {
			return { uri: encoded, width, height, opaque };
		}
		const previewCanvas = drawBitmap(
			bitmap,
			previewTarget.width,
			previewTarget.height,
		).canvas;
		const preview = await encodeCanvas(previewCanvas, opaque);
		previewCanvas.width = 0;
		previewCanvas.height = 0;
		return { uri: encoded, width, height, opaque, preview };
	} finally {
		bitmap.close();
	}
}

function drawBitmap(bitmap: ImageBitmap, width: number, height: number) {
	const canvas = new OffscreenCanvas(width, height);
	const context = canvas.getContext("2d");
	if (!context) throw new Error("Couldn't prepare a canvas for the photo.");
	context.drawImage(bitmap, 0, 0, width, height);
	return { canvas, context };
}

function isCanvasOpaque(
	context: OffscreenCanvasRenderingContext2D,
	width: number,
	height: number,
): boolean {
	const rows = Math.max(1, Math.floor(SCAN_PIXELS / width));
	for (let y = 0; y < height; y += rows) {
		const { data } = context.getImageData(
			0,
			y,
			width,
			Math.min(rows, height - y),
		);
		for (let alpha = 3; alpha < data.length; alpha += 4) {
			if (data[alpha] < 255) return false;
		}
	}
	return true;
}

async function encodeCanvas(
	canvas: OffscreenCanvas,
	opaque: boolean,
): Promise<string> {
	const blob = await canvas.convertToBlob(
		opaque
			? { type: "image/jpeg", quality: JPEG_QUALITY }
			: { type: "image/png" },
	);
	return URL.createObjectURL(blob);
}
