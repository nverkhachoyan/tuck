import { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import {
	FilterMode,
	Image,
	ImageFormat,
	MipmapMode,
	type SkImage,
	Skia,
} from "react-native-skia";
import { drawOffscreen, renderDocument } from "@/editor";
import type { EditorDocument } from "@/editor/core";
import { measurePerfSpan } from "@/platform/perf";
import { decodedBase64Length, type PreviewSizeMeta } from "./exportEstimate";

// The largest the preview's own copy is, in pixels: the export sheet's strip
// at 3x.
const PREVIEW_MAX = { width: 1400, height: 700 };

export type RenderState =
	// `previous` is the last render's preview, shown while this one runs.
	| { status: "rendering"; previous: string | null }
	| {
			status: "ready";
			image: SkImage;
			preview: string;
			previewMeta: PreviewSizeMeta;
	  }
	| { status: "failed"; error: unknown };

type RenderEntry = {
	document: EditorDocument;
	scale: number;
	attempt: number;
	state: RenderState;
};

function previousPreview(state: RenderState): string | null {
	return state.status === "ready"
		? state.preview
		: state.status === "rendering"
			? state.previous
			: null;
}

/**
 * The document rendered at `scale`, with a small copy of it as a PNG data
 * URL to preview, one render at a time: quick changes of size start only the
 * latest, once the one running has finished, rather than several full-size
 * renders at once. While a render runs, the last preview stays shown. A
 * render that finishes after it's been superseded is disposed instead of
 * shown. The preview is a string, so nothing that shows it holds the image,
 * which is disposed as soon as it's replaced.
 */
export function useRenderedDocument(document: EditorDocument, scale: number) {
	const [attempt, setAttempt] = useState(0);
	const [entry, setEntry] = useState<RenderEntry>({
		document,
		scale,
		attempt: 0,
		state: { status: "rendering", previous: null },
	});
	const running = useRef<Promise<void>>(Promise.resolve());

	useEffect(() => {
		let cancelled = false;
		let rendered: SkImage | null = null;

		setEntry((current) => ({
			document,
			scale,
			attempt,
			state: {
				status: "rendering",
				previous: previousPreview(current.state),
			},
		}));
		running.current = running.current.then(async () => {
			if (cancelled) return;
			try {
				const image = await renderDocument(document, scale);
				const preview = cancelled ? null : await previewOf(image);
				if (cancelled || !preview) {
					image.dispose();
					return;
				}
				rendered = image;
				setEntry({
					document,
					scale,
					attempt,
					state: {
						status: "ready",
						image,
						preview: preview.uri,
						previewMeta: preview.meta,
					},
				});
			} catch (error) {
				if (!cancelled) {
					setEntry({
						document,
						scale,
						attempt,
						state: { status: "failed", error },
					});
				}
			}
		});

		return () => {
			cancelled = true;
			rendered?.dispose();
		};
	}, [document, scale, attempt]);

	const retry = useCallback(() => setAttempt((n) => n + 1), []);

	// Never expose a `SkImage` from a superseded render whose effect cleanup is
	// about to dispose it in this same commit (sibling hooks like
	// `useEncodedExport` would otherwise read `.width()` on a deleted CanvasKit
	// handle).
	const state: RenderState =
		entry.document === document &&
		entry.scale === scale &&
		entry.attempt === attempt
			? entry.state
			: { status: "rendering", previous: previousPreview(entry.state) };

	return { state, retry };
}

/**
 * Renders the unedited compare document once at preview resolution into a PNG
 * data URL and disposes the temporary `SkImage` immediately in `finally`, so
 * holding Original swaps cleanly with zero retained GPU memory.
 */
export function useOriginalPreview(
	document: EditorDocument | null,
	enabled: boolean,
): string | null {
	const [entry, setEntry] = useState<{
		document: EditorDocument;
		uri: string;
	} | null>(null);
	const running = useRef<Promise<void>>(Promise.resolve());
	const hasCurrent = Boolean(document && entry?.document === document);

	useEffect(() => {
		if (!document || !enabled || hasCurrent) return;
		let cancelled = false;

		running.current = running.current.then(async () => {
			if (cancelled) return;
			const scale = Math.min(
				1,
				PREVIEW_MAX.width / document.width,
				PREVIEW_MAX.height / document.height,
			);
			try {
				const image = await renderDocument(document, scale);
				try {
					if (cancelled) return;
					const base64 = await measurePerfSpan("tuck:export-encode", () =>
						image.encodeToBase64(ImageFormat.PNG),
					);
					if (!cancelled) {
						setEntry({
							document,
							uri: `data:image/png;base64,${base64}`,
						});
					}
				} finally {
					image.dispose();
				}
			} catch {
				// Leave original preview unavailable on failure; edited preview stays intact.
			}
		});

		return () => {
			cancelled = true;
		};
	}, [document, enabled, hasCurrent]);

	return document && entry?.document === document ? entry.uri : null;
}

// A copy of `image` no larger than `PREVIEW_MAX`, as a PNG data URL, which
// keeps transparency for the sheet to show as the file will.
async function previewOf(
	image: SkImage,
): Promise<{ uri: string; meta: PreviewSizeMeta } | null> {
	const fit = Math.min(
		1,
		PREVIEW_MAX.width / image.width(),
		PREVIEW_MAX.height / image.height(),
	);
	const width = Math.max(1, Math.round(image.width() * fit));
	const height = Math.max(1, Math.round(image.height() * fit));
	// On native, `image` is already a CPU raster image; downscaling on a CPU
	// surface avoids uploading the full export back to the GPU just to shrink it.
	const small =
		Platform.OS !== "web"
			? downscaleRasterPreview(image, width, height)
			: await drawOffscreen(
					<Image image={image} x={0} y={0} width={width} height={height} />,
					{ width, height },
				);
	if (!small) return null;
	try {
		const base64 = await measurePerfSpan("tuck:export-encode", () =>
			small.encodeToBase64(ImageFormat.PNG),
		);
		return {
			uri: `data:image/png;base64,${base64}`,
			meta: {
				width,
				height,
				pngBytes: decodedBase64Length(base64),
			},
		};
	} finally {
		small.dispose();
	}
}

function downscaleRasterPreview(
	image: SkImage,
	width: number,
	height: number,
): SkImage | null {
	const surface = Skia.Surface.MakeRaster(width, height);
	if (!surface) return null;
	try {
		surface
			.getCanvas()
			.drawImageRectOptions(
				image,
				Skia.XYWHRect(0, 0, image.width(), image.height()),
				Skia.XYWHRect(0, 0, width, height),
				FilterMode.Linear,
				MipmapMode.Linear,
			);
		return surface.makeImageSnapshot();
	} finally {
		surface.dispose();
	}
}
