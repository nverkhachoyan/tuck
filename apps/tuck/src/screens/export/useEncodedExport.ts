import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import type { SkImage } from "react-native-skia";
import { measurePerfSpan } from "@/platform/perf";
import {
	cacheEncodedBytes,
	cacheEncodeFailure,
	clampJpegQuality,
	type EncodedCacheSnapshot,
	type ExportEstimate,
	resolveExportEstimate,
	shouldCacheEncodedBytes,
} from "./exportEstimate";
import { type ExportFormat, encodeImage } from "./exportFormat";
import type { RenderState } from "./useRenderedDocument";

/**
 * Lazily encodes and caches export bytes for `(state.image, format, quality)`
 * on a deferred tick after the preview settles, invalidating whenever the
 * rendered `SkImage` is replaced or unmounted and keeping at most one JPEG +
 * one WebP + one PNG buffer in memory. Large PNGs skip background encoding and
 * resolve immediately to a pixel-area heuristic from the preview PNG.
 */
export function useEncodedExport(
	state: RenderState,
	format: ExportFormat,
	quality: number,
	deferOpeningMs = 0,
	debounceMs = 0,
): ExportEstimate {
	const [snapshot, setSnapshot] =
		useState<EncodedCacheSnapshot<SkImage> | null>(null);
	const mountedAtRef = useRef(Date.now());
	const isWeb = Platform.OS === "web";
	const clampedQuality = clampJpegQuality(quality);

	const readyImage = state.status === "ready" ? state.image : null;
	const current =
		readyImage && snapshot?.image === readyImage ? snapshot : null;
	const qualityEntry =
		format === "jpeg"
			? current?.jpeg
			: format === "webp"
				? current?.webp
				: undefined;
	const cachedForCurrent =
		format === "png"
			? current?.png
			: qualityEntry?.quality === clampedQuality
				? qualityEntry.bytes
				: undefined;
	const failedForCurrent =
		format === "png"
			? current?.pngFailed === true
			: (format === "jpeg"
					? current?.jpegFailedQuality
					: current?.webpFailedQuality) === clampedQuality;

	useEffect(() => {
		if (!readyImage) {
			// Release references to superseded encoded buffers promptly.
			setSnapshot(null);
			return;
		}
		if (cachedForCurrent !== undefined || failedForCurrent) return;
		if (
			!shouldCacheEncodedBytes(
				format,
				readyImage.width(),
				readyImage.height(),
				isWeb,
			)
		) {
			return;
		}

		let cancelled = false;
		const remainingOpenMs =
			deferOpeningMs > 0
				? Math.max(0, deferOpeningMs - (Date.now() - mountedAtRef.current))
				: 0;
		const delayMs = Math.max(
			remainingOpenMs,
			format === "jpeg" || format === "webp" ? debounceMs : 0,
		);
		let rafId: number | null = null;
		let timerId: ReturnType<typeof setTimeout> | null = null;

		const run = () => {
			if (cancelled) return;
			void measurePerfSpan("tuck:export-encode-bytes", () =>
				encodeImage(readyImage, format, clampedQuality),
			)
				.then((bytes) => {
					if (cancelled) return;
					setSnapshot((prev) =>
						cacheEncodedBytes(prev, readyImage, format, bytes, clampedQuality),
					);
				})
				.catch(() => {
					if (cancelled) return;
					setSnapshot((prev) =>
						cacheEncodeFailure(prev, readyImage, format, clampedQuality),
					);
				});
		};

		// Defer past at least one paint frame (and any remaining sheet opening
		// animation or slider drag debounce) so encoding never blocks paint.
		if (typeof requestAnimationFrame === "function") {
			rafId = requestAnimationFrame(() => {
				rafId = null;
				if (cancelled) return;
				timerId = setTimeout(run, delayMs);
			});
		} else {
			timerId = setTimeout(run, delayMs);
		}

		return () => {
			cancelled = true;
			if (rafId !== null && typeof cancelAnimationFrame === "function") {
				cancelAnimationFrame(rafId);
			}
			if (timerId !== null) clearTimeout(timerId);
		};
	}, [
		readyImage,
		format,
		clampedQuality,
		isWeb,
		deferOpeningMs,
		debounceMs,
		cachedForCurrent,
		failedForCurrent,
	]);

	return resolveExportEstimate({
		image: readyImage,
		width: readyImage ? readyImage.width() : 0,
		height: readyImage ? readyImage.height() : 0,
		previewMeta: state.status === "ready" ? state.previewMeta : null,
		format,
		quality: clampedQuality,
		isWeb,
		snapshot,
		renderFailed: state.status === "failed",
	});
}
