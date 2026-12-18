import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import type { SkImage } from "react-native-skia";
import { measurePerfSpan } from "@/platform/perf";
import {
	cacheEncodedBytes,
	cacheEncodeFailure,
	type EncodedCacheSnapshot,
	type ExportEstimate,
	resolveExportEstimate,
	shouldCacheEncodedBytes,
} from "./exportEstimate";
import { type ExportFormat, encodeImage } from "./exportFormat";
import type { RenderState } from "./useRenderedDocument";

/**
 * Lazily encodes and caches export bytes for `(state.image, format)` on a
 * deferred tick after the preview settles, invalidating whenever the rendered
 * `SkImage` is replaced or unmounted. Large PNGs skip background encoding and
 * resolve immediately to a pixel-area heuristic from the preview PNG.
 */
export function useEncodedExport(
	state: RenderState,
	format: ExportFormat,
	deferOpeningMs = 0,
): ExportEstimate {
	const [snapshot, setSnapshot] =
		useState<EncodedCacheSnapshot<SkImage> | null>(null);
	const mountedAtRef = useRef(Date.now());
	const isWeb = Platform.OS === "web";

	const readyImage = state.status === "ready" ? state.image : null;
	const cachedForCurrent =
		readyImage && snapshot?.image === readyImage
			? snapshot.entries[format]
			: undefined;
	const failedForCurrent =
		readyImage && snapshot?.image === readyImage
			? snapshot.failed[format] === true
			: false;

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
		let rafId: number | null = null;
		let timerId: ReturnType<typeof setTimeout> | null = null;

		const run = () => {
			if (cancelled) return;
			void measurePerfSpan("tuck:export-encode-bytes", () =>
				encodeImage(readyImage, format),
			)
				.then((bytes) => {
					if (cancelled) return;
					setSnapshot((prev) =>
						cacheEncodedBytes(prev, readyImage, format, bytes),
					);
				})
				.catch(() => {
					if (cancelled) return;
					setSnapshot((prev) => cacheEncodeFailure(prev, readyImage, format));
				});
		};

		// Defer past at least one paint frame (and any remaining sheet opening
		// animation) so full-size encoding never blocks preview paint or slide-in.
		if (typeof requestAnimationFrame === "function") {
			rafId = requestAnimationFrame(() => {
				rafId = null;
				if (cancelled) return;
				timerId = setTimeout(run, remainingOpenMs);
			});
		} else {
			timerId = setTimeout(run, remainingOpenMs);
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
		isWeb,
		deferOpeningMs,
		cachedForCurrent,
		failedForCurrent,
	]);

	return resolveExportEstimate({
		image: readyImage,
		width: readyImage ? readyImage.width() : 0,
		height: readyImage ? readyImage.height() : 0,
		previewMeta: state.status === "ready" ? state.previewMeta : null,
		format,
		isWeb,
		snapshot,
		renderFailed: state.status === "failed",
	});
}
