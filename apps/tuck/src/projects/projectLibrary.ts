import { type EditorDocument, THUMBNAIL_DRAWING_VERSION } from "@/editor/core";
import {
	createProjectId,
	imageUrls,
	NEWER_VERSION_MESSAGE,
	type OpenProjectsCoordination,
	PROJECT_GONE_MESSAGE,
	ProjectOpenElsewhereError,
	type ProjectStorage,
	parseOpenableProject,
	type RenderThumbnail,
} from "./projectContract";
import {
	copyName,
	imageFiles,
	isThumbnailCurrent,
	listedProject,
	mapImageUris,
	PROJECT_VERSION,
	type ProjectSummary,
	type ProjectThumbnail,
	parseSavedProject,
	projectLabel,
	projectName,
	type SavedProject,
	summarize,
} from "./projectFile";
import {
	packTuckArchive,
	tuckArchiveFileName,
	unpackTuckArchive,
} from "./tuckArchive";

export function createProjectLibrary(
	storage: ProjectStorage,
	open: OpenProjectsCoordination,
) {
	async function withClosedProject<T>(
		id: string,
		work: () => Promise<T>,
	): Promise<T> {
		await open.waitForClosing();
		if (open.isOpen(id) || !(await storage.claimProject(id))) {
			throw new ProjectOpenElsewhereError();
		}
		try {
			return await work();
		} finally {
			await storage.releaseProject(id);
		}
	}

	function writeSaved(id: string, saved: SavedProject): Promise<void> {
		return storage.writeProjectFile(
			id,
			JSON.stringify(saved),
			summarize(saved),
		);
	}

	async function readSaved(id: string): Promise<SavedProject> {
		const json = await storage.readProjectFile(id);
		return savedFromJson(json);
	}

	// Another tab may be replacing the file atomically; retry once if a parse fails.
	async function readSavedUnclaimed(id: string): Promise<SavedProject> {
		const json = await storage.readProjectFile(id);
		try {
			return savedFromJson(json);
		} catch (error) {
			if (json === null || !(error instanceof Error)) throw error;
			if (error.message !== NEWER_VERSION_MESSAGE) throw error;
			return savedFromJson(await storage.readProjectFile(id));
		}
	}

	function savedFromJson(json: string | null): SavedProject {
		if (json === null) throw new Error(PROJECT_GONE_MESSAGE);
		const saved = parseOpenableProject(json);
		if (!saved) throw new Error(NEWER_VERSION_MESSAGE);
		return saved;
	}

	function deleteProject(id: string): Promise<void> {
		return withClosedProject(id, async () => {
			await storage.removeProject(id);
		});
	}

	// Preserves updatedAt so renaming doesn't reorder the list.
	function renameProject(id: string, text: string): Promise<void> {
		return withClosedProject(id, async () => {
			const { name: _, ...saved } = await readSaved(id);
			const name = projectName(text);
			const renamed: SavedProject = name === null ? saved : { ...saved, name };
			await writeSaved(id, renamed);
		});
	}

	// Preserves updatedAt so toggling template never reorders the list.
	function setProjectTemplate(id: string, template: boolean): Promise<void> {
		return withClosedProject(id, async () => {
			const { template: _, ...saved } = await readSaved(id);
			const updated: SavedProject = template
				? { ...saved, template: true }
				: saved;
			await writeSaved(id, updated);
		});
	}

	function duplicateProject(id: string, name: string): Promise<void> {
		return withClosedProject(id, async () => {
			const saved = await readSaved(id);
			await writeCopy(id, saved, name);
		});
	}

	// Reads without claiming so a project open in another tab can still be copied.
	async function copyOpenProject(id: string): Promise<string> {
		const saved = await readSavedUnclaimed(id);
		const listed = await listProjects();
		const labels = listed.flatMap((project) =>
			project.status === "ready" ? [project.label] : [],
		);
		const label = saved.name ?? projectLabel(saved.document, saved.createdAt);
		return writeCopy(id, saved, copyName(label, labels));
	}

	async function writeCopy(
		fromId: string,
		saved: SavedProject,
		name: string,
	): Promise<string> {
		const copyId = createProjectId();
		if (!(await storage.claimProject(copyId))) {
			throw new Error("Couldn't start the copy.");
		}
		try {
			const files = imageFiles(saved.document);
			for (const file of files) {
				await storage.copyImage(fromId, file, copyId);
			}
			const now = Date.now();
			const { thumbnail } = saved;
			const copy: SavedProject = {
				version: PROJECT_VERSION,
				createdAt: now,
				updatedAt: now,
				document: saved.document,
				thumbnail:
					thumbnail && isThumbnailCurrent(saved)
						? { ...thumbnail, updatedAt: now }
						: thumbnail,
				name: projectName(name) ?? undefined,
			};
			await writeSaved(copyId, copy);
			return copyId;
		} catch (error) {
			await storage.removeProject(copyId).catch(() => {});
			throw error;
		} finally {
			await storage.releaseProject(copyId);
		}
	}

	async function exportProjectArchive(
		id: string,
	): Promise<{ fileName: string; bytes: Uint8Array }> {
		const saved = await readSavedUnclaimed(id);
		const files = new Map<string, Uint8Array>();
		for (const file of imageFiles(saved.document)) {
			files.set(file, await storage.readImageBytes(id, file));
		}
		const label = saved.name ?? projectLabel(saved.document, saved.createdAt);
		return {
			fileName: tuckArchiveFileName(label),
			bytes: packTuckArchive(saved, files),
		};
	}

	async function importProjectArchive(bytes: Uint8Array): Promise<string> {
		const { project, files } = unpackTuckArchive(bytes);
		const id = createProjectId();
		if (!(await storage.claimProject(id))) {
			throw new Error("Couldn't start the import.");
		}
		try {
			for (const [file, data] of files) {
				await storage.writeImageBytes(id, file, data);
			}
			const now = Date.now();
			const imported: SavedProject = {
				version: PROJECT_VERSION,
				createdAt: project.createdAt,
				updatedAt: now,
				document: project.document,
				...(project.name !== undefined && { name: project.name }),
				...(project.template === true && { template: true }),
			};
			await writeSaved(id, imported);
			return id;
		} catch (error) {
			await storage.removeProject(id).catch(() => {});
			throw error;
		} finally {
			await storage.releaseProject(id);
		}
	}

	// Cleans up abandoned never-saved projects; keeps unreadable newer-version ones.
	async function listProjects(): Promise<ProjectSummary[]> {
		await open.waitForClosing();
		const ids = await storage.listProjectIds();
		const projects = await Promise.all(
			ids.filter((id) => !open.isOpen(id)).map(listProject),
		);
		return projects
			.filter((project) => project !== null)
			.sort(
				(a, b) =>
					(b.status === "ready" ? b.updatedAt : 0) -
					(a.status === "ready" ? a.updatedAt : 0),
			);
	}

	async function listProject(id: string): Promise<ProjectSummary | null> {
		const summary = await storage.readSummary(id);
		const listed = summary === null ? null : listedProject(id, summary);
		if (listed) return listed;
		const remade = await storage.remakeSummary(id, (json) => {
			const saved = parseOpenableProject(json);
			return saved && summarize(saved);
		});
		if (remade === null) {
			await storage.removeInactiveProject(id, (latest) => latest === null);
			return null;
		}
		const found = remade.summary && listedProject(id, remade.summary);
		return found || { id, status: "unavailable" };
	}

	async function updateThumbnail(
		id: string,
		render: RenderThumbnail,
	): Promise<string | null> {
		try {
			await open.waitForClosing();
			if (open.isOpen(id)) return null;
			const json = await storage.readProjectFile(id);
			const saved = json === null ? null : parseOpenableProject(json);
			if (!saved) return null;
			const { updatedAt } = saved;
			if (isThumbnailCurrent(saved)) return null;
			const url = await renderSaved(id, saved.document, render);
			const written = await writeClosedThumbnail(id, {
				url,
				updatedAt,
				drawingVersion: THUMBNAIL_DRAWING_VERSION,
			});
			return written ? url : null;
		} catch (error) {
			console.warn("Couldn't update the project's thumbnail", error);
			return null;
		}
	}

	async function renderSaved(
		id: string,
		document: EditorDocument,
		render: RenderThumbnail,
	): Promise<string> {
		const urls = await imageUrls(storage, id, imageFiles(document));
		try {
			return await render(
				mapImageUris(document, (file) => urls.get(file) ?? file),
			);
		} finally {
			for (const url of urls.values()) storage.releaseImage(url);
		}
	}

	// Runs in afterClosing so a concurrent open waits instead of seeing the project claimed.
	function writeClosedThumbnail(
		id: string,
		thumbnail: ProjectThumbnail,
	): Promise<boolean> {
		return open.afterClosing(async () => {
			if (open.isOpen(id) || !(await storage.claimProject(id))) {
				return false;
			}
			try {
				const latest = await storage.readProjectFile(id);
				const current = latest === null ? null : parseSavedProject(latest);
				if (!current || current.updatedAt !== thumbnail.updatedAt) return false;
				await writeSaved(id, { ...current, thumbnail });
				return true;
			} finally {
				await storage.releaseProject(id);
			}
		});
	}

	return {
		deleteProject,
		renameProject,
		setProjectTemplate,
		duplicateProject,
		copyOpenProject,
		exportProjectArchive,
		importProjectArchive,
		listProjects,
		updateThumbnail,
	};
}
