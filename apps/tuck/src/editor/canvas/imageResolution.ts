import { boundingBox, type Rect, toDocumentSpace } from "../document/geometry";
import type { ImageLayer } from "../layers/image/image";
import { imageVisibleSize } from "../layers/image/imageCrop";
import type { Layer } from "../layers/layer";
import { type LoupeLayer, loupeSource } from "../layers/loupe/loupe";

// Keep the full image until zoomed slightly past the enter threshold so tiny
// adjustments around the boundary don't flip between preview and full.
export const FULL_IMAGE_EXIT_RATIO = 0.9;

export type FullImageView = {
	viewScale: number;
	pixelRatio: number;
	visibleDocument: Rect | undefined;
	visibleFrame: Rect | undefined;
	previewLongSide: number;
	maxTextureSize: number;
};

type Bounds = { left: number; top: number; right: number; bottom: number };

function intersectsRect(bounds: Bounds, rect: Rect): boolean {
	return (
		bounds.right > rect.x &&
		bounds.left < rect.x + rect.width &&
		bounds.bottom > rect.y &&
		bounds.top < rect.y + rect.height
	);
}

type BoundsLayer =
	| Pick<
			ImageLayer,
			| "type"
			| "width"
			| "height"
			| "transform"
			| "crop"
			| "sticker"
			| "mask"
			| "maskStrokes"
	  >
	| Pick<LoupeLayer, "type" | "width" | "height" | "transform">;

function layerBoundsOf(layer: BoundsLayer): Bounds {
	const size = layer.type === "image" ? imageVisibleSize(layer) : layer;
	const { halfWidth, halfHeight } = boundingBox(layer.transform, {
		halfWidth: size.width / 2,
		halfHeight: size.height / 2,
	});
	return {
		left: layer.transform.x - halfWidth,
		top: layer.transform.y - halfHeight,
		right: layer.transform.x + halfWidth,
		bottom: layer.transform.y + halfHeight,
	};
}

/** Document-space area sampled inside `loupe`'s magnified lens. */
export function loupeSourceRect(loupe: LoupeLayer): Rect {
	const sourceDoc = toDocumentSpace(loupe.transform, loupeSource(loupe));
	const lensBox = boundingBox(loupe.transform, {
		halfWidth: loupe.width / 2,
		halfHeight: loupe.height / 2,
	});
	const halfW = lensBox.halfWidth / loupe.zoom;
	const halfH = lensBox.halfHeight / loupe.zoom;
	return {
		x: sourceDoc.x - halfW,
		y: sourceDoc.y - halfH,
		width: halfW * 2,
		height: halfH * 2,
	};
}

function loupeMagnificationForImage(
	layers: readonly Layer[],
	imageIndex: number,
	imageBounds: Bounds,
	visibleFrame: Rect | undefined,
): number {
	if (!visibleFrame) return 1;
	let maxZoom = 1;
	for (let i = imageIndex + 1; i < layers.length; i++) {
		const candidate = layers[i];
		if (candidate.hidden || candidate.type !== "loupe") continue;
		if (!intersectsRect(layerBoundsOf(candidate), visibleFrame)) continue;
		if (intersectsRect(imageBounds, loupeSourceRect(candidate))) {
			maxZoom = Math.max(maxZoom, candidate.zoom);
		}
	}
	return maxZoom;
}

/**
 * Whether an oversized image layer should draw its full-resolution file instead
 * of its downscaled preview: only while visible in the viewport (directly or
 * through a magnifying loupe above it), within GPU texture limits, and drawn
 * denser than the preview's pixels.
 */
export function needsFullImage(
	layer: Pick<
		ImageLayer,
		| "type"
		| "width"
		| "height"
		| "transform"
		| "locked"
		| "crop"
		| "sticker"
		| "mask"
		| "maskStrokes"
	>,
	view: FullImageView,
	wasFull = false,
	loupeZoom = 1,
): boolean {
	if (view.viewScale <= 0 || view.previewLongSide <= 0) return false;
	const longSide = Math.max(layer.width, layer.height);
	if (longSide <= view.previewLongSide || longSide > view.maxTextureSize) {
		return false;
	}
	const magnification = Math.max(1, loupeZoom);
	if (magnification <= 1) {
		const visible = layer.locked ? view.visibleDocument : view.visibleFrame;
		if (!visible) return false;
		if (!intersectsRect(layerBoundsOf(layer), visible)) return false;
	}
	const previewScale = view.previewLongSide / longSide;
	const layerScale = Math.max(
		Math.abs(layer.transform.scaleX),
		Math.abs(layer.transform.scaleY),
	);
	const drawnScale =
		view.viewScale * layerScale * view.pixelRatio * magnification;
	const threshold = wasFull
		? previewScale * FULL_IMAGE_EXIT_RATIO
		: previewScale;
	return drawnScale > threshold;
}

const EMPTY_IDS: ReadonlySet<string> = new Set();

/**
 * IDs of visible image layers that should draw full resolution, reusing
 * `previous` when the set hasn't changed.
 */
export function fullImageLayerIds(
	layers: readonly Layer[],
	previous: ReadonlySet<string>,
	view: FullImageView,
): ReadonlySet<string> {
	let next: Set<string> | null = null;
	let kept = 0;
	for (let i = 0; i < layers.length; i++) {
		const layer = layers[i];
		if (layer.hidden || layer.type !== "image") continue;
		const wasFull = previous.has(layer.id);
		const magnification = loupeMagnificationForImage(
			layers,
			i,
			layerBoundsOf(layer),
			view.visibleFrame,
		);
		if (!needsFullImage(layer, view, wasFull, magnification)) continue;
		if (wasFull) kept += 1;
		next ??= new Set();
		next.add(layer.id);
	}
	if (next === null) return previous.size === 0 ? previous : EMPTY_IDS;
	if (next.size === previous.size && kept === previous.size) return previous;
	return next;
}
