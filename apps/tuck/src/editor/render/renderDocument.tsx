import type { ReactNode } from "react";
import {
	AlphaType,
	ColorType,
	Fill,
	Group,
	ImageFormat,
	type SkImage,
} from "react-native-skia";
import { measurePerfSpan } from "@/platform/perf";
import { averageColor } from "@/ui/color/color";
import { type EditorDocument, hasTransparency } from "../document/document";
import type { Rect } from "../document/geometry";
import { CutCoverage } from "../layers/image/ImageLayerView";
import type { ImageLayer } from "../layers/image/image";
import type { Layer } from "../layers/layer";
import { DocumentRenderScene, LayersRenderScene } from "./DocumentRenderScene";
import { decodedImages } from "./decodedImages";
import { decodeImageLayers } from "./decodeImageLayers";
import { drawOffscreen } from "./drawOffscreen";
import { loadFonts } from "./fonts";
import { keptBounds } from "./keptBounds";
import { offscreenPhotos } from "./offscreenPhotos";

// A thumbnail's shorter side, in pixels: a project card's print on a phone
// at 3x.
const THUMBNAIL_SIZE = 360;

// At a `scale` of 1, a document unit is a pixel.
export async function renderDocument(
	document: EditorDocument,
	scale = 1,
): Promise<SkImage> {
	return measurePerfSpan("tuck:render-document", async () => {
		// Nothing above an offscreen render waits for the fonts. A document without
		// text doesn't either, so fonts that failed to load don't stop its export.
		if (document.layers.some((layer) => layer.type === "text")) {
			await loadFonts();
		}
		const decoded = await decodeImageLayers(
			document.layers,
			decodedImages,
			offscreenPhotos,
		);
		try {
			const result = await drawOffscreen(
				<Group transform={[{ scale }]}>
					<DocumentRenderScene document={document} images={decoded.images} />
				</Group>,
				{
					width: Math.round(document.width * scale),
					height: Math.round(document.height * scale),
				},
			);
			if (!result) {
				throw new Error("Could not render exported image");
			}
			return result;
		} finally {
			// Camera photos are large; let go of them right away, so the ones the
			// editor isn't drawing are freed instead of waiting for garbage collection.
			decoded.release();
		}
	});
}

// How far around a point the eyedropper averages, in document pixels: a
// photo's noise makes any single pixel a poor sample of what's there.
const SAMPLE_RADIUS = 2;

// The color export would draw around `point`, in document space, or null outside
// the canvas or where it's transparent. Only the pixels it averages are drawn.
export async function sampleColor(
	document: EditorDocument,
	point: { x: number; y: number },
): Promise<string | null> {
	if (
		point.x < 0 ||
		point.y < 0 ||
		point.x >= document.width ||
		point.y >= document.height
	) {
		return null;
	}
	const size = SAMPLE_RADIUS * 2 + 1;
	const left = Math.floor(point.x) - SAMPLE_RADIUS;
	const top = Math.floor(point.y) - SAMPLE_RADIUS;
	const decoded = await decodeImageLayers(
		document.layers,
		decodedImages,
		offscreenPhotos,
	);
	try {
		const image = await drawOffscreen(
			<Group transform={[{ translateX: -left }, { translateY: -top }]}>
				<DocumentRenderScene document={document} images={decoded.images} />
			</Group>,
			{ width: size, height: size },
		);
		if (!image) return null;
		try {
			const pixels = await image.readPixels(0, 0, {
				width: size,
				height: size,
				colorType: ColorType.RGBA_8888,
				alphaType: AlphaType.Unpremul,
			});
			return pixels ? averageColor(pixels) : null;
		} finally {
			image.dispose();
		}
	} finally {
		decoded.release();
	}
}

// A data URL of a JPEG, or of a PNG when some of the canvas is transparent. It
// decodes preview URIs instead of full camera photos where there are any.
export async function renderThumbnail(
	document: EditorDocument,
	resolvePreview?: (uri: string) => string | null,
): Promise<string> {
	const shortSide = Math.min(document.width, document.height);
	const thumbnailDoc = resolvePreview
		? {
				...document,
				layers: document.layers.map((layer) =>
					layer.type === "image"
						? { ...layer, uri: resolvePreview(layer.uri) ?? layer.uri }
						: layer,
				),
			}
		: document;
	const image = await renderDocument(
		thumbnailDoc,
		Math.min(1, THUMBNAIL_SIZE / shortSide),
	);
	try {
		const png = hasTransparency(document);
		const base64 = await measurePerfSpan("tuck:export-encode", () =>
			png
				? image.encodeToBase64(ImageFormat.PNG)
				: image.encodeToBase64(ImageFormat.JPEG, 80),
		);
		return `data:image/${png ? "png" : "jpeg"};base64,${base64}`;
	} finally {
		image.dispose();
	}
}

// The longer side, in pixels, of the quick render that finds what to keep.
const TRIM_SIZE = 512;

// The visible layers alone on a transparent background, trimmed to what they
// draw inside `area`, in document space. At most `maxSide` pixels long, and at
// most `maxScale` pixels to a document unit. Throws when they draw nothing.
export async function renderLayers(
	layers: Layer[],
	area: Rect,
	limits: { maxSide: number; maxScale: number },
): Promise<SkImage> {
	if (layers.some((layer) => layer.type === "text")) await loadFonts();
	const { image } = await renderTrimmed(layers, area, limits, (images) => (
		<LayersRenderScene layers={layers} images={images} />
	));
	return image;
}

// The cut's shape in white, and where it is in the image's pixels, from its top
// left as it shows (flipped, if it is). Throws when the cut keeps nothing.
export async function renderCutShape(
	layer: ImageLayer,
	maxSide: number,
): Promise<{ image: SkImage; rect: Rect }> {
	const { width, height } = layer;
	const { image, rect } = await renderTrimmed(
		[layer],
		{ x: -width / 2, y: -height / 2, width, height },
		{ maxSide, maxScale: 1 },
		(images) => (
			<CutCoverage
				layer={layer}
				mask={layer.mask === undefined ? undefined : images.get(layer.mask)}
			/>
		),
	);
	return {
		image,
		rect: { ...rect, x: rect.x + width / 2, y: rect.y + height / 2 },
	};
}

async function renderTrimmed(
	layers: Layer[],
	area: Rect,
	{ maxSide, maxScale }: { maxSide: number; maxScale: number },
	content: (images: Map<string, SkImage>) => ReactNode,
): Promise<{ image: SkImage; rect: Rect }> {
	const decoded = await decodeImageLayers(
		layers,
		decodedImages,
		offscreenPhotos,
	);
	const draw = (rect: Rect, scale: number, width: number, height: number) =>
		drawOffscreen(
			<Group>
				<Fill blendMode="clear" />
				<Group
					transform={[
						{ scale },
						{ translateX: -rect.x },
						{ translateY: -rect.y },
					]}
				>
					{content(decoded.images)}
				</Group>
			</Group>,
			{ width, height },
		);
	try {
		const quick = Math.min(
			maxScale,
			TRIM_SIZE / Math.max(area.width, area.height),
		);
		const width = Math.max(1, Math.round(area.width * quick));
		const height = Math.max(1, Math.round(area.height * quick));
		const preview = await draw(area, quick, width, height);
		if (!preview) throw new Error("Couldn't draw the selection");
		let pixels: Float32Array | Uint8Array | null;
		try {
			pixels = await preview.readPixels(0, 0, {
				width,
				height,
				colorType: ColorType.RGBA_8888,
				alphaType: AlphaType.Unpremul,
			});
		} finally {
			preview.dispose();
		}
		const kept =
			pixels instanceof Uint8Array && keptBounds(pixels, width, height);
		if (!kept) throw new Error("There's nothing to see in the selection.");
		// A pixel's margin around what the quick render found, which may
		// round a soft edge away.
		const left = Math.max(0, Math.floor((kept.x - 1) / quick));
		const top = Math.max(0, Math.floor((kept.y - 1) / quick));
		const right = Math.min(
			area.width,
			Math.ceil((kept.x + kept.width + 1) / quick),
		);
		const bottom = Math.min(
			area.height,
			Math.ceil((kept.y + kept.height + 1) / quick),
		);
		const rect = {
			x: area.x + left,
			y: area.y + top,
			width: right - left,
			height: bottom - top,
		};
		const scale = Math.min(
			maxScale,
			maxSide / Math.max(rect.width, rect.height),
		);
		const image = await draw(
			rect,
			scale,
			Math.max(1, Math.round(rect.width * scale)),
			Math.max(1, Math.round(rect.height * scale)),
		);
		if (!image) throw new Error("Couldn't draw the selection");
		return { image, rect };
	} finally {
		decoded.release();
	}
}
