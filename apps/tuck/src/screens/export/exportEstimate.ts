import type { ExportFormat } from "./exportFormat";

const KB = 1024;
const MB = 1024 * 1024;
const IMAGE_EXTENSION = /\.(?:jpe?g|png|webp)$/i;
// Control chars and path/filename reserved characters across macOS, Windows, iOS, and Android.
const UNSAFE_FILENAME_CHARS = /[/\\:*?"<>|\p{Cc}]+/gu;
const MAX_EXPORT_STEM_LENGTH = 80;

export const MIN_JPEG_QUALITY = 60;
export const MAX_JPEG_QUALITY = 100;
export const DEFAULT_JPEG_QUALITY = 95;

export function clampJpegQuality(quality: number): number {
	if (!Number.isFinite(quality)) return DEFAULT_JPEG_QUALITY;
	return Math.min(
		MAX_JPEG_QUALITY,
		Math.max(MIN_JPEG_QUALITY, Math.round(quality)),
	);
}

// Native Skia encodes on a background thread (8 MP caps JS buffer memory).
// Web CanvasKit encodes synchronously on the main thread, so capping cached
// PNGs at 1.5 MP keeps deferred encodes under the 150 ms frame-stall bar
// (measured 96 ms at 0.87 MP, 344 ms at 3.15 MP, 1,334 ms at 12.19 MP).
export const MAX_CACHED_PNG_PIXELS_NATIVE = 8_000_000;
export const MAX_CACHED_PNG_PIXELS_WEB = 1_500_000;

export type ExportEstimate =
	| { status: "pending" }
	| {
			status: "ready";
			bytes: number;
			exact: boolean;
			cachedBytes?: Uint8Array;
	  }
	| { status: "unavailable" };

export type PreviewSizeMeta = {
	width: number;
	height: number;
	pngBytes: number;
};

export function formatFileSize(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
	if (bytes < KB) return "1 KB";
	const kb = Math.round(bytes / KB);
	if (kb < 1024) return `${kb} KB`;
	return `${(bytes / MB).toFixed(1)} MB`;
}

export function exportFileStem(title: string): string {
	const cleaned = title
		.trim()
		.replace(IMAGE_EXTENSION, "")
		.replace(UNSAFE_FILENAME_CHARS, "-")
		.replace(/\s+/g, " ")
		.replace(/^[.\s-]+|[.\s-]+$/g, "")
		.slice(0, MAX_EXPORT_STEM_LENGTH)
		// Half of an emoji cut in two can't be encoded.
		.replace(/[\uD800-\uDBFF]$/, "")
		.replace(/^[.\s-]+|[.\s-]+$/g, "");
	return cleaned || "export";
}

export function exportFileName(title: string, format: ExportFormat): string {
	const stem = exportFileStem(title);
	const extension = format === "jpeg" ? "jpg" : format;
	return `${stem}.${extension}`;
}

/**
 * `uri` with its file name fully percent-encoded. Android finds a file's type
 * from the URI's last part, and only if that is ASCII letters, digits, and
 * `._-()%`. The name is decoded again for the gallery.
 */
export function withEncodedFileName(uri: string, name: string): string {
	const encoded = encodeURIComponent(name).replace(
		/[!'*~]/g,
		(char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
	);
	return uri.slice(0, uri.lastIndexOf("/") + 1) + encoded;
}

export function decodedBase64Length(base64: string): number {
	const length = base64.length;
	if (length === 0) return 0;
	const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
	return Math.max(0, Math.floor((length * 3) / 4) - padding);
}

export function shouldCacheEncodedBytes(
	format: ExportFormat,
	width: number,
	height: number,
	isWeb: boolean,
): boolean {
	if (format === "jpeg" || format === "webp") return true;
	const maxPixels = isWeb
		? MAX_CACHED_PNG_PIXELS_WEB
		: MAX_CACHED_PNG_PIXELS_NATIVE;
	return width * height <= maxPixels;
}

export function estimatePngBytes(
	outputWidth: number,
	outputHeight: number,
	preview: PreviewSizeMeta,
): number | null {
	if (
		outputWidth <= 0 ||
		outputHeight <= 0 ||
		preview.width <= 0 ||
		preview.height <= 0 ||
		preview.pngBytes <= 0
	) {
		return null;
	}
	const outputPixels = outputWidth * outputHeight;
	const previewPixels = preview.width * preview.height;
	if (outputPixels <= previewPixels) return preview.pngBytes;
	return Math.round(preview.pngBytes * (outputPixels / previewPixels));
}

// Memory stays bounded to at most one JPEG buffer, one WebP buffer (each for
// the latest quality), plus one PNG buffer per rendered `SkImage`.
export type EncodedCacheSnapshot<TImage extends object> = {
	image: TImage;
	jpeg?: { quality: number; bytes: Uint8Array };
	jpegFailedQuality?: number;
	webp?: { quality: number; bytes: Uint8Array };
	webpFailedQuality?: number;
	png?: Uint8Array;
	pngFailed?: true;
};

export function cacheEncodedBytes<TImage extends object>(
	previous: EncodedCacheSnapshot<TImage> | null,
	image: TImage,
	format: ExportFormat,
	bytes: Uint8Array,
	quality = DEFAULT_JPEG_QUALITY,
): EncodedCacheSnapshot<TImage> {
	const base: EncodedCacheSnapshot<TImage> =
		previous?.image === image ? previous : { image };
	if (format === "jpeg") {
		return {
			image,
			jpeg: { quality: clampJpegQuality(quality), bytes },
			webp: base.webp,
			webpFailedQuality: base.webpFailedQuality,
			png: base.png,
			pngFailed: base.pngFailed,
		};
	}
	if (format === "webp") {
		return {
			image,
			jpeg: base.jpeg,
			jpegFailedQuality: base.jpegFailedQuality,
			webp: { quality: clampJpegQuality(quality), bytes },
			png: base.png,
			pngFailed: base.pngFailed,
		};
	}
	return {
		image,
		jpeg: base.jpeg,
		jpegFailedQuality: base.jpegFailedQuality,
		webp: base.webp,
		webpFailedQuality: base.webpFailedQuality,
		png: bytes,
	};
}

export function cacheEncodeFailure<TImage extends object>(
	previous: EncodedCacheSnapshot<TImage> | null,
	image: TImage,
	format: ExportFormat,
	quality = DEFAULT_JPEG_QUALITY,
): EncodedCacheSnapshot<TImage> {
	const base: EncodedCacheSnapshot<TImage> =
		previous?.image === image ? previous : { image };
	if (format === "jpeg") {
		return {
			image,
			jpegFailedQuality: clampJpegQuality(quality),
			webp: base.webp,
			webpFailedQuality: base.webpFailedQuality,
			png: base.png,
			pngFailed: base.pngFailed,
		};
	}
	if (format === "webp") {
		return {
			image,
			jpeg: base.jpeg,
			jpegFailedQuality: base.jpegFailedQuality,
			webpFailedQuality: clampJpegQuality(quality),
			png: base.png,
			pngFailed: base.pngFailed,
		};
	}
	return {
		image,
		jpeg: base.jpeg,
		jpegFailedQuality: base.jpegFailedQuality,
		webp: base.webp,
		webpFailedQuality: base.webpFailedQuality,
		pngFailed: true,
	};
}

export function resolveExportEstimate<TImage extends object>(params: {
	image: TImage | null;
	width: number;
	height: number;
	previewMeta: PreviewSizeMeta | null;
	format: ExportFormat;
	quality?: number;
	isWeb: boolean;
	snapshot: EncodedCacheSnapshot<TImage> | null;
	renderFailed: boolean;
}): ExportEstimate {
	const {
		image,
		width,
		height,
		previewMeta,
		format,
		quality = DEFAULT_JPEG_QUALITY,
		isWeb,
		snapshot,
		renderFailed,
	} = params;
	if (renderFailed) return { status: "unavailable" };
	if (!image) return { status: "pending" };

	if (snapshot?.image === image) {
		if (format === "jpeg" || format === "webp") {
			const targetQuality = clampJpegQuality(quality);
			const entry = format === "jpeg" ? snapshot.jpeg : snapshot.webp;
			const failedQuality =
				format === "jpeg"
					? snapshot.jpegFailedQuality
					: snapshot.webpFailedQuality;
			if (entry && entry.quality === targetQuality) {
				return {
					status: "ready",
					bytes: entry.bytes.byteLength,
					exact: true,
					cachedBytes: entry.bytes,
				};
			}
			if (failedQuality === targetQuality) {
				return { status: "unavailable" };
			}
		} else {
			if (snapshot.png !== undefined) {
				return {
					status: "ready",
					bytes: snapshot.png.byteLength,
					exact: true,
					cachedBytes: snapshot.png,
				};
			}
			if (snapshot.pngFailed) {
				return { status: "unavailable" };
			}
		}
	}

	if (!shouldCacheEncodedBytes(format, width, height, isWeb)) {
		const estimated = previewMeta
			? estimatePngBytes(width, height, previewMeta)
			: null;
		return estimated !== null
			? { status: "ready", bytes: estimated, exact: false }
			: { status: "unavailable" };
	}

	return { status: "pending" };
}
