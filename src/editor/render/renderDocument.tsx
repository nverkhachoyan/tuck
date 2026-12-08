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
import { CutCoverage, ImageLayerView } from "../layers/image/ImageLayerView";
import type { ImageLayer } from "../layers/image/image";
import { DocumentRenderScene } from "./DocumentRenderScene";
import { decodedImages } from "./decodedImages";
import { decodeImageLayers } from "./decodeImageLayers";
import { drawOffscreen } from "./drawOffscreen";
import { loadFonts } from "./fonts";
import { keptBounds } from "./keptBounds";
import { offscreenPhotos } from "./offscreenPhotos";

// A thumbnail's shorter side, in pixels: a project card's print on a phone
// at 3x.
const THUMBNAIL_SIZE = 360;

// Renders at 1 unit = 1 pixel when `scale` is 1.
export async function renderDocument(
	document: EditorDocument,
	scale = 1,
): Promise<SkImage> {
	return measurePerfSpan("tuck:render-document", async () => {
		// Only await fonts when the document has text so a font failure doesn't
		// block exporting text-free documents.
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

// Averaged `#RRGGBB` color around `point` in document space, or null outside
// the canvas or where transparent. Only those pixels are drawn.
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

// Data URL thumbnail using preview URIs when available: JPEG, or PNG when
// some of the canvas is see-through.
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

// The longer side, in pixels, of the quick render that finds what a cut-out
// keeps.
const TRIM_SIZE = 512;

// Trimmed cut-out in the layer's space (flipped and adjusted, not turned or
// scaled), capped at `maxSide`. Throws when the cut keeps nothing.
export async function renderCutOut(
	layer: ImageLayer,
	maxSide: number,
): Promise<SkImage> {
	const { image } = await renderKept(layer, maxSide, (images, mask) => {
		const image = images.get(layer.uri);
		if (!image) throw new Error("Couldn't read the image");
		return <ImageLayerView layer={layer} image={image} mask={mask} />;
	});
	return image;
}

// White-on-transparent mask of the cut and its trimmed rect in the layer's
// space (flipped, from top left), capped at `maxSide`. Throws if empty.
export function renderCutShape(
	layer: ImageLayer,
	maxSide: number,
): Promise<{ image: SkImage; rect: Rect }> {
	return renderKept(layer, maxSide, (_, mask) => (
		<CutCoverage layer={layer} mask={mask} />
	));
}

async function renderKept(
	layer: ImageLayer,
	maxSide: number,
	content: (images: Map<string, SkImage>, mask?: SkImage) => ReactNode,
): Promise<{ image: SkImage; rect: Rect }> {
	const decoded = await decodeImageLayers(
		[layer],
		decodedImages,
		offscreenPhotos,
	);
	const mask =
		layer.mask === undefined ? undefined : decoded.images.get(layer.mask);
	// The layer's pixels from `left`, `top`, at `scale`.
	const draw = (
		left: number,
		top: number,
		scale: number,
		width: number,
		height: number,
	) =>
		drawOffscreen(
			<Group>
				<Fill blendMode="clear" />
				<Group
					transform={[
						{ scale },
						{ translateX: layer.width / 2 - left },
						{ translateY: layer.height / 2 - top },
					]}
				>
					{content(decoded.images, mask)}
				</Group>
			</Group>,
			{ width, height },
		);
	try {
		const quick = Math.min(1, TRIM_SIZE / Math.max(layer.width, layer.height));
		const width = Math.max(1, Math.round(layer.width * quick));
		const height = Math.max(1, Math.round(layer.height * quick));
		const preview = await draw(0, 0, quick, width, height);
		if (!preview) throw new Error("Couldn't draw the cut-out");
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
		if (!kept) throw new Error("This cut-out keeps nothing of the image.");
		// A pixel's margin around what the quick render found, which may
		// round a soft edge away.
		const left = Math.max(0, Math.floor((kept.x - 1) / quick));
		const top = Math.max(0, Math.floor((kept.y - 1) / quick));
		const right = Math.min(
			layer.width,
			Math.ceil((kept.x + kept.width + 1) / quick),
		);
		const bottom = Math.min(
			layer.height,
			Math.ceil((kept.y + kept.height + 1) / quick),
		);
		const scale = Math.min(1, maxSide / Math.max(right - left, bottom - top));
		const result = await draw(
			left,
			top,
			scale,
			Math.max(1, Math.round((right - left) * scale)),
			Math.max(1, Math.round((bottom - top) * scale)),
		);
		if (!result) throw new Error("Couldn't draw the cut-out");
		return {
			image: result,
			rect: { x: left, y: top, width: right - left, height: bottom - top },
		};
	} finally {
		decoded.release();
	}
}
