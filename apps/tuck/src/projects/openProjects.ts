import {
	createBlankDocument,
	createDocumentFromImage,
	type DocumentBackground,
	type EditorDocument,
	THUMBNAIL_DRAWING_VERSION,
} from "@/editor/core";
import { createAutosaveQueue } from "./autosaveQueue";
import {
	createProjectId,
	imageUrls,
	type MakePreview,
	type OpenProjectsCoordination,
	PROJECT_GONE_MESSAGE,
	ProjectOpenElsewhereError,
	type ProjectStorage,
	parseOpenableProject,
	type RenderThumbnail,
} from "./projectContract";
import {
	imageFiles,
	isThumbnailCurrent,
	mapImageUris,
	newImageFile,
	PHOTO_FILE,
	PROJECT_VERSION,
	type ProjectThumbnail,
	projectLabel,
	projectName,
	type SavedProject,
	summarize,
} from "./projectFile";
import { serializeDocument } from "./serializeDocument";
import { packTuckArchive, tuckArchiveFileName } from "./tuckArchive";

// `document` has filenames for image URIs, and `json` is it as written.
type SavedDocument = { document: EditorDocument; json: string };

type OpenProject = {
	// Image URL -> stored filename. Kept until close so undo can restore deleted layers.
	images: Map<string, string>;
	previews: Map<string, string>;
	createdAt: number;
	reopened: boolean;
	// The document it was created or opened with.
	start: SavedDocument;
	// What was last written, so unchanged saves don't rewrite or bump list order.
	saved: SavedDocument | null;
	updatedAt: number;
	thumbnail: ProjectThumbnail | null;
	name: string | null;
	template: boolean;
	// Serializes autosaves and closing writes in document order.
	writing: Promise<void>;
};

// Only an empty canvas nothing was done with is dropped. A layer also covers
// every new photo.
function isWorthKeeping(
	{ reopened, name, start }: OpenProject,
	{ document, json }: SavedDocument,
): boolean {
	return (
		reopened ||
		name !== null ||
		document.layers.length > 0 ||
		json !== start.json
	);
}

function asWritten(document: EditorDocument): SavedDocument {
	return { document, json: serializeDocument(document) };
}

// The open document with each image's URL swapped for its stored filename.
function withStoredFiles(
	id: string,
	images: Map<string, string>,
	document: EditorDocument,
): SavedDocument {
	return asWritten(
		mapImageUris(document, (uri) => {
			const file = images.get(uri);
			if (file === undefined) {
				throw new Error(`${uri} isn't part of project ${id}`);
			}
			return file;
		}),
	);
}

// Splices the document's JSON in, so autosave doesn't stringify it twice.
function serializeOpenProject(
	{ createdAt, name, template }: OpenProject,
	{ json }: SavedDocument,
	updatedAt: number,
	thumbnail: ProjectThumbnail | null,
): string {
	const head = JSON.stringify({
		version: PROJECT_VERSION,
		createdAt,
		updatedAt,
	});
	const tail = JSON.stringify({
		...(thumbnail !== null && { thumbnail }),
		...(name !== null && { name }),
		...(template && { template: true }),
	});
	return `${head.slice(0, -1)},"document":${json}${tail.length > 2 ? `,${tail.slice(1)}` : "}"}`;
}

export function createOpenProjects(
	storage: ProjectStorage,
	makePreview?: MakePreview,
) {
	const openProjects = new Map<string, OpenProject>();
	const withheldListeners = new Set<(id: string) => void>();

	// Home stays mounted under the editor, still holding what it last listed.
	function subscribeThumbnailWithheld(listener: (id: string) => void) {
		withheldListeners.add(listener);
		return () => {
			withheldListeners.delete(listener);
		};
	}

	// Serializes closes so an immediate reopen reads the just-saved state.
	let closing: Promise<unknown> = Promise.resolve();

	function afterClosing<T>(work: () => Promise<T>): Promise<T> {
		const done = closing.then(work);
		closing = done.catch(() => {});
		return done;
	}

	// Keeps the write chain alive after a failed write while rejecting the caller.
	function queueWrite(project: OpenProject, work: () => Promise<void>) {
		const written = project.writing.then(work);
		project.writing = written.catch(() => {});
		return written;
	}

	async function writeProject(
		id: string,
		project: OpenProject,
		saved: SavedDocument,
		updatedAt: number,
		thumbnail: ProjectThumbnail | null,
	): Promise<void> {
		const written = {
			createdAt: project.createdAt,
			updatedAt,
			document: saved.document,
			thumbnail: thumbnail ?? undefined,
			name: project.name ?? undefined,
			...(project.template && { template: true }),
		};
		const withheld = thumbnail !== null && !isThumbnailCurrent(written);
		// Before the write, so another tab's Home hides the old picture as it's saved.
		if (withheld) storage.announceSaving(id);
		await storage.writeProjectFile(
			id,
			serializeOpenProject(project, saved, updatedAt, thumbnail),
			summarize(written),
		);
		if (withheld) {
			for (const listener of withheldListeners) listener(id);
		}
	}

	const autosave = createAutosaveQueue({
		save: saveProject,
		isOpen: (id) => openProjects.has(id),
	});

	function openProjectName(id: string): string | null {
		return openProjects.get(id)?.name ?? null;
	}

	function previewUri(id: string, url: string): string | null {
		return openProjects.get(id)?.previews.get(url) ?? null;
	}

	async function storePreview(
		id: string,
		file: string,
		preview: string,
	): Promise<string | null> {
		try {
			return await storage.storePreview(id, file, preview);
		} catch (error) {
			console.warn("Couldn't keep the photo's preview", error);
			return null;
		}
	}

	async function openPreviews(
		id: string,
		document: EditorDocument,
		images: Map<string, string>,
		previews: Map<string, string>,
	) {
		for (const layer of document.layers) {
			if (layer.type !== "image" || previews.has(layer.uri)) continue;
			const file = images.get(layer.uri);
			if (file === undefined) continue;
			try {
				let preview = await storage.previewUrl(id, file);
				if (preview === null && makePreview) {
					const made = await makePreview(layer.uri, layer, layer.opaque);
					if (made !== null) {
						preview = await storage.storePreview(id, file, made);
					}
				}
				if (preview !== null) previews.set(layer.uri, preview);
			} catch (error) {
				console.warn("Couldn't prepare the photo's preview", error);
			}
		}
	}

	function openProjectCreatedAt(id: string): number | null {
		return openProjects.get(id)?.createdAt ?? null;
	}

	function savedDocument(id: string, document: EditorDocument) {
		const project = openProjects.get(id);
		return project ? withStoredFiles(id, project.images, document) : null;
	}

	function hasUnsavedChanges(id: string, document: EditorDocument) {
		const project = openProjects.get(id);
		const saved = savedDocument(id, document);
		if (!project || !saved) return false;
		return (
			(project.saved !== null || isWorthKeeping(project, saved)) &&
			saved.json !== project.saved?.json
		);
	}

	function createProject(photo: {
		uri: string;
		width: number;
		height: number;
		opaque: boolean;
		preview?: string;
	}): Promise<{ id: string; document: EditorDocument }> {
		const { uri, width, height, opaque, preview } = photo;
		return startProject(async (id) => {
			// `PHOTO_FILE` is a JPEG, so a PNG gets a name of its own.
			const file = opaque ? PHOTO_FILE : newImageFile(opaque);
			const url = await storage.storeImage(id, file, uri);
			const previewUrl = preview ? await storePreview(id, file, preview) : null;
			return {
				images: new Map([[url, file]]),
				previews: new Map(previewUrl === null ? [] : [[url, previewUrl]]),
				document: createDocumentFromImage(url, width, height, opaque),
			};
		});
	}

	function createBlankProject(canvas: {
		width: number;
		height: number;
		background: DocumentBackground;
	}): Promise<{ id: string; document: EditorDocument }> {
		const { width, height, background } = canvas;
		return startProject(async () => ({
			images: new Map(),
			previews: new Map(),
			document: createBlankDocument(width, height, background),
		}));
	}

	function createProjectFromDocument(
		document: EditorDocument,
		name?: string,
	): Promise<{ id: string; document: EditorDocument }> {
		return startProject(async () => ({
			images: new Map(),
			previews: new Map(),
			document,
			name: name ? projectName(name) : null,
			template: false,
		}));
	}

	async function startProject(
		start: (id: string) => Promise<{
			images: Map<string, string>;
			previews: Map<string, string>;
			document: EditorDocument;
			name?: string | null;
			template?: boolean;
		}>,
	): Promise<{ id: string; document: EditorDocument }> {
		await closing;
		const id = createProjectId();
		if (!(await storage.claimProject(id)))
			throw new Error("Project is already open");
		try {
			const {
				images,
				previews,
				document,
				name = null,
				template = false,
			} = await start(id);
			const createdAt = Date.now();
			openProjects.set(id, {
				images,
				previews,
				createdAt,
				reopened: false,
				start: withStoredFiles(id, images, document),
				saved: null,
				updatedAt: createdAt,
				thumbnail: null,
				name,
				template,
				writing: Promise.resolve(),
			});
			autosave.clearAutosaveError();
			return { id, document };
		} catch (error) {
			await storage.removeProject(id).catch(() => {});
			await storage.releaseProject(id);
			throw error;
		}
	}

	async function openProject(id: string): Promise<EditorDocument | null> {
		await closing;
		if (!(await storage.claimProject(id))) {
			throw new ProjectOpenElsewhereError();
		}
		let opened = false;
		try {
			const json = await storage.readProjectFile(id);
			if (json === null) throw new Error(PROJECT_GONE_MESSAGE);
			const saved = parseOpenableProject(json);
			if (!saved) return null;
			const urls = await imageUrls(storage, id, imageFiles(saved.document));
			const document = mapImageUris(
				saved.document,
				(file) => urls.get(file) ?? file,
			);
			const images = new Map([...urls].map(([file, url]) => [url, file]));
			const previews = new Map<string, string>();
			await openPreviews(id, document, images, previews);
			const start = asWritten(saved.document);
			const project: OpenProject = {
				images,
				previews,
				createdAt: saved.createdAt,
				reopened: true,
				start,
				saved: start,
				updatedAt: saved.updatedAt,
				thumbnail: saved.thumbnail ?? null,
				name: saved.name ?? null,
				template: saved.template === true,
				writing: Promise.resolve(),
			};
			openProjects.set(id, project);
			autosave.clearAutosaveError();
			opened = true;
			return document;
		} finally {
			if (!opened) await storage.releaseProject(id);
		}
	}

	async function exportOpenProjectArchive(
		id: string,
		document: EditorDocument,
	): Promise<{ fileName: string; bytes: Uint8Array }> {
		const project = openProjects.get(id);
		if (!project) throw new Error("This project isn't open.");
		await project.writing;
		const named = savedDocument(id, document)?.document;
		if (!named) throw new Error("This project isn't open.");
		const files = new Map<string, Uint8Array>();
		for (const file of imageFiles(named)) {
			files.set(file, await storage.readImageBytes(id, file));
		}
		const now = Date.now();
		const saved: SavedProject = {
			version: PROJECT_VERSION,
			createdAt: project.createdAt,
			updatedAt: now,
			document: named,
			...(project.name !== null && { name: project.name }),
			...(project.template && { template: true }),
		};
		const label = project.name ?? projectLabel(named, project.createdAt);
		return {
			fileName: tuckArchiveFileName(label),
			bytes: packTuckArchive(saved, files),
		};
	}

	async function saveProject(
		id: string,
		document: EditorDocument,
	): Promise<void> {
		const project = openProjects.get(id);
		if (!project) return;
		const saved = savedDocument(id, document);
		if (!saved) return;
		return queueWrite(project, async () => {
			if (saved.json === project.saved?.json) return;
			if (project.saved === null && !isWorthKeeping(project, saved)) return;
			const now = Date.now();
			// Never match the previous thumbnail's stamp (e.g. same-ms save or clock jump),
			// or Home would treat an outdated thumbnail as current after a redaction.
			const updatedAt = now === project.thumbnail?.updatedAt ? now + 1 : now;
			await writeProject(id, project, saved, updatedAt, project.thumbnail);
			project.saved = saved;
			project.updatedAt = updatedAt;
		});
	}

	/**
	 * Names the open project from `text` (a blank one goes back to its
	 * date) and writes it, so a name alone keeps a new project. Keeps
	 * `updatedAt`, so the list's order holds.
	 */
	function renameOpenProject(id: string, text: string): Promise<void> {
		const project = openProjects.get(id);
		if (!project) return Promise.reject(new Error("This project isn't open."));
		project.name = projectName(text);
		return queueWrite(project, async () => {
			const { updatedAt, thumbnail } = project;
			const saved = project.saved ?? project.start;
			if (project.saved === null && !isWorthKeeping(project, saved)) return;
			await writeProject(id, project, saved, updatedAt, thumbnail);
			project.saved = saved;
		});
	}

	async function refreshThumbnail(
		id: string,
		document: EditorDocument,
		render: RenderThumbnail,
	) {
		const project = openProjects.get(id);
		if (!project || project.saved === null) return;
		const { updatedAt } = project;
		const current = isThumbnailCurrent({
			document: project.saved.document,
			updatedAt,
			thumbnail: project.thumbnail ?? undefined,
		});
		if (current) return;
		try {
			const thumbnail = {
				url: await render(document),
				updatedAt,
				drawingVersion: THUMBNAIL_DRAWING_VERSION,
			};
			await queueWrite(project, async () => {
				const { saved } = project;
				if (saved === null || project.updatedAt !== updatedAt) return;
				await writeProject(id, project, saved, updatedAt, thumbnail);
				project.thumbnail = thumbnail;
			});
		} catch (error) {
			console.warn("Couldn't update the project's thumbnail", error);
		}
	}

	async function addImage(
		id: string,
		uri: string,
		opaque: boolean,
		preview?: string,
	): Promise<string> {
		const project = openProjects.get(id);
		if (!project) throw new Error("This project isn't open.");
		const file = newImageFile(opaque);
		const url = await storage.storeImage(id, file, uri);
		const previewUrl = preview ? await storePreview(id, file, preview) : null;
		// Closed while storing: release the URLs; the orphan file is pruned on next close.
		if (openProjects.get(id) !== project) {
			storage.releaseImage(url);
			if (previewUrl !== null) storage.releaseImage(previewUrl);
			throw new Error("This project was closed.");
		}
		project.images.set(url, file);
		if (previewUrl !== null) project.previews.set(url, previewUrl);
		return url;
	}

	async function removeUnusedImages(id: string, document: EditorDocument) {
		try {
			const saved = savedDocument(id, document);
			if (!saved) return;
			const used = imageFiles(saved.document);
			for (const file of await storage.listImages(id)) {
				if (!used.has(file)) await storage.removeImage(id, file);
			}
		} catch (error) {
			console.warn("Couldn't remove unused images", error);
		}
	}

	function closeProject(
		id: string,
		document: EditorDocument,
		renderThumbnail?: RenderThumbnail,
	): Promise<void> {
		autosave.cancelPending(id);
		return afterClosing(async () => {
			const project = openProjects.get(id);
			if (!project) return;
			await project.writing;
			const saved = savedDocument(id, document);
			if (saved && isWorthKeeping(project, saved)) {
				await saveProject(id, document);
				if (renderThumbnail) {
					await refreshThumbnail(id, document, renderThumbnail);
				}
				await removeUnusedImages(id, document);
			} else {
				await storage.removeProject(id);
			}
			// A failed close leaves the document and images available for a retry.
			openProjects.delete(id);
			autosave.cancelPending(id);
			autosave.clearAutosaveError();
			for (const url of project.images.keys()) storage.releaseImage(url);
			for (const url of project.previews.values()) storage.releaseImage(url);
			await storage.releaseProject(id);
		});
	}

	const coordination: OpenProjectsCoordination = {
		isOpen: (id) => openProjects.has(id),
		waitForClosing: () => closing,
		afterClosing,
	};

	return {
		coordination,
		subscribeThumbnailWithheld,
		subscribeAutosave: autosave.subscribeAutosave,
		getAutosaveError: autosave.getAutosaveError,
		openProjectName,
		openProjectCreatedAt,
		renameOpenProject,
		previewUri,
		hasUnsavedChanges,
		queueAutosave: autosave.queueAutosave,
		flushAutosave: autosave.flushAutosave,
		createProject,
		createBlankProject,
		createProjectFromDocument,
		openProject,
		addImage,
		saveProject,
		closeProject,
		exportOpenProjectArchive,
	};
}
