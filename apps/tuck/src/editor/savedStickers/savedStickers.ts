// Stickers people save from their own images, kept on the device outside any
// project: placing one copies its image into the project, like a bundled
// sticker's, so removing it later never breaks a project.
// `stickerStorage.ts` (or `.web.ts`) keeps them; this is the pure part.

import { boundingBox, type Size } from "../document/geometry";
import { layerBlendMode } from "../layers/base";
import {
	hasImageStyle,
	type ImageLayer,
	imageFrameBounds,
} from "../layers/image/image";
import { imageCrop } from "../layers/image/imageCrop";
import { isCutOut } from "../layers/image/mask";
import { isClippedToCanvas, type Layer } from "../layers/layer";

/** An image ready to become a sticker or a layer, as a URI it may take. */
export type StickerImage = {
	uri: string;
	width: number;
	height: number;
	// A JPEG if every pixel is opaque, else a PNG.
	opaque: boolean;
};

export type SavedSticker = {
	id: string;
	width: number;
	height: number;
	opaque: boolean;
	// When it was saved or last placed: the most recent come first.
	usedAt: number;
};

// A saved sticker's longer side, at most, in pixels: twice a bundled one's,
// since it may be a logo or a cutout people want to use large.
export const SAVED_STICKER_MAX_SIDE = 1024;

// Bump when the index's format changes, and teach `parseStickerIndex` to read
// the older one.
const INDEX_VERSION = 1;

export function newStickerId(now: number): string {
	return `sticker-${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function stickerFileName({
	id,
	opaque,
}: Pick<SavedSticker, "id" | "opaque">): string {
	return `${id}.${opaque ? "jpg" : "png"}`;
}

export function isSavedSticker(value: unknown): value is SavedSticker {
	if (typeof value !== "object" || value === null) return false;
	const { id, width, height, opaque, usedAt } = value as Record<
		string,
		unknown
	>;
	return (
		typeof id === "string" &&
		/^sticker-[a-z0-9-]+$/.test(id) &&
		isPositive(width) &&
		isPositive(height) &&
		typeof opaque === "boolean" &&
		typeof usedAt === "number" &&
		Number.isFinite(usedAt)
	);
}

/**
 * The selected layers that would make a sticker: the visible ones, or none when
 * there's nothing to make. A sticker alone already is one, and a redaction alone
 * has nothing under it to hide.
 */
export function layersForSticker(layers: readonly Layer[]): Layer[] {
	const shown = layers.filter((layer) => !layer.hidden);
	const makesOne =
		shown.length === 1
			? shown[0].type !== "redaction" &&
				!(shown[0].type === "image" && shown[0].sticker)
			: shown.some((layer) => layer.type !== "redaction");
	return makesOne ? shown : [];
}

/**
 * A layer at its full size, however small it's shown, still turned and
 * stretched as it is.
 */
export function fullSizeLayer(layer: Layer): Layer {
	const { scaleX, scaleY, rotation } = layer.transform;
	const longest = Math.max(scaleX, scaleY);
	return {
		...layer,
		transform: {
			x: 0,
			y: 0,
			rotation,
			scaleX: scaleX / longest,
			scaleY: scaleY / longest,
		},
	};
}

/**
 * Whether an image on a `canvasSize` canvas looks just like its file, so the
 * file can be the sticker.
 */
export function looksLikeItsFile(layer: ImageLayer, canvasSize: Size): boolean {
	const { transform, opacity = 1 } = layer;
	return (
		!isCutOut(layer) &&
		imageCrop(layer) === null &&
		!layer.fills &&
		!layer.adjustments &&
		!layer.flipped &&
		!layer.flippedY &&
		layerBlendMode(layer) === "normal" &&
		!hasImageStyle(layer) &&
		opacity === 1 &&
		transform.rotation === 0 &&
		transform.scaleX === transform.scaleY &&
		!isCropped(layer, canvasSize)
	);
}

// Whether the canvas cuts off at least a pixel. Cropping lands the canvas on
// whole pixels, which can leave less than one of the photo hanging over.
function isCropped(layer: ImageLayer, canvasSize: Size): boolean {
	if (!isClippedToCanvas(layer)) return false;
	const { x, y } = layer.transform;
	const frame = imageFrameBounds(layer);
	const { halfWidth, halfHeight } = boundingBox(layer.transform, {
		halfWidth: frame.width / 2,
		halfHeight: frame.height / 2,
	});
	const overhang = Math.max(
		halfWidth - x,
		halfHeight - y,
		x + halfWidth - canvasSize.width,
		y + halfHeight - canvasSize.height,
	);
	// A millionth of a pixel of rounding error doesn't hide a whole one.
	return overhang > 1 - 1e-6;
}

function isPositive(value: unknown): boolean {
	return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export function recentFirst<T extends SavedSticker>(stickers: T[]): T[] {
	return stickers.slice().sort((a, b) => b.usedAt - a.usedAt);
}

/**
 * The stickers in a saved index, most recently used first, leaving out any
 * that aren't valid. An index that can't be read at all holds none.
 */
export function parseStickerIndex(json: string | null): SavedSticker[] {
	if (json === null) return [];
	try {
		const value: unknown = JSON.parse(json);
		if (
			typeof value !== "object" ||
			value === null ||
			(value as { version?: unknown }).version !== INDEX_VERSION
		) {
			return [];
		}
		const { stickers } = value as { stickers?: unknown };
		return Array.isArray(stickers)
			? recentFirst(stickers.filter(isSavedSticker))
			: [];
	} catch {
		return [];
	}
}

export function serializeStickerIndex(stickers: SavedSticker[]): string {
	return JSON.stringify({ version: INDEX_VERSION, stickers });
}

/** The stickers with `id` marked as used at `now`, which moves it first. */
export function withStickerUsed<T extends SavedSticker>(
	stickers: T[],
	id: string,
	now: number,
): T[] {
	return recentFirst(
		stickers.map((sticker) =>
			sticker.id === id ? { ...sticker, usedAt: now } : sticker,
		),
	);
}
