import { boundingBox, type Rect } from "../document/geometry.ts";
import type { ImageLayer } from "../layers/image/image.ts";
import type { Layer } from "../layers/layer.ts";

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

function intersects(
	left: number,
	top: number,
	right: number,
	bottom: number,
	rect: Rect,
): boolean {
	return (
		right > rect.x &&
		left < rect.x + rect.width &&
		bottom > rect.y &&
		top < rect.y + rect.height
	);
}

/**
 * Whether an oversized image layer should draw its full-resolution file instead
 * of its downscaled preview: only while visible in the viewport, within GPU
 * texture limits, and drawn denser than the preview's pixels.
 */
export function needsFullImage(
	layer: Pick<ImageLayer, "width" | "height" | "transform" | "locked">,
	view: FullImageView,
	wasFull = false,
): boolean {
	if (view.viewScale <= 0 || view.previewLongSide <= 0) return false;
	const longSide = Math.max(layer.width, layer.height);
	if (longSide <= view.previewLongSide || longSide > view.maxTextureSize) {
		return false;
	}
	const visible = layer.locked ? view.visibleDocument : view.visibleFrame;
	if (!visible) return false;
	const { halfWidth, halfHeight } = boundingBox(layer.transform, {
		halfWidth: layer.width / 2,
		halfHeight: layer.height / 2,
	});
	if (
		!intersects(
			layer.transform.x - halfWidth,
			layer.transform.y - halfHeight,
			layer.transform.x + halfWidth,
			layer.transform.y + halfHeight,
			visible,
		)
	) {
		return false;
	}
	const previewScale = view.previewLongSide / longSide;
	const layerScale = Math.max(
		Math.abs(layer.transform.scaleX),
		Math.abs(layer.transform.scaleY),
	);
	const drawnScale = view.viewScale * layerScale * view.pixelRatio;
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
	for (const layer of layers) {
		if (layer.hidden || layer.type !== "image") continue;
		const wasFull = previous.has(layer.id);
		if (!needsFullImage(layer, view, wasFull)) continue;
		if (wasFull) kept += 1;
		next ??= new Set();
		next.add(layer.id);
	}
	if (next === null) return previous.size === 0 ? previous : EMPTY_IDS;
	if (next.size === previous.size && kept === previous.size) return previous;
	return next;
}
