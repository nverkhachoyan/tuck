import * as Clipboard from "expo-clipboard";
import { Directory, File, Paths } from "expo-file-system";
import * as MediaLibrary from "expo-media-library";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";
import { ImageFormat, type SkImage } from "react-native-skia";
import { exportFileName, withEncodedFileName } from "./exportEstimate";
import { type ExportFormat, encodeImage, exportFormats } from "./exportFormat";

// `saveImage.web.ts` implements the same API for browsers.

export type SaveImageResult =
	| { status: "saved" }
	| { status: "permission-denied" };

export type SaveImageOptions = {
	cachedBytes?: Uint8Array;
	quality?: number;
	fileName?: string;
};

// Android saves to the gallery (`DCIM/`): its Photos is Google's app, which
// may not be installed.
export const saveLabels =
	Platform.OS === "android"
		? { idle: "Save to gallery", busy: "Saving…", done: "Saved to gallery" }
		: { idle: "Save to Photos", busy: "Saving…", done: "Saved to Photos" };

const exportDirectory = new Directory(Paths.cache, "exports");

/**
 * Asks only for add-only access: saving never needs to read the library.
 * `Asset.create` checks the permission but won't prompt for it, so the
 * request has to come first.
 */
export async function saveImage(
	image: SkImage,
	format: ExportFormat,
	options?: SaveImageOptions,
): Promise<SaveImageResult> {
	const permission = await MediaLibrary.requestPermissionsAsync(true, [
		"photo",
	]);
	if (!permission.granted) {
		return { status: "permission-denied" };
	}

	const { uri, name } = await writeImage(image, format, options);
	await MediaLibrary.Asset.create(withEncodedFileName(uri, name));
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
	options?: SaveImageOptions,
): Promise<boolean> {
	if (!(await Sharing.isAvailableAsync())) return false;

	const { mimeType, uti } = exportFormats[format];
	await Sharing.shareAsync((await writeImage(image, format, options)).uri, {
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
// by the app they were shared to. Custom filenames live in their own cache
// subfolder so cleanup never touches unrelated files in `Paths.cache`.
async function writeImage(
	image: SkImage,
	format: ExportFormat,
	options: SaveImageOptions = {},
): Promise<File> {
	for (const entry of Paths.cache.list()) {
		if (entry instanceof File && isExportFile(entry.name)) entry.delete();
	}
	exportDirectory.create({ intermediates: true, idempotent: true });
	for (const entry of exportDirectory.list()) {
		if (entry instanceof File) entry.delete();
	}
	const targetName = exportFileName(options.fileName ?? "", format);
	const file = new File(exportDirectory, targetName);
	file.create({ overwrite: true });
	file.writeSync(
		options.cachedBytes ?? (await encodeImage(image, format, options.quality)),
	);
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
