// Storage and the editor's open document are passed in so Node's test runner
// can load this. `appSession.ts` creates the app's instance.
import {
	createBlankDocument,
	createDocumentFromImage,
	type DocumentBackground,
	type EditorDocument,
	maxNewImageShortSide,
	type PickedImageRef,
} from "@/editor/core";
import type { createOpenProjects } from "../projects/openProjects";
import { NEWER_VERSION_MESSAGE } from "../projects/projectContract";
import { projectLabel } from "../projects/projectFile";
import type { createProjectLibrary } from "../projects/projectLibrary";
import { UNSAVED_PROJECT } from "../projects/projectRoute";
import type { StarterTemplate } from "../projects/starterTemplates";

export const UNSAVED_REOPEN_MESSAGE =
	"This photo couldn't be saved, so it can't be reopened.";

export type SessionEditor = {
	getOpenDocument(): { document: EditorDocument | null; key: string | null };
	openDocument(document: EditorDocument, key: string | null): void;
	gesturesLanded(): Promise<void>;
	finishOpenTools(): void;
	closeDocument(): void;
	addImageLayers(images: readonly PickedImageRef[]): void;
};

export type SessionPhoto = {
	uri: string;
	width: number;
	height: number;
	opaque: boolean;
	preview?: string;
};

export type SessionCanvas = {
	width: number;
	height: number;
	background: DocumentBackground;
};

type SessionProjects = Pick<
	ReturnType<typeof createOpenProjects>,
	| "createProject"
	| "createBlankProject"
	| "createProjectFromDocument"
	| "openProject"
	| "closeProject"
	| "addImage"
	| "saveProject"
	| "openProjectName"
	| "openProjectCreatedAt"
	| "renameOpenProject"
	| "exportOpenProjectArchive"
> &
	Pick<
		ReturnType<typeof createProjectLibrary>,
		"copyOpenProject" | "updateThumbnail"
	>;

export type ProjectSessionEnv = {
	projects: SessionProjects;
	editor: SessionEditor;
	renderThumbnail?: (
		document: EditorDocument,
		previewUri: (uri: string) => string | null,
	) => Promise<string>;
	getPreviewUri?: (projectId: string, uri: string) => string | null;
	deleteTemporaryFile?: (uri: string) => void;
};

export function createProjectSession({
	projects,
	editor,
	renderThumbnail,
	getPreviewUri,
	deleteTemporaryFile,
}: ProjectSessionEnv) {
	function thumbnailFor(projectId: string) {
		if (!renderThumbnail) return undefined;
		return (document: EditorDocument) =>
			renderThumbnail(
				document,
				(uri) => getPreviewUri?.(projectId, uri) ?? null,
			);
	}

	function hasOpenSession(): boolean {
		return editor.getOpenDocument().document !== null;
	}

	function hasSavedSession(): boolean {
		const { document, key } = editor.getOpenDocument();
		return document !== null && key !== null;
	}

	// Null while an unclosed session is in the editor. Without storage, the photo
	// can still be edited, just not kept.
	async function startFromPhoto(
		photo: SessionPhoto,
	): Promise<{ id: string | null; document: EditorDocument } | null> {
		if (editor.getOpenDocument().document) return null;
		const opened = await projects
			.createProject(photo)
			.catch((error: unknown) => {
				console.warn("Couldn't save the photo as a project", error);
				const { uri, width, height, opaque, preview } = photo;
				if (preview) deleteTemporaryFile?.(preview);
				return {
					id: null,
					document: createDocumentFromImage(uri, width, height, opaque),
				};
			});
		editor.openDocument(opened.document, opened.id);
		return opened;
	}

	// The first photo that can be read starts the project; the rest are added
	// above it as one undo step. `onSkip` hears of each one left out. Throws only
	// if none could start it.
	async function startFromPhotos(
		uris: readonly string[],
		importPhoto: (
			uri: string,
			options?: { maxShortSide: number },
		) => Promise<SessionPhoto>,
		onSkip: (error: unknown) => void,
	): Promise<{ id: string | null; document: EditorDocument } | null> {
		if (editor.getOpenDocument().document) return null;
		const rest = [...uris];
		let first: SessionPhoto | null = null;
		for (let uri = rest.shift(); uri !== undefined; uri = rest.shift()) {
			try {
				first = await importPhoto(uri);
				break;
			} catch (error) {
				if (rest.length === 0) throw error;
				onSkip(error);
			}
		}
		if (!first) return null;
		const opened = await startFromPhoto(first);
		if (!opened) return null;
		const maxShortSide = maxNewImageShortSide(opened.document);
		const added: PickedImageRef[] = [];
		for (const uri of rest) {
			try {
				const photo = await importPhoto(uri, { maxShortSide });
				const { width, height, opaque, preview } = photo;
				try {
					const stored = await addImage(opened.id, photo.uri, opaque, preview);
					added.push({ uri: stored, width, height, opaque });
				} catch (error) {
					deleteTemporaryFile?.(photo.uri);
					if (preview) deleteTemporaryFile?.(preview);
					throw error;
				}
			} catch (error) {
				onSkip(error);
			}
		}
		editor.addImageLayers(added);
		return opened;
	}

	async function startBlank(
		canvas: SessionCanvas,
	): Promise<{ id: string | null; document: EditorDocument } | null> {
		if (editor.getOpenDocument().document) return null;
		const { width, height, background } = canvas;
		const opened = await projects
			.createBlankProject(canvas)
			.catch((error: unknown) => {
				console.warn("Couldn't save the canvas as a project", error);
				return {
					id: null,
					document: createBlankDocument(width, height, background),
				};
			});
		editor.openDocument(opened.document, opened.id);
		return opened;
	}

	async function startFromTemplate(
		template: StarterTemplate,
	): Promise<{ id: string | null; document: EditorDocument } | null> {
		if (editor.getOpenDocument().document) return null;
		const document = template.createDocument();
		const opened = await projects
			.createProjectFromDocument(document, template.name)
			.catch((error: unknown) => {
				console.warn("Couldn't save the template as a project", error);
				return { id: null, document };
			});
		editor.openDocument(opened.document, opened.id);
		return opened;
	}

	async function save(): Promise<void> {
		const { document, key: projectId } = editor.getOpenDocument();
		if (document && projectId !== null) {
			await projects.saveProject(projectId, document);
		}
	}

	// A failed save throws before the editor is cleared, so the session stays open
	// for a retry.
	async function end(): Promise<void> {
		const { document: open, key } = editor.getOpenDocument();
		if (!open) return;
		await editor.gesturesLanded();
		// Another call may have ended it meanwhile.
		if (editor.getOpenDocument().key !== key) return;
		editor.finishOpenTools();
		const { document, key: projectId } = editor.getOpenDocument();
		if (!document) return;
		if (projectId !== null) {
			await projects.closeProject(projectId, document, thumbnailFor(projectId));
		}
		if (editor.getOpenDocument().document === document) {
			editor.closeDocument();
		}
	}

	// Serializes opens so back-to-back project switches never race over
	// `claimProject` or the single editor store.
	let opening: Promise<unknown> = Promise.resolve();

	// Null when it's no longer wanted, or another session opened, by the time it's read.
	function open(
		routeId: string,
		stillWanted?: () => boolean,
	): Promise<{ id: string; document: EditorDocument } | null> {
		const next = opening.then(() => openNow(routeId, stillWanted));
		opening = next.catch(() => {});
		return next;
	}

	async function openNow(
		routeId: string,
		stillWanted?: () => boolean,
	): Promise<{ id: string; document: EditorDocument } | null> {
		if (stillWanted && !stillWanted()) return null;
		if (routeId === UNSAVED_PROJECT) {
			throw new Error(UNSAVED_REOPEN_MESSAGE);
		}
		await end();
		if (stillWanted && !stillWanted()) return null;
		const opened = await projects.openProject(routeId);
		if (!opened) {
			throw new Error(NEWER_VERSION_MESSAGE);
		}
		if ((stillWanted && !stillWanted()) || editor.getOpenDocument().document) {
			await projects.closeProject(routeId, opened);
			return null;
		}
		editor.openDocument(opened, routeId);
		return { id: routeId, document: opened };
	}

	async function openCopy(
		id: string,
	): Promise<{ id: string; document: EditorDocument } | null> {
		const copyId = await projects.copyOpenProject(id);
		return open(copyId);
	}

	// biome-ignore lint/correctness/noComponentHookFactories: a session action, not a React hook.
	function useProjectAsTemplate(
		id: string,
	): Promise<{ id: string; document: EditorDocument } | null> {
		return openCopy(id);
	}

	function updateThumbnail(id: string): Promise<string | null> {
		const render = thumbnailFor(id);
		if (!render) return Promise.resolve(null);
		return projects.updateThumbnail(id, render);
	}

	async function addImage(
		projectId: string | null,
		uri: string,
		opaque: boolean,
		preview?: string,
	): Promise<string> {
		if (projectId !== null) {
			return projects.addImage(projectId, uri, opaque, preview);
		}
		if (preview) deleteTemporaryFile?.(preview);
		return uri;
	}

	function title(projectId: string | null, document: EditorDocument): string {
		if (projectId === null) return projectLabel(document, Date.now());
		return (
			projects.openProjectName(projectId) ||
			projectLabel(
				document,
				projects.openProjectCreatedAt(projectId) ?? Date.now(),
			)
		);
	}

	function rename(projectId: string, text: string): Promise<void> {
		return projects.renameOpenProject(projectId, text);
	}

	function exportArchive(projectId: string, document: EditorDocument) {
		return projects.exportOpenProjectArchive(projectId, document);
	}

	return {
		hasOpenSession,
		hasSavedSession,
		startFromPhoto,
		startFromPhotos,
		startBlank,
		startFromTemplate,
		open,
		openCopy,
		useProjectAsTemplate,
		save,
		end,
		updateThumbnail,
		addImage,
		title,
		rename,
		exportArchive,
	};
}
