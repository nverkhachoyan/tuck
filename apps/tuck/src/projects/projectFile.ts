import {
	type EditorDocument,
	isDocumentBackground,
	isFields,
	isLayer,
	isPositive,
	isThumbnailSafe,
	layerFiles,
	MIN_STORED_SIZE,
	THUMBNAIL_DRAWING_VERSION,
	withImageFiles,
} from "@/editor/core";

// Bump, and extend `upgradeProject`, only when older builds would lose data, as v5's mask
// files and v6's fills they'd remove as unused. They already list unknown layers and files as unavailable.
export const PROJECT_VERSION = 6;

// Bump when `summarize` changes, or when a build saves something older ones list
// as unavailable without bumping PROJECT_VERSION: they'd trust its summary.
// The drawing version remakes summaries whose thumbnail may no longer be safe.
const SUMMARY_VERSION = `${PROJECT_VERSION}.7.${THUMBNAIL_DRAWING_VERSION}`;

// Older drawing code showed what was cropped off a photo through a loupe.
const LOUPE_DRAWING_VERSION = 2;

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
	template?: boolean;
};

// Saves carry the previous thumbnail over, so updatedAt can lag the document.
export type ProjectThumbnail = {
	url: string;
	updatedAt: number;
	drawingVersion?: number;
};

export type ProjectKind = "Photo" | "Canvas";

// Kept beside a project's file, so listing it doesn't read everything drawn in it.
type SavedSummary = Omit<SavedProject, "version" | "document"> & {
	version: string;
	width: number;
	height: number;
	kind: ProjectKind;
	layerCount: number;
};

export type ProjectSummary =
	| {
			id: string;
			status: "ready";
			createdAt: number;
			updatedAt: number;
			// The canvas's size in pixels.
			width: number;
			height: number;
			kind: ProjectKind;
			layerCount: number;
			label: string;
			thumbnail: string | null;
			thumbnailOutdated: boolean;
			template?: boolean;
	  }
	| { id: string; status: "unavailable" };

type Pictured = Pick<SavedProject, "document" | "updatedAt" | "thumbnail">;

/**
 * Whether the project's thumbnail shows it as it is now. An older one may show
 * what has since been cropped, deleted or covered, so it's never shown.
 */
export function isThumbnailCurrent({
	document: { layers },
	updatedAt,
	thumbnail,
}: Pictured): boolean {
	if (thumbnail?.updatedAt !== updatedAt) return false;
	const has = (type: string) => layers.some((layer) => layer.type === type);
	const { drawingVersion = 0 } = thumbnail;
	if (drawingVersion < LOUPE_DRAWING_VERSION && has("loupe")) return false;
	return isThumbnailSafe(layers, drawingVersion);
}

export function summarize({
	document,
	...saved
}: Omit<SavedProject, "version">): string {
	const { createdAt, updatedAt, thumbnail } = saved;
	const summary: SavedSummary = {
		version: SUMMARY_VERSION,
		createdAt,
		updatedAt,
		width: document.width,
		height: document.height,
		kind: projectKind(document),
		layerCount: document.layers.length,
		name: saved.name ?? projectText(document) ?? undefined,
		// Home shows what's listed here, so a picture it mustn't show is left out.
		thumbnail: isThumbnailCurrent({ document, updatedAt, thumbnail })
			? thumbnail
			: undefined,
		...(saved.template === true && { template: true }),
	};
	return JSON.stringify(summary);
}

/** The list entry a summary from `summarize` gives, or null if it can't be trusted. */
export function listedProject(
	id: string,
	summary: string,
): ProjectSummary | null {
	const saved = parseJson(summary);
	if (!isSavedSummary(saved)) return null;
	const {
		createdAt,
		updatedAt,
		width,
		height,
		kind,
		layerCount,
		name,
		thumbnail,
		template,
	} = saved;
	return {
		id,
		status: "ready",
		createdAt,
		updatedAt,
		width,
		height,
		kind,
		layerCount,
		label: name ?? datedLabel(kind, createdAt),
		thumbnail: thumbnail?.url ?? null,
		thumbnailOutdated: thumbnail?.updatedAt !== updatedAt,
		...(template === true && { template: true }),
	};
}

/** Puts the project last edited first. */
export function sortByLastEdit(projects: ProjectSummary[]): ProjectSummary[] {
	return projects.sort(
		(a, b) =>
			(b.status === "ready" ? b.updatedAt : 0) -
			(a.status === "ready" ? a.updatedAt : 0),
	);
}

/** The list with `id` as it's now `listed`, or without it when that's null. */
export function relistProject(
	projects: readonly ProjectSummary[],
	id: string,
	listed: ProjectSummary | null,
): ProjectSummary[] {
	const others = projects.filter((project) => project.id !== id);
	return listed ? sortByLastEdit([...others, listed]) : others;
}

export function mapImageUris(
	document: EditorDocument,
	map: (uri: string) => string,
): EditorDocument {
	return {
		...document,
		layers: document.layers.map((layer) => {
			if (layer.type === "image") {
				return withImageFiles(layer, map);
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
		// Drop invalid thumbnail, name, or template rather than failing the whole project.
		const { thumbnail, name, template, ...project } = value;
		const named = typeof name === "string" ? projectName(name) : null;
		return {
			...project,
			...(isThumbnail(thumbnail) && { thumbnail }),
			...(named !== null && { name: named }),
			...(template === true && { template: true }),
		};
	} catch {
		return null;
	}
}

export const NAME_MAX_LENGTH = 60;
export const TEXT_TITLE_MAX_LENGTH = 40;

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
	return (
		name ||
		(projectText(document) ?? datedLabel(projectKind(document), createdAt))
	);
}

function truncateTextTitle(text: string): string {
	if (text.length <= TEXT_TITLE_MAX_LENGTH) return text;
	let end = TEXT_TITLE_MAX_LENGTH;
	// Avoid splitting a UTF-16 surrogate pair at the boundary.
	const lastCode = text.charCodeAt(end - 1);
	if (lastCode >= 0xd800 && lastCode <= 0xdbff) end -= 1;
	const head = text.slice(0, end);
	// Keep whole words when a space sits in the latter half of the budget.
	if (text[end] !== " ") {
		const lastSpace = head.lastIndexOf(" ");
		if (lastSpace >= Math.floor(TEXT_TITLE_MAX_LENGTH / 2)) {
			return head.slice(0, lastSpace).trimEnd();
		}
	}
	return head.trimEnd();
}

function projectText(document: EditorDocument): string | null {
	for (let i = document.layers.length - 1; i >= 0; i--) {
		const layer = document.layers[i];
		const text =
			layer.type === "text" ? layer.text.replace(/\s+/g, " ").trim() : "";
		if (!layer.hidden && text) return truncateTextTitle(text);
	}
	return null;
}

function projectKind(document: EditorDocument): SavedSummary["kind"] {
	const bottom = document.layers[0];
	return bottom?.type === "image" && bottom.sticker !== true
		? "Photo"
		: "Canvas";
}

// Absolute, so a label that uses it doesn't repeat home's "Today, 3:08 PM"
// or go stale. The device's locale fills in the words and the order.
const CREATED_AT: Intl.DateTimeFormatOptions = {
	month: "short",
	day: "numeric",
	hour: "numeric",
	minute: "2-digit",
};

/** When a project was made, as in "Oct 24, 3:15 PM". */
export function formatCreatedAt(time: number): string {
	return new Date(time).toLocaleString(undefined, CREATED_AT);
}

// Worked out for each list, since the device's locale and time zone can change.
function datedLabel(kind: SavedSummary["kind"], createdAt: number): string {
	return `${kind} · ${formatCreatedAt(createdAt)}`;
}

function upgradeProject(value: unknown): unknown {
	const upgraded = upgradeFromVersion1(value);
	const opaque = upgradeImageLayers(
		isFields(upgraded) && upgraded.version === 2
			? { ...upgraded, version: 3 }
			: upgraded,
	);
	const grouped =
		isFields(opaque) && opaque.version === 3 && isFields(opaque.document)
			? { ...opaque, version: 4, document: { ...opaque.document, groups: [] } }
			: opaque;
	return markFindGroups(
		isFields(grouped) && (grouped.version === 4 || grouped.version === 5)
			? { ...grouped, version: 6 }
			: grouped,
	);
}

const FIND_GROUP_NAMES: readonly unknown[] = [
	"Find results",
	"Face results",
	"Text results",
];

// Older builds saved Find's groups without `from`.
function markFindGroups(value: unknown): unknown {
	if (!isFields(value) || !isFields(value.document)) return value;
	const { layers, groups } = value.document;
	if (!Array.isArray(layers) || !Array.isArray(groups)) return value;
	const boxes = new Set(
		layers
			.filter(
				(layer) =>
					isFields(layer) &&
					layer.type === "redaction" &&
					layer.shape === "box",
			)
			.map((layer) => layer.id),
	);
	return {
		...value,
		document: {
			...value.document,
			groups: groups.map((group: unknown) =>
				isFields(group) &&
				group.from === undefined &&
				FIND_GROUP_NAMES.includes(group.name) &&
				Array.isArray(group.layerIds) &&
				group.layerIds.every((id) => boxes.has(id))
					? { ...group, from: "find" }
					: group,
			),
		},
	};
}

function upgradeImageLayers(value: unknown): unknown {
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
				isFields(layer) && layer.type === "image"
					? {
							...layer,
							// Pre-transparency image layers were always JPEG.
							...(!("opaque" in layer) && { opaque: true }),
							// Some builds rounded a thin border to 0 on Replace photo.
							...(layer.borderWidth === 0 && {
								borderWidth: MIN_STORED_SIZE,
							}),
						}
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

function parseJson(json: string): unknown {
	try {
		return JSON.parse(json);
	} catch {
		return null;
	}
}

function isSavedSummary(value: unknown): value is SavedSummary {
	return (
		isFields(value) &&
		value.version === SUMMARY_VERSION &&
		typeof value.createdAt === "number" &&
		typeof value.updatedAt === "number" &&
		isPositive(value.width) &&
		isPositive(value.height) &&
		(value.kind === "Photo" || value.kind === "Canvas") &&
		typeof value.layerCount === "number" &&
		Number.isInteger(value.layerCount) &&
		value.layerCount >= 0 &&
		(value.name === undefined || typeof value.name === "string") &&
		(value.template === undefined || typeof value.template === "boolean") &&
		(value.thumbnail === undefined || isThumbnail(value.thumbnail))
	);
}

function isThumbnail(value: unknown): value is ProjectThumbnail {
	return (
		isFields(value) &&
		typeof value.url === "string" &&
		value.url.startsWith("data:image/") &&
		typeof value.updatedAt === "number" &&
		(value.drawingVersion === undefined ||
			typeof value.drawingVersion === "number")
	);
}

function isDocument(value: unknown): boolean {
	if (!isFields(value)) return false;
	const { layers, groups } = value;
	return (
		Array.isArray(layers) &&
		isPositive(value.width) &&
		isPositive(value.height) &&
		isDocumentBackground(value.background) &&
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
