import type { SkImage } from "react-native-skia";
import { exportFileName } from "./exportEstimate";
import { type ExportFormat, encodeImage, exportFormats } from "./exportFormat";
import type { SaveImageOptions, SaveImageResult } from "./saveImage";

// Browsers can't reach the photo library or write files, so saving downloads
// the image and sharing hands the Web Share API a file.
//
// Both must reach the browser API without awaiting anything slow first:
// downloads and `navigator.share` need the user's tap to still count as the
// cause. CanvasKit encodes synchronously, so the encode's promise is already
// settled when it's awaited.

// Not "to Downloads": the browser may ask where, or save somewhere else.
export const saveLabels = {
	idle: "Download",
	busy: "Preparing…",
	done: "Downloaded",
};

export async function saveImage(
	image: SkImage,
	format: ExportFormat,
	options: SaveImageOptions = {},
): Promise<SaveImageResult> {
	const bytes =
		options.cachedBytes !== undefined
			? toBlobBytes(options.cachedBytes)
			: await encode(image, format, options.quality);
	const url = URL.createObjectURL(
		new Blob([bytes], {
			type: exportFormats[format].mimeType,
		}),
	);
	const link = window.document.createElement("a");
	link.href = url;
	link.download = exportFileName(options.fileName ?? "", format);
	link.click();
	// The download has taken its copy once the click has been handled.
	setTimeout(() => URL.revokeObjectURL(url), 0);
	return { status: "saved" };
}

/** Whether this browser can share files (not only links), e.g. mobile Safari. */
export function canShareImages(): boolean {
	if (typeof navigator === "undefined" || !navigator.canShare) return false;
	return navigator.canShare({
		files: [new File([], "test.jpg", { type: "image/jpeg" })],
	});
}

export async function shareImage(
	image: SkImage,
	format: ExportFormat,
	options: SaveImageOptions = {},
): Promise<boolean> {
	if (!canShareImages()) return false;
	const bytes =
		options.cachedBytes !== undefined
			? toBlobBytes(options.cachedBytes)
			: await encode(image, format, options.quality);
	const file = new File(
		[bytes],
		exportFileName(options.fileName ?? "", format),
		{
			type: exportFormats[format].mimeType,
		},
	);
	try {
		await navigator.share({ files: [file] });
	} catch (error) {
		// Closing the share sheet rejects; that's the user's choice, not a failure.
		if (error instanceof DOMException && error.name === "AbortError") {
			return true;
		}
		throw error;
	}
	return true;
}

/** Copies PNG even when the chosen export format is JPEG. */
export function copyImage(image: SkImage): Promise<void> {
	if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
		throw new Error("Copying images isn't supported in this browser.");
	}
	// Construct this in the click's synchronous turn: Safari otherwise rejects
	// clipboard writes. The blob itself may resolve immediately afterwards.
	const item = new ClipboardItem({
		"image/png": encode(image, "png").then(
			(bytes) => new Blob([bytes], { type: "image/png" }),
		),
	});
	return navigator.clipboard.write([item]);
}

function toBlobBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
	// CanvasKit copies the bytes into a plain ArrayBuffer; Skia's type only
	// says ArrayBufferLike, which Blob won't take since it could be shared.
	return bytes as Uint8Array<ArrayBuffer>;
}

async function encode(image: SkImage, format: ExportFormat, quality?: number) {
	return toBlobBytes(await encodeImage(image, format, quality));
}
