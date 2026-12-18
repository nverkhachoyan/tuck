import * as Clipboard from "expo-clipboard";
import { File, Paths } from "expo-file-system";
import * as MediaLibrary from "expo-media-library";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";
import { ImageFormat, type SkImage } from "react-native-skia";
import { type ExportFormat, encodeImage, exportFormats } from "./exportFormat";

// `saveImage.web.ts` implements the same API for browsers.

export type SaveImageResult =
	| { status: "saved" }
	| { status: "permission-denied" };

// Android saves to the gallery (`DCIM/`): its Photos is Google's app, which
// may not be installed.
export const saveLabels =
	Platform.OS === "android"
		? { idle: "Save to gallery", busy: "Saving…", done: "Saved to gallery" }
		: { idle: "Save to Photos", busy: "Saving…", done: "Saved to Photos" };

/**
 * Asks only for add-only access: saving never needs to read the library.
 * `Asset.create` checks the permission but won't prompt for it, so the
 * request has to come first.
 */
export async function saveImage(
	image: SkImage,
	format: ExportFormat,
	cachedBytes?: Uint8Array,
): Promise<SaveImageResult> {
	const permission = await MediaLibrary.requestPermissionsAsync(true, [
		"photo",
	]);
	if (!permission.granted) {
		return { status: "permission-denied" };
	}

	await MediaLibrary.Asset.create(
		(await writeImage(image, format, cachedBytes)).uri,
	);
	return { status: "saved" };
}

/** iOS and Android always have a share sheet. */
export function canShareImages(): boolean {
	return true;
}

/** Returns false when sharing isn't available on this platform. */
export async function shareImage(
	image: SkImage,
	format: ExportFormat,
	cachedBytes?: Uint8Array,
): Promise<boolean> {
	if (!(await Sharing.isAvailableAsync())) return false;

	const { mimeType, uti } = exportFormats[format];
	await Sharing.shareAsync((await writeImage(image, format, cachedBytes)).uri, {
		mimeType,
		UTI: uti,
	});
	return true;
}

/** Copies an export as PNG, the image format apps accept most reliably. */
export async function copyImage(image: SkImage): Promise<void> {
	await Clipboard.setImageAsync(await image.encodeToBase64(ImageFormat.PNG));
}

// Earlier exports are done with by the next one: saved into the library, or read
// by the app they were shared to.
async function writeImage(
	image: SkImage,
	format: ExportFormat,
	cachedBytes?: Uint8Array,
): Promise<File> {
	for (const entry of Paths.cache.list()) {
		if (entry instanceof File && isExportFile(entry.name)) entry.delete();
	}
	const { extension } = exportFormats[format];
	const file = new File(Paths.cache, `export-${Date.now()}.${extension}`);
	file.create({ overwrite: true });
	file.writeSync(cachedBytes ?? (await encodeImage(image, format)));
	return file;
}

function isExportFile(name: string) {
	return (
		name.startsWith("export-") &&
		Object.values(exportFormats).some(({ extension }) =>
			name.endsWith(`.${extension}`),
		)
	);
}
