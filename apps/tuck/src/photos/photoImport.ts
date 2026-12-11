import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { AlphaType, ColorType, Skia } from "react-native-skia";
import { JPEG_QUALITY, previewSize, scaledPhotoSize } from "./photoScale";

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

export async function importPhoto(
	uri: string,
	options: PickPhotoOptions = {},
): Promise<PickedPhoto> {
	return reencode(uri, options);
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
		image = await ImageManipulator.manipulate(full)
			.resize({ width: target.width })
			.renderAsync();
		full.release();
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
			// Web's Skia reads only RGBA, not the alpha channel alone.
			const pixels = await image.readPixels(0, y, {
				width,
				height: Math.min(rows, height - y),
				colorType: ColorType.RGBA_8888,
				alphaType: AlphaType.Premul,
			});
			// Unchecked counts as transparent: a PNG costs space, never pixels.
			if (!pixels) return false;
			for (let alpha = 3; alpha < pixels.length; alpha += 4) {
				if (pixels[alpha] < 255) return false;
			}
		}
		return true;
	} finally {
		image.dispose();
	}
}
