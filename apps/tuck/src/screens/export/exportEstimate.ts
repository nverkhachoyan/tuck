import type { ExportFormat } from "./exportFormat";

const KB = 1024;
const MB = 1024 * 1024;
const IMAGE_EXTENSION = /\.(?:jpe?g|png)$/i;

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

export function exportFileName(title: string, format: ExportFormat): string {
	const stem = title.trim().replace(IMAGE_EXTENSION, "").trim() || "export";
	const extension = format === "png" ? "png" : "jpg";
	return `${stem}.${extension}`;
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
	if (format === "jpeg") return true;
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

export type EncodedCacheSnapshot<TImage extends object> = {
	image: TImage;
	entries: Partial<Record<ExportFormat, Uint8Array>>;
	failed: Partial<Record<ExportFormat, true>>;
};

export function cacheEncodedBytes<TImage extends object>(
	previous: EncodedCacheSnapshot<TImage> | null,
	image: TImage,
	format: ExportFormat,
	bytes: Uint8Array,
): EncodedCacheSnapshot<TImage> {
	if (previous?.image === image) {
		const failed = { ...previous.failed };
		delete failed[format];
		return {
			image,
			entries: { ...previous.entries, [format]: bytes },
			failed,
		};
	}
	return { image, entries: { [format]: bytes }, failed: {} };
}

export function cacheEncodeFailure<TImage extends object>(
	previous: EncodedCacheSnapshot<TImage> | null,
	image: TImage,
	format: ExportFormat,
): EncodedCacheSnapshot<TImage> {
	if (previous?.image === image) {
		return {
			image,
			entries: previous.entries,
			failed: { ...previous.failed, [format]: true },
		};
	}
	return { image, entries: {}, failed: { [format]: true } };
}

export function resolveExportEstimate<TImage extends object>(params: {
	image: TImage | null;
	width: number;
	height: number;
	previewMeta: PreviewSizeMeta | null;
	format: ExportFormat;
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
		isWeb,
		snapshot,
		renderFailed,
	} = params;
	if (renderFailed) return { status: "unavailable" };
	if (!image) return { status: "pending" };

	if (snapshot?.image === image) {
		const cached = snapshot.entries[format];
		if (cached !== undefined) {
			return {
				status: "ready",
				bytes: cached.byteLength,
				exact: true,
				cachedBytes: cached,
			};
		}
		if (snapshot.failed[format]) {
			return { status: "unavailable" };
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
