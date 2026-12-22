import type { EditorDocument } from "../document/document";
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
	// Everything the canvas draws, under the docks too: a photo touching it has
	// its texture in use.
	drawnArea: Rect | undefined;
	hasPreview: (uri: string) => boolean;
	previewLongSide: number;
	maxTextureSize: number;
	// In bytes, for every photo drawn.
	textureBudget: number;
	// Drawn whole and enlarged by its tool, whatever its saved transform says.
	croppedLayerId?: string;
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

function hasUsableFullFile(
	layer: Pick<ImageLayer, "width" | "height">,
	view: FullImageView,
): boolean {
	const longSide = Math.max(layer.width, layer.height);
	return longSide > view.previewLongSide && longSide <= view.maxTextureSize;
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
	if (!hasUsableFullFile(layer, view)) return false;
	const magnification = Math.max(1, loupeZoom);
	if (magnification <= 1) {
		const visible = layer.locked ? view.visibleDocument : view.visibleFrame;
		if (!visible) return false;
		if (!intersectsRect(layerBoundsOf(layer), visible)) return false;
	}
	const previewScale =
		view.previewLongSide / Math.max(layer.width, layer.height);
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

// How far into the view, as a share of its size, a photo reaches before it can
// take the full file from another, so panning a little past an edge doesn't
// swap them back and forth.
const VIEW_EDGE = 0.05;

function reachesIntoView(bounds: Bounds, visible: Rect | undefined): boolean {
	if (!visible) return false;
	const x = visible.width * VIEW_EDGE;
	const y = visible.height * VIEW_EDGE;
	return intersectsRect(bounds, {
		x: visible.x + x,
		y: visible.y + y,
		width: visible.width - x * 2,
		height: visible.height - y * 2,
	});
}

// RGBA, as the GPU holds a photo.
function textureBytes(width: number, height: number): number {
	return width * height * 4;
}

// Which files choose first; within one, the topmost.
const CROPPED = 0;
const SETTLED = 1;
const AT_EDGE = 2;

type DrawnFile = {
	fullBytes: number;
	// Null without a preview, when the full file is drawn whatever is chosen.
	previewBytes: number | null;
	layerCount: number;
	// The layers that want the full file.
	wantedBy: string[];
	wasFull: boolean;
	turn: number;
};

function drawnFiles(
	layers: readonly Layer[],
	previous: ReadonlySet<string>,
	view: FullImageView,
): DrawnFile[] {
	const files = new Map<string, DrawnFile>();
	for (let i = layers.length - 1; i >= 0; i--) {
		const layer = layers[i];
		if (layer.hidden || layer.type !== "image") continue;
		const bounds = layerBoundsOf(layer);
		const wasFull = previous.has(layer.id);
		const cropped = layer.id === view.croppedLayerId;
		const magnification = loupeMagnificationForImage(
			layers,
			i,
			bounds,
			view.visibleFrame,
		);
		const wants = cropped
			? hasUsableFullFile(layer, view)
			: needsFullImage(layer, view, wasFull, magnification);
		const drawn =
			wants ||
			cropped ||
			magnification > 1 ||
			(view.drawnArea !== undefined && intersectsRect(bounds, view.drawnArea));
		if (!drawn) continue;

		let file = files.get(layer.uri);
		if (!file) {
			const previewScale = Math.min(
				1,
				view.previewLongSide / Math.max(layer.width, layer.height),
			);
			file = {
				fullBytes: textureBytes(layer.width, layer.height),
				previewBytes: view.hasPreview(layer.uri)
					? textureBytes(
							layer.width * previewScale,
							layer.height * previewScale,
						)
					: null,
				layerCount: 0,
				wantedBy: [],
				wasFull: false,
				turn: AT_EDGE,
			};
			files.set(layer.uri, file);
		}
		file.layerCount += 1;
		if (!wants) continue;
		file.wantedBy.push(layer.id);
		file.wasFull ||= wasFull;
		const settled =
			wasFull ||
			magnification > 1 ||
			reachesIntoView(
				bounds,
				layer.locked ? view.visibleDocument : view.visibleFrame,
			);
		file.turn = Math.min(
			file.turn,
			cropped ? CROPPED : settled ? SETTLED : AT_EDGE,
		);
	}
	return [...files.values()];
}

/**
 * IDs of visible image layers that should draw full resolution, reusing
 * `previous` when the set hasn't changed. The photo being cropped comes first,
 * then the topmost, for as long as every texture drawn fits `textureBudget`.
 *
 * Asked again with its own answer and the same view, it returns that answer:
 * callers feed it back while rendering.
 */
export function fullImageLayerIds(
	layers: readonly Layer[],
	previous: ReadonlySet<string>,
	view: FullImageView,
): ReadonlySet<string> {
	const files = drawnFiles(layers, previous, view);
	let total = 0;
	for (const file of files) total += file.previewBytes ?? file.fullBytes;

	// A photo that wasn't full leaves room for one more preview, so one coming
	// into view doesn't push it straight back out.
	const room = textureBytes(view.previewLongSide, view.previewLongSide);
	const chosen = new Set<string>();
	const wanted = files.filter((file) => file.wantedBy.length > 0);
	for (const file of wanted.sort((a, b) => a.turn - b.turn)) {
		let added = 0;
		if (file.previewBytes !== null) {
			// A layer that stays on the preview keeps its texture in use.
			const dropsPreview = file.wantedBy.length === file.layerCount;
			added = file.fullBytes - (dropsPreview ? file.previewBytes : 0);
		}
		const budget =
			file.wasFull || file.turn === CROPPED
				? view.textureBudget
				: view.textureBudget - room;
		if (total + added > budget) continue;
		total += added;
		for (const id of file.wantedBy) chosen.add(id);
	}

	if (chosen.size === 0) return previous.size === 0 ? previous : EMPTY_IDS;
	if (
		chosen.size === previous.size &&
		[...chosen].every((id) => previous.has(id))
	) {
		return previous;
	}
	return chosen;
}

/**
 * The layers for one offscreen draw of the document at `scale`, with each
 * photo's preview in place of its file where the preview is dense enough.
 */
export function layersWithPreviews(
	document: EditorDocument,
	scale: number,
	previewUri: (uri: string) => string | null,
	previewLongSide: number,
): Layer[] {
	const shown = { x: 0, y: 0, width: document.width, height: document.height };
	const full = fullImageLayerIds(document.layers, EMPTY_IDS, {
		viewScale: scale,
		pixelRatio: 1,
		visibleDocument: shown,
		visibleFrame: shown,
		drawnArea: shown,
		hasPreview: (uri) => previewUri(uri) !== null,
		previewLongSide,
		maxTextureSize: Number.POSITIVE_INFINITY,
		textureBudget: Number.POSITIVE_INFINITY,
	});
	return document.layers.map((layer) =>
		layer.type === "image" && !full.has(layer.id)
			? { ...layer, uri: previewUri(layer.uri) ?? layer.uri }
			: layer,
	);
}
