import { ImageFormat } from "react-native-skia";
import {
	copyToTemporaryFile,
	deleteTemporaryFile,
} from "@/platform/temporaryFile";
import type { EditorDocument } from "../document/document";
import { type Box, groupBounds, type Rect } from "../document/geometry";
import type { EditorHost } from "../editorHost";
import type { Layer } from "../layers/layer";
import {
	type CopiedLayers,
	copyLayersWithRedactions,
} from "../layers/layerEdits";
import { THUMBNAIL_DRAWING_VERSION } from "../layers/redaction/redaction";
import { renderLayers } from "../render/renderDocument";
import {
	addKit,
	copyKitAssetsToTemp,
	loadKitPayload,
	markKitUsed,
} from "./kitStorage";
import {
	defaultKitName,
	fitKitToArea,
	kitName,
	newKitId,
	normalizeKitPayload,
	remapKitLayerUris,
	SAVED_KIT_THUMBNAIL_MAX_SIDE,
	type SavedKit,
} from "./savedKits";

type Listener = (kit: SavedKit) => void;

const listeners = new Set<Listener>();

/** Calls `listener` with each kit saved from now on, until unsubscribed. */
export function onKitSaved(listener: Listener): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/**
 * Saves the selected layers as a kit, with a thumbnail rendered from the
 * visible ones. Takes over the temporary asset copies it makes, and tells
 * whoever lists the kits (`onKitSaved`). Throws if it fails.
 */
export async function saveKitFromSelection(
	document: EditorDocument,
	selectedLayerIds: readonly string[],
	boundsOf: (layer: Layer) => Box,
	name?: string,
): Promise<SavedKit> {
	const copied = copyLayersWithRedactions(document, selectedLayerIds, boundsOf);
	if (!copied || copied.layers.length === 0) {
		throw new Error("Nothing is selected.");
	}
	const { payload, width, height, sourceAssets } = normalizeKitPayload(
		copied,
		boundsOf,
	);
	const now = Date.now();

	let thumbnail: string | undefined;
	const visible = copied.layers.filter((layer) => !layer.hidden);
	if (visible.length > 0) {
		const bounds = groupBounds(
			visible.map((layer) => ({
				transform: layer.transform,
				box: boundsOf(layer),
			})),
		);
		if (bounds) {
			const { transform: center, box } = bounds;
			const image = await renderLayers(
				visible,
				{
					x: center.x - box.halfWidth,
					y: center.y - box.halfHeight,
					width: Math.max(1, box.halfWidth * 2),
					height: Math.max(1, box.halfHeight * 2),
				},
				{ maxSide: SAVED_KIT_THUMBNAIL_MAX_SIDE, maxScale: 1 },
			);
			try {
				const base64 = await image.encodeToBase64(ImageFormat.PNG);
				thumbnail = `data:image/png;base64,${base64}`;
			} finally {
				image.dispose();
			}
		}
	}

	const kit: SavedKit = {
		id: newKitId(now),
		name: name === undefined ? defaultKitName(copied) : kitName(name),
		width,
		height,
		layerCount: copied.layers.length,
		usedAt: now,
		...(thumbnail === undefined
			? {}
			: { thumbnail, drawingVersion: THUMBNAIL_DRAWING_VERSION }),
	};

	const assetTempUris = new Map<string, string>();
	const createdTempUris: string[] = [];
	try {
		for (const [sourceUri, asset] of sourceAssets) {
			const tempUri = await copyToTemporaryFile(sourceUri);
			createdTempUris.push(tempUri);
			assetTempUris.set(asset.file, tempUri);
		}
		await addKit(kit, payload, assetTempUris);
	} catch (error) {
		for (const uri of createdTempUris) deleteTemporaryFile(uri);
		throw error;
	}

	for (const listener of listeners) listener(kit);
	return kit;
}

/**
 * Imports a kit's assets into the target project, fits its layers to `area`,
 * and returns them ready for `pasteLayers`.
 */
export async function insertSavedKit(
	kit: SavedKit,
	addImage: EditorHost["addImage"],
	area: Rect,
): Promise<CopiedLayers> {
	const payload = await loadKitPayload(kit.id);
	const tempUris = await copyKitAssetsToTemp(kit.id, payload.assets);
	const imported = new Map<string, string>();
	const remaining = new Map(tempUris);
	try {
		for (const asset of payload.assets) {
			const tempUri = remaining.get(asset.file);
			if (tempUri === undefined)
				throw new Error("This kit's image is missing.");
			const storedUri = await addImage(tempUri, asset.opaque);
			imported.set(asset.file, storedUri);
			remaining.delete(asset.file);
		}
	} catch (error) {
		for (const uri of remaining.values()) deleteTemporaryFile(uri);
		throw error;
	}
	const remapped = remapKitLayerUris(payload.layers, (uri) => {
		const stored = imported.get(uri);
		if (stored === undefined) throw new Error("This kit's image is missing.");
		return stored;
	});
	const fitted = fitKitToArea(
		{ layers: remapped, groups: payload.groups },
		{ width: kit.width, height: kit.height },
		area,
	);
	await markKitUsed(kit.id, Date.now());
	return fitted;
}
