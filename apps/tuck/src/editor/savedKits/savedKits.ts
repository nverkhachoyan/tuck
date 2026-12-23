// Kits people save from their own layers, kept on the device outside any
// project: placing one imports copies of its images, so removing a kit later
// never breaks a project. `kitStorage.ts` (or `.web.ts`) keeps them; this is
// the pure part.

import type { LayerGroup } from "../document/document";
import {
	type Box,
	groupBounds,
	type Rect,
	type Size,
} from "../document/geometry";
import { withImageFiles } from "../layers/image/image";
import {
	isLayer,
	type Layer,
	layerFiles,
	layerKindName,
	transformLayerAbout,
} from "../layers/layer";
import type { CopiedLayers } from "../layers/layerEdits";

export const KIT_NAME_MAX_LENGTH = 40;
export const SAVED_KIT_THUMBNAIL_MAX_SIDE = 360;

export type SavedKitAsset = {
	file: string;
	opaque: boolean;
};

export type SavedKit = {
	id: string;
	name: string;
	width: number;
	height: number;
	layerCount: number;
	// When it was saved or last placed: the most recent come first.
	usedAt: number;
	thumbnail?: string;
	// The `THUMBNAIL_DRAWING_VERSION` that drew the thumbnail.
	drawingVersion?: number;
};

export type SavedKitPayload = {
	version: 1;
	// Centered around (0, 0), with image, mask, fill, and redaction-mask URIs
	// mapped to kit asset filenames.
	layers: Layer[];
	groups: LayerGroup[];
	assets: SavedKitAsset[];
};

// Bump when the index's format changes, and teach `parseKitIndex` to read
// the older one.
const INDEX_VERSION = 1;
const KIT_ASSET_FILE = /^asset-[0-9]+\.(jpg|png)$/;
const KIT_THUMBNAIL = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/;

export function newKitId(now: number): string {
	return `kit-${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function kitName(raw: string, fallback = "Untitled kit"): string {
	const cleaned = raw
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, KIT_NAME_MAX_LENGTH)
		.trim();
	return cleaned.length > 0 ? cleaned : fallback;
}

export function defaultKitName(copied: CopiedLayers): string {
	if (copied.groups.length === 1 && copied.groups[0].name) {
		return kitName(copied.groups[0].name);
	}
	if (copied.layers.length === 1) {
		const layer = copied.layers[0];
		return kitName(layer.name || layerKindName(layer));
	}
	return `${copied.layers.length}-layer kit`;
}

export function isKitAssetFileName(value: unknown): value is string {
	return typeof value === "string" && KIT_ASSET_FILE.test(value);
}

export function isSavedKit(value: unknown): value is SavedKit {
	if (typeof value !== "object" || value === null) return false;
	const { id, name, width, height, layerCount, usedAt, thumbnail } =
		value as Record<string, unknown>;
	return (
		typeof id === "string" &&
		/^kit-[a-z0-9-]+$/.test(id) &&
		typeof name === "string" &&
		name.trim().length > 0 &&
		name.length <= KIT_NAME_MAX_LENGTH &&
		isPositive(width) &&
		isPositive(height) &&
		typeof layerCount === "number" &&
		Number.isInteger(layerCount) &&
		layerCount > 0 &&
		typeof usedAt === "number" &&
		Number.isFinite(usedAt) &&
		(thumbnail === undefined ||
			(typeof thumbnail === "string" && KIT_THUMBNAIL.test(thumbnail)))
	);
}

function isKitAsset(value: unknown): value is SavedKitAsset {
	if (typeof value !== "object" || value === null) return false;
	const { file, opaque } = value as Record<string, unknown>;
	return isKitAssetFileName(file) && typeof opaque === "boolean";
}

function isKitGroup(value: unknown): value is LayerGroup {
	if (typeof value !== "object" || value === null) return false;
	const { id, name, layerIds, from } = value as Record<string, unknown>;
	return (
		typeof id === "string" &&
		typeof name === "string" &&
		Array.isArray(layerIds) &&
		layerIds.every((layerId) => typeof layerId === "string") &&
		(from === undefined || from === "find")
	);
}

export function isSavedKitPayload(value: unknown): value is SavedKitPayload {
	if (typeof value !== "object" || value === null) return false;
	const { version, layers, groups, assets } = value as Record<string, unknown>;
	if (
		version !== 1 ||
		!Array.isArray(layers) ||
		layers.length === 0 ||
		!layers.every(isLayer) ||
		!Array.isArray(groups) ||
		!groups.every(isKitGroup) ||
		!Array.isArray(assets) ||
		!assets.every(isKitAsset)
	) {
		return false;
	}
	const assetFiles = new Set(assets.map((asset) => asset.file));
	const referenced = new Set<string>();
	for (const layer of layers) {
		for (const file of layerFiles(layer)) {
			if (!isKitAssetFileName(file) || !assetFiles.has(file)) return false;
			referenced.add(file);
		}
	}
	return assetFiles.size === referenced.size;
}

/**
 * The kits in a saved index, most recently used first, leaving out any that
 * aren't valid. An index that can't be read at all holds none.
 */
export function parseKitIndex(json: string | null): SavedKit[] {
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
		const { kits } = value as { kits?: unknown };
		return Array.isArray(kits) ? recentKitsFirst(kits.filter(isSavedKit)) : [];
	} catch {
		return [];
	}
}

export function serializeKitIndex(kits: readonly SavedKit[]): string {
	return JSON.stringify({ version: INDEX_VERSION, kits });
}

export function recentKitsFirst<T extends SavedKit>(kits: readonly T[]): T[] {
	return kits.slice().sort((a, b) => b.usedAt - a.usedAt);
}

/** The kits with `id` marked as used at `now`, which moves it first. */
export function withKitUsed<T extends SavedKit>(
	kits: readonly T[],
	id: string,
	now: number,
): T[] {
	return recentKitsFirst(
		kits.map((kit) => (kit.id === id ? { ...kit, usedAt: now } : kit)),
	);
}

/** The kits with `id` renamed, normalized as `kitName` does. */
export function withKitRenamed<T extends SavedKit>(
	kits: readonly T[],
	id: string,
	name: string,
): T[] {
	const next = kitName(name);
	return kits.map((kit) => (kit.id === id ? { ...kit, name: next } : kit));
}

export function remapKitLayerUris(
	layers: readonly Layer[],
	map: (uri: string) => string,
): Layer[] {
	return layers.map((layer) => {
		if (layer.type === "image") return withImageFiles(layer, map);
		if (layer.type === "redaction" && layer.shape === "mask") {
			return { ...layer, mask: map(layer.mask) };
		}
		return layer;
	});
}

export function normalizeKitPayload(
	copied: CopiedLayers,
	boxOf: (layer: Layer) => Box,
): {
	payload: SavedKitPayload;
	width: number;
	height: number;
	sourceAssets: Map<string, SavedKitAsset>;
} {
	const bounds = groupBounds(
		copied.layers.map((layer) => ({
			transform: layer.transform,
			box: boxOf(layer),
		})),
	);
	if (!bounds) throw new Error("Nothing to save in kit.");
	const { transform: center, box } = bounds;
	const centered = copied.layers.map(
		(layer): Layer => ({
			...layer,
			transform: {
				...layer.transform,
				x: layer.transform.x - center.x,
				y: layer.transform.y - center.y,
			},
		}),
	);

	// Same opacity rule and order as the clipboard's image files.
	const files = new Map<string, boolean>();
	for (const layer of copied.layers) {
		if (layer.type === "image") {
			files.set(layer.uri, layer.opaque);
			if (layer.mask !== undefined) files.set(layer.mask, false);
			for (const fill of layer.fills ?? []) files.set(fill.uri, false);
		} else if (layer.type === "redaction" && layer.shape === "mask") {
			files.set(layer.mask, false);
		}
	}

	const assets: SavedKitAsset[] = [];
	const fileByUri = new Map<string, string>();
	const sourceAssets = new Map<string, SavedKitAsset>();
	let index = 0;
	for (const [uri, opaque] of files) {
		const asset: SavedKitAsset = {
			file: `asset-${index}.${opaque ? "jpg" : "png"}`,
			opaque,
		};
		index += 1;
		assets.push(asset);
		fileByUri.set(uri, asset.file);
		sourceAssets.set(uri, asset);
	}

	const layers = remapKitLayerUris(
		centered,
		(uri) => fileByUri.get(uri) ?? uri,
	);
	return {
		payload: {
			version: 1,
			layers,
			groups: copied.groups.map((group) => ({
				...group,
				layerIds: [...group.layerIds],
			})),
			assets,
		},
		width: Math.max(1, box.halfWidth * 2),
		height: Math.max(1, box.halfHeight * 2),
		sourceAssets,
	};
}

export function fitKitToArea(
	copied: CopiedLayers,
	kitSize: Size,
	area: Rect,
): CopiedLayers {
	const scale = Math.min(
		1,
		(area.width * 0.85) / Math.max(1, kitSize.width),
		(area.height * 0.85) / Math.max(1, kitSize.height),
	);
	const dx = area.x + area.width / 2;
	const dy = area.y + area.height / 2;
	return {
		layers: copied.layers.map((layer) =>
			transformLayerAbout(layer, {
				pivot: { x: 0, y: 0 },
				dx,
				dy,
				scale,
				rotation: 0,
			}),
		),
		groups: copied.groups,
	};
}

function isPositive(value: unknown): boolean {
	return typeof value === "number" && Number.isFinite(value) && value > 0;
}
