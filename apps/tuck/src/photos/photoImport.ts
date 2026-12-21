import * as Clipboard from "expo-clipboard";
import { File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { AlphaType, ColorType, Skia } from "react-native-skia";
import {
	allAlphaOpaque,
	JPEG_QUALITY,
	previewSize,
	scaledPhotoSize,
} from "./photoScale";

export type PickedPhoto = {
	uri: string;
	width: number;
	height: number;
	// A JPEG if every pixel is opaque, else a PNG, which keeps transparency.
	opaque: boolean;
	// A smaller copy for the canvas when the photo exceeds `PREVIEW_LONG_SIDE`.
	preview?: string;
};

export type PickPhotoResult =
	| { status: "picked"; photo: PickedPhoto }
	| { status: "canceled" };

export const MAX_PICKED_PHOTOS = 12;

export type PickPhotosResult =
	| { status: "picked"; photos: PickedPhoto[]; failed?: unknown[] }
	| { status: "canceled" };

export type PickPhotoOptions = {
	maxShortSide?: number;
	maxLongSide?: number;
};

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
	const photos: PickedPhoto[] = [];
	const failed: unknown[] = [];
	for (const asset of assets) {
		try {
			photos.push(await reencode(asset.uri, options));
		} catch (error) {
			failed.push(error);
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
 * Reads an image only on the user's tap, which is when iOS may ask permission,
 * and gives the importer a temporary PNG file to re-encode for the editor.
 */
export async function pasteClipboardImage(): Promise<string | null> {
	const image = await Clipboard.getImageAsync({ format: "png" });
	if (!image) return null;
	const file = new File(Paths.cache, `clipboard-${Date.now()}.png`);
	await file.write(image.data.replace(/^data:image\/png;base64,/, ""), {
		encoding: "base64",
	});
	return file.uri;
}

// Re-encodes for Skia (no HEIC); uses PNG when any pixel has alpha.
async function reencode(
	uri: string,
	{ maxShortSide, maxLongSide }: PickPhotoOptions,
): Promise<PickedPhoto> {
	const opaque = await isOpaque(uri);
	let image = await ImageManipulator.manipulate(uri).renderAsync();
	// The rendered size already has the photo's EXIF rotation applied.
	const target = scaledPhotoSize(image, maxShortSide, maxLongSide);
	if (target.width < image.width || target.height < image.height) {
		const full = image;
		try {
			image = await ImageManipulator.manipulate(full)
				.resize({ width: target.width })
				.renderAsync();
		} finally {
			full.release();
		}
	}
	const saveOptions = opaque
		? { format: SaveFormat.JPEG, compress: JPEG_QUALITY }
		: { format: SaveFormat.PNG };
	try {
		const { width, height, uri: encoded } = await image.saveAsync(saveOptions);
		const previewTarget = previewSize({ width, height });
		if (!previewTarget) {
			return { uri: encoded, width, height, opaque };
		}
		const resized = await ImageManipulator.manipulate(image)
			.resize({ width: previewTarget.width })
			.renderAsync();
		try {
			const preview = await resized.saveAsync(saveOptions);
			return {
				uri: encoded,
				width,
				height,
				opaque,
				preview: preview.uri,
			};
		} finally {
			resized.release();
		}
	} finally {
		image.release();
	}
}

export async function makePreview(
	uri: string,
	size: { width: number; height: number },
	opaque: boolean,
): Promise<string | null> {
	const target = previewSize(size);
	if (!target) return null;
	const resized = await ImageManipulator.manipulate(uri)
		.resize({ width: target.width })
		.renderAsync();
	try {
		const saved = await resized.saveAsync(
			opaque
				? { format: SaveFormat.JPEG, compress: JPEG_QUALITY }
				: { format: SaveFormat.PNG },
		);
		return saved.uri;
	} finally {
		resized.release();
	}
}

const SCAN_PIXELS = 1 << 20;

// Images Skia can't decode (e.g. HEIC) count as opaque.
async function isOpaque(uri: string): Promise<boolean> {
	const image = Skia.Image.MakeFromEncoded(await Skia.Data.fromURI(uri));
	if (!image) return true;
	try {
		const { width, height, alphaType } = image.getImageInfo();
		if (alphaType === AlphaType.Opaque) return true;
		const rows = Math.max(1, Math.floor(SCAN_PIXELS / width));
		for (let y = 0; y < height; y += rows) {
			const pixels = await image.readPixels(0, y, {
				width,
				height: Math.min(rows, height - y),
				colorType: ColorType.Alpha_8,
				alphaType: AlphaType.Premul,
			});
			// Unchecked counts as transparent: a PNG costs space, never pixels.
			if (!(pixels instanceof Uint8Array)) return false;
			if (!allAlphaOpaque(pixels)) return false;
		}
		return true;
	} finally {
		image.dispose();
	}
}
