import { ImageFormat, type SkImage } from "react-native-skia";
import { type EditorDocument, hasTransparency } from "@/editor/core";
import { clampJpegQuality, DEFAULT_JPEG_QUALITY } from "./exportEstimate";

export type ExportFormat = "jpeg" | "png" | "webp";

export const exportFormats = {
	jpeg: {
		label: "JPEG",
		extension: "jpg",
		mimeType: "image/jpeg",
		uti: "public.jpeg",
	},
	png: {
		label: "PNG",
		extension: "png",
		mimeType: "image/png",
		uti: "public.png",
	},
	webp: {
		label: "WebP",
		extension: "webp",
		mimeType: "image/webp",
		uti: "public.webp",
	},
} as const;

export function supportedExportFormats(): readonly ExportFormat[] {
	return ["jpeg", "png", "webp"];
}

/**
 * JPEG, unless some of the canvas is transparent: JPEG can't keep that, and
 * PNG files are several times larger.
 */
export function exportFormatFor(document: EditorDocument): ExportFormat {
	return hasTransparency(document) ? "png" : "jpeg";
}

export function encodeImage(
	image: SkImage,
	format: ExportFormat,
	quality = DEFAULT_JPEG_QUALITY,
) {
	switch (format) {
		case "png":
			return image.encodeToBytes(ImageFormat.PNG);
		case "webp":
			return image.encodeToBytes(ImageFormat.WEBP, clampJpegQuality(quality));
		case "jpeg":
			return image.encodeToBytes(ImageFormat.JPEG, clampJpegQuality(quality));
	}
}
