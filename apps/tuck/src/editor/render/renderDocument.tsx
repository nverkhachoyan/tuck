import type { ReactNode } from "react";
import { Platform } from "react-native";
import {
	AlphaType,
	ColorType,
	Fill,
	Group,
	ImageFormat,
	rect,
	type SkImage,
} from "react-native-skia";
import { measurePerfSpan } from "@/platform/perf";
import { averageColor } from "@/ui/color/color";
import { type EditorDocument, hasTransparency } from "../document/document";
import {
	type Rect,
	rectFromCorners,
	type Size,
	shortSide,
} from "../document/geometry";
import { CutCoverage } from "../layers/image/ImagePixels";
import type { ImageLayer } from "../layers/image/image";
import type { Layer } from "../layers/layer";
import { DocumentRenderScene, LayersRenderScene } from "./DocumentRenderScene";
import { decodedImages } from "./decodedImages";
import { decodeImageLayers } from "./decodeImageLayers";
import { drawOffscreen } from "./drawOffscreen";
import { loadLayerFonts } from "./fonts";
import { layersWithPreviews } from "./imageResolution";
import { keptBounds } from "./keptBounds";
import { offscreenPhotos } from "./photoCaches";
import { redactionReach } from "./redactionFilters";

// A thumbnail's shorter side, in pixels: a project card's print on a phone
// at 3x.
const THUMBNAIL_SIZE = 360;

// At a `scale` of 1, a document unit is a pixel.
export async function renderDocument(
	document: EditorDocument,
	scale = 1,
): Promise<SkImage> {
	return measurePerfSpan("tuck:render-document", async () => {
		// Nothing above an offscreen render waits for the fonts.
		await loadLayerFonts(document.layers);
		const decoded = await decodeImageLayers(
			document.layers,
			decodedImages,
			offscreenPhotos,
		);
		try {
			const width = Math.round(document.width * scale);
			const height = Math.round(document.height * scale);
			const scene = (
				<Group transform={[{ scale }]}>
					<DocumentRenderScene document={document} images={decoded.images} />
				</Group>
			);
			// Web's shared offscreen surface can be larger than the export, so a
			// layer clipped to the export size keeps backdrop filters clamping at
			// its edges rather than reading transparent pixels beyond them.
			const element =
				Platform.OS === "web" && redactionReach(document.layers) > 0 ? (
					<Group clip={rect(0, 0, width, height)}>
						<Group layer>{scene}</Group>
					</Group>
				) : (
					scene
				);
			const result = await drawOffscreen(element, { width, height });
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
// the canvas or where it's transparent.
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
	const { window, sample } = sampleWindow(document, point);
	const decoded = await decodeImageLayers(
		document.layers,
		decodedImages,
		offscreenPhotos,
	);
	try {
		// Web's surface can be larger than asked for. A layer the window's size
		// keeps filters clamping at its edges rather than the surface's.
		const image = await drawOffscreen(
			<Group clip={rect(0, 0, window.width, window.height)}>
				<Group layer>
					<Group
						transform={[{ translateX: -window.x }, { translateY: -window.y }]}
					>
						<DocumentRenderScene document={document} images={decoded.images} />
					</Group>
				</Group>
			</Group>,
			{ width: window.width, height: window.height },
		);
		if (!image) return null;
		try {
			const pixels = await image.readPixels(
				sample.x - window.x,
				sample.y - window.y,
				{
					width: sample.width,
					height: sample.height,
					colorType: ColorType.RGBA_8888,
					alphaType: AlphaType.Unpremul,
				},
			);
			return pixels ? averageColor(pixels) : null;
		} finally {
			image.dispose();
		}
	} finally {
		decoded.release();
	}
}

// The pixels the eyedropper averages, and the window it draws to get them: a
// redaction filters what's already drawn around it.
function sampleWindow(
	document: EditorDocument,
	point: { x: number; y: number },
): { window: Rect; sample: Rect } {
	const size = SAMPLE_RADIUS * 2 + 1;
	const around = {
		x: Math.floor(point.x) - SAMPLE_RADIUS,
		y: Math.floor(point.y) - SAMPLE_RADIUS,
		width: size,
		height: size,
	};
	const margin = Math.ceil(redactionReach(document.layers));
	if (margin === 0) return { window: around, sample: around };
	// Cut to the canvas, so filters clamp at its edges as export's do.
	const cut = ({ x, y, width, height }: Rect, grow: number) =>
		rectFromCorners(
			{ x: Math.max(0, x - grow), y: Math.max(0, y - grow) },
			{
				x: Math.min(Math.round(document.width), x + width + grow),
				y: Math.min(Math.round(document.height), y + height + grow),
			},
		);
	return { window: cut(around, margin), sample: cut(around, 0) };
}

// A data URL of a JPEG, or of a PNG when some of the canvas is transparent. It
// decodes previews, at most `previewLongSide` pixels long, instead of full camera
// photos where they're dense enough.
export async function renderThumbnail(
	document: EditorDocument,
	previewUri: (uri: string) => string | null,
	previewLongSide: number,
): Promise<string> {
	const scale = Math.min(1, THUMBNAIL_SIZE / shortSide(document));
	const layers = layersWithPreviews(
		document,
		scale,
		previewUri,
		// Web's previews are large enough for any thumbnail.
		Platform.OS === "web" ? Number.POSITIVE_INFINITY : previewLongSide,
	);
	const image = await renderDocument({ ...document, layers }, scale);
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
// most `maxScale` pixels to a document unit. Layers still where they are on the
// canvas need its `canvasSize`, which clips the photo as the editor does.
// Throws when they draw nothing.
export async function renderLayers(
	layers: Layer[],
	area: Rect,
	limits: { maxSide: number; maxScale: number },
	canvasSize?: Size,
	trimLayers?: Layer[],
): Promise<SkImage> {
	await loadLayerFonts(layers);
	// A spotlight dims the canvas around it, which is no part of the layers.
	const drawn = layers.filter((layer) => layer.type !== "spotlight");
	const measured = trimLayers
		? trimLayers.filter((layer) => layer.type !== "spotlight")
		: drawn;
	const { image } = await renderTrimmed(
		drawn,
		area,
		limits,
		(images) => (
			<LayersRenderScene
				layers={drawn}
				images={images}
				canvasSize={canvasSize}
			/>
		),
		measured.length > 0 && measured.length < drawn.length
			? (images) => (
					<LayersRenderScene
						layers={measured}
						images={images}
						canvasSize={canvasSize}
					/>
				)
			: undefined,
	);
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
	previewContent: (images: Map<string, SkImage>) => ReactNode = content,
): Promise<{ image: SkImage; rect: Rect }> {
	const decoded = await decodeImageLayers(
		layers,
		decodedImages,
		offscreenPhotos,
	);
	const boundBackdrop = Platform.OS === "web" && redactionReach(layers) > 0;
	const draw = (
		bounds: Rect,
		scale: number,
		width: number,
		height: number,
		render: (images: Map<string, SkImage>) => ReactNode,
		isolateBackdrop: boolean,
	) => {
		const scene = (
			<Group>
				<Fill blendMode="clear" />
				<Group
					transform={[
						{ scale },
						{ translateX: -bounds.x },
						{ translateY: -bounds.y },
					]}
				>
					{render(decoded.images)}
				</Group>
			</Group>
		);
		return drawOffscreen(
			isolateBackdrop ? (
				<Group clip={rect(0, 0, width, height)}>
					<Group layer>{scene}</Group>
				</Group>
			) : (
				scene
			),
			{ width, height },
		);
	};
	try {
		const quick = Math.min(
			maxScale,
			TRIM_SIZE / Math.max(area.width, area.height),
		);
		const width = Math.max(1, Math.round(area.width * quick));
		const height = Math.max(1, Math.round(area.height * quick));
		const preview = await draw(
			area,
			quick,
			width,
			height,
			previewContent,
			false,
		);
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
		const trimmed = {
			x: area.x + left,
			y: area.y + top,
			width: right - left,
			height: bottom - top,
		};
		const scale = Math.min(
			maxScale,
			maxSide / Math.max(trimmed.width, trimmed.height),
		);
		const image = await draw(
			trimmed,
			scale,
			Math.max(1, Math.round(trimmed.width * scale)),
			Math.max(1, Math.round(trimmed.height * scale)),
			content,
			boundBackdrop,
		);
		if (!image) throw new Error("Couldn't draw the selection");
		return { image, rect: trimmed };
	} finally {
		decoded.release();
	}
}
