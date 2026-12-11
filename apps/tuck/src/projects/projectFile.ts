import {
	type EditorDocument,
	isColorOrNull,
	isFields,
	isLayer,
	isPositive,
	layerFiles,
} from "../editor/core.ts";
import { formatCreatedAt } from "./formatCreatedAt.ts";

// Bump, and extend `upgradeProject`, only when older builds would lose data, as v5's mask
// files they'd remove as unused. They already list unknown layers and files as unavailable.
export const PROJECT_VERSION = 5;

export const PHOTO_FILE = "original.jpg";

const ADDED_PHOTO_FILE = /^image-[a-z0-9-]+\.(jpg|png)$/;

export function newImageFile(opaque: boolean): string {
	const random = Math.random().toString(36).slice(2, 8);
	return `image-${Date.now().toString(36)}-${random}.${opaque ? "jpg" : "png"}`;
}

// Older builds only recognize JPEGs; rejecting unknown names marks newer projects unavailable.
export function isImageFile(uri: string): boolean {
	return uri === PHOTO_FILE || ADDED_PHOTO_FILE.test(uri);
}

export type SavedProject = {
	version: number;
	createdAt: number;
	updatedAt: number;
	// Image URIs store filenames, not paths, because iOS app updates move the container.
	document: EditorDocument;
	thumbnail?: ProjectThumbnail;
	name?: string;
};

// Saves carry the previous thumbnail over, so updatedAt can lag the document.
export type ProjectThumbnail = { url: string; updatedAt: number };

export type ProjectSummary =
	| {
			id: string;
			status: "ready";
			createdAt: number;
			updatedAt: number;
			// The canvas's size in pixels.
			width: number;
			height: number;
			label: string;
			thumbnail: string | null;
			thumbnailOutdated: boolean;
	  }
	| { id: string; status: "unavailable" };

export function mapImageUris(
	document: EditorDocument,
	map: (uri: string) => string,
): EditorDocument {
	return {
		...document,
		layers: document.layers.map((layer) => {
			if (layer.type === "image") {
				return {
					...layer,
					uri: map(layer.uri),
					...(layer.mask !== undefined && { mask: map(layer.mask) }),
				};
			}
			if (layer.type === "redaction" && layer.shape === "mask") {
				return { ...layer, mask: map(layer.mask) };
			}
			return layer;
		}),
	};
}

export function imageFiles(document: EditorDocument): Set<string> {
	return new Set(document.layers.flatMap(layerFiles));
}

export function parseSavedProject(json: string): SavedProject | null {
	try {
		const value = upgradeProject(JSON.parse(json));
		if (!isSavedProject(value)) return null;
		// Drop invalid thumbnail or name rather than failing the whole project.
		const { thumbnail, name, ...project } = value;
		const named = typeof name === "string" ? projectName(name) : null;
		return {
			...project,
			...(isThumbnail(thumbnail) && { thumbnail }),
			...(named !== null && { name: named }),
		};
	} catch {
		return null;
	}
}

export const NAME_MAX_LENGTH = 60;

export function projectName(text: string): string | null {
	const name = text
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, NAME_MAX_LENGTH)
		.trim();
	return name || null;
}

const COPY_SUFFIX = / copy(?: \d+)?$/;

export function copyName(label: string, taken: Iterable<string>): string {
	const listed = new Set(taken);
	const base = label
		.replace(COPY_SUFFIX, "")
		.slice(0, NAME_MAX_LENGTH - " copy 99".length)
		.trim();
	for (let count = 1; ; count++) {
		const name = count === 1 ? `${base} copy` : `${base} copy ${count}`;
		if (!listed.has(name)) return name;
	}
}

export function projectLabel(
	document: EditorDocument,
	createdAt: number,
	name?: string | null,
): string {
	if (name) return name;
	for (let i = document.layers.length - 1; i >= 0; i--) {
		const layer = document.layers[i];
		const text = layer.type === "text" ? layer.text.replace(/\s+/g, " ") : "";
		if (!layer.hidden && text.trim()) return text.trim();
	}
	const bottom = document.layers[0];
	const kind =
		bottom?.type === "image" && bottom.sticker !== true ? "Photo" : "Canvas";
	return `${kind} · ${formatCreatedAt(createdAt)}`;
}

function upgradeProject(value: unknown): unknown {
	const upgraded = upgradeFromVersion1(value);
	const opaque = upgradeImageOpacity(
		isFields(upgraded) && upgraded.version === 2
			? { ...upgraded, version: 3 }
			: upgraded,
	);
	const grouped =
		isFields(opaque) && opaque.version === 3 && isFields(opaque.document)
			? { ...opaque, version: 4, document: { ...opaque.document, groups: [] } }
			: opaque;
	return isFields(grouped) && grouped.version === 4
		? { ...grouped, version: 5 }
		: grouped;
}

// Pre-transparency image layers were always JPEG, so default missing opaque to true.
function upgradeImageOpacity(value: unknown): unknown {
	if (
		!isFields(value) ||
		!isFields(value.document) ||
		!Array.isArray(value.document.layers)
	) {
		return value;
	}
	const layers: unknown[] = value.document.layers;
	return {
		...value,
		document: {
			...value.document,
			layers: layers.map((layer) =>
				isFields(layer) && layer.type === "image" && !("opaque" in layer)
					? { ...layer, opaque: true }
					: layer,
			),
		},
	};
}

function upgradeFromVersion1(value: unknown): unknown {
	if (
		!isFields(value) ||
		value.version !== 1 ||
		!isFields(value.document) ||
		!Array.isArray(value.document.layers)
	) {
		return value;
	}
	const layers: unknown[] = value.document.layers;
	return {
		...value,
		version: 2,
		document: {
			...value.document,
			background: null,
			layers: layers.map((layer, index) =>
				isFields(layer)
					? {
							...layer,
							locked: index === 0,
							...(layer.type === "image" && { flipped: false }),
						}
					: layer,
			),
		},
	};
}

function isSavedProject(value: unknown): value is SavedProject {
	return (
		isFields(value) &&
		value.version === PROJECT_VERSION &&
		typeof value.createdAt === "number" &&
		typeof value.updatedAt === "number" &&
		isDocument(value.document)
	);
}

function isThumbnail(value: unknown): value is ProjectThumbnail {
	return (
		isFields(value) &&
		typeof value.url === "string" &&
		value.url.startsWith("data:image/") &&
		typeof value.updatedAt === "number"
	);
}

function isDocument(value: unknown): boolean {
	if (!isFields(value)) return false;
	const { layers, groups } = value;
	return (
		Array.isArray(layers) &&
		isPositive(value.width) &&
		isPositive(value.height) &&
		isColorOrNull(value.background) &&
		layers.every(isLayer) &&
		Array.isArray(groups) &&
		groups.every((group) => isLayerGroup(group, layers))
	);
}

function isLayerGroup(value: unknown, layers: unknown[]): boolean {
	return (
		isFields(value) &&
		typeof value.id === "string" &&
		typeof value.name === "string" &&
		Array.isArray(value.layerIds) &&
		value.layerIds.length > 0 &&
		value.layerIds.every(
			(id) =>
				typeof id === "string" &&
				layers.some((layer) => isFields(layer) && layer.id === id),
		)
	);
}
