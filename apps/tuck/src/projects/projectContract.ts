import type { EditorDocument, Size } from "@/editor/core";
import {
	imageFiles,
	isImageFile,
	parseSavedProject,
	type SavedProject,
} from "./projectFile";

/**
 * What another tab did. "saving" comes before it saves a project whose picture
 * that makes outdated, "saved" after any change to a project's file, its removal
 * included, and "missed" when this tab may not have heard of some.
 */
export type ChangeElsewhere =
	| { type: "saving" | "saved"; id: string }
	| { type: "missed" };

// Storage port implemented by `projectStorage.ts` (native) and `projectStorage.web.ts`.
// Image previews travel with their image on copy, remove, and delete.
export type ProjectStorage = {
	claimProject(id: string): Promise<boolean>;
	releaseProject(id: string): Promise<void>;
	storeImage(id: string, file: string, uri: string): Promise<string>;
	storePreview(id: string, file: string, uri: string): Promise<string>;
	copyImage(fromId: string, file: string, toId: string): Promise<void>;
	readImageBytes(id: string, file: string): Promise<Uint8Array>;
	writeImageBytes(id: string, file: string, bytes: Uint8Array): Promise<void>;
	imageUrl(id: string, file: string): Promise<string>;
	previewUrl(id: string, file: string): Promise<string | null>;
	releaseImage(url: string): void;
	listImages(id: string): Promise<string[]>;
	removeImage(id: string, file: string): Promise<void>;
	readProjectFile(id: string): Promise<string | null>;
	writeProjectFile(id: string, json: string, summary: string): Promise<void>;
	// Null when there's none, or it's older than the project file.
	readSummary(id: string): Promise<string | null>;
	// Reads the project file and keeps what `summarize` makes of it. Null when
	// there's no file. Failing to keep the summary isn't an error.
	remakeSummary(
		id: string,
		summarize: (json: string) => string | null,
	): Promise<{ summary: string | null } | null>;
	removeProject(id: string): Promise<void>;
	removeInactiveProject(
		id: string,
		shouldRemove: (json: string | null) => boolean,
	): Promise<void>;
	listProjectIds(): Promise<string[]>;
	announceSaving(id: string): void;
	subscribeElsewhere(listener: (change: ChangeElsewhere) => void): () => void;
};

export type MakePreview = (
	url: string,
	size: Size,
	opaque: boolean,
) => Promise<string | null>;

export type RenderThumbnail = (document: EditorDocument) => Promise<string>;

export type OpenProjectsCoordination = {
	isOpen(id: string): boolean;
	waitForClosing(): Promise<unknown>;
	afterClosing<T>(work: () => Promise<T>): Promise<T>;
};

export const MISSING_IMAGE_MESSAGE = "One of this project's photos is missing.";
export const NEWER_VERSION_MESSAGE =
	"It may have been saved by a newer version of the app.";
export const PROJECT_GONE_MESSAGE = "This project no longer exists.";

const PROJECT_OPEN_ELSEWHERE = "open-elsewhere";
const OPEN_ELSEWHERE_MESSAGE =
	"This project is open in another tab. Close it there, then try again.";

export class ProjectOpenElsewhereError extends Error {
	readonly code = PROJECT_OPEN_ELSEWHERE;
	constructor() {
		super(OPEN_ELSEWHERE_MESSAGE);
		this.name = "ProjectOpenElsewhereError";
	}
}

export function isProjectOpenElsewhere(error: unknown): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		"code" in error &&
		error.code === PROJECT_OPEN_ELSEWHERE
	);
}

export function createProjectId() {
	return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function parseOpenableProject(json: string): SavedProject | null {
	const saved = parseSavedProject(json);
	if (!saved || ![...imageFiles(saved.document)].every(isImageFile)) {
		return null;
	}
	return saved;
}

export async function imageUrls(
	storage: ProjectStorage,
	id: string,
	files: Set<string>,
): Promise<Map<string, string>> {
	const urls = new Map<string, string>();
	try {
		for (const file of files) {
			urls.set(file, await storage.imageUrl(id, file));
		}
		return urls;
	} catch (error) {
		for (const url of urls.values()) storage.releaseImage(url);
		throw error;
	}
}
