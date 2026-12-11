import type { EditorDocument } from "../editor/core.ts";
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
} from "./projectContract.ts";
import {
	copyName,
	imageFiles,
	mapImageUris,
	PROJECT_VERSION,
	type ProjectSummary,
	type ProjectThumbnail,
	parseSavedProject,
	projectLabel,
	projectName,
	type SavedProject,
} from "./projectFile.ts";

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
			await storage.writeProjectFile(id, JSON.stringify(renamed));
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
					thumbnail?.updatedAt === saved.updatedAt
						? { ...thumbnail, updatedAt: now }
						: thumbnail,
				name: projectName(name) ?? undefined,
			};
			await storage.writeProjectFile(copyId, JSON.stringify(copy));
			return copyId;
		} catch (error) {
			await storage.removeProject(copyId).catch(() => {});
			throw error;
		} finally {
			await storage.releaseProject(copyId);
		}
	}

	// Cleans up abandoned never-saved projects; keeps unreadable newer-version ones.
	async function listProjects(): Promise<ProjectSummary[]> {
		await open.waitForClosing();
		const ids = await storage.listProjectIds();
		const projects = await Promise.all(
			ids
				.filter((id) => !open.isOpen(id))
				.map(async (id): Promise<ProjectSummary | null> => {
					const json = await storage.readProjectFile(id);
					if (json === null) {
						await storage.removeInactiveProject(
							id,
							(latest) => latest === null,
						);
						return null;
					}
					const saved = parseOpenableProject(json);
					if (!saved) return { id, status: "unavailable" };
					return {
						id,
						status: "ready",
						createdAt: saved.createdAt,
						updatedAt: saved.updatedAt,
						width: saved.document.width,
						height: saved.document.height,
						label: saved.name ?? projectLabel(saved.document, saved.createdAt),
						thumbnail: saved.thumbnail?.url ?? null,
						thumbnailOutdated: saved.thumbnail?.updatedAt !== saved.updatedAt,
					};
				}),
		);
		return projects
			.filter((project) => project !== null)
			.sort(
				(a, b) =>
					(b.status === "ready" ? b.updatedAt : 0) -
					(a.status === "ready" ? a.updatedAt : 0),
			);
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
			if (saved.thumbnail?.updatedAt === updatedAt) return null;
			const url = await renderSaved(id, saved.document, render);
			const written = await writeClosedThumbnail(id, { url, updatedAt });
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
				const file: SavedProject = { ...current, thumbnail };
				await storage.writeProjectFile(id, JSON.stringify(file));
				return true;
			} finally {
				await storage.releaseProject(id);
			}
		});
	}

	return {
		deleteProject,
		renameProject,
		duplicateProject,
		copyOpenProject,
		listProjects,
		updateThumbnail,
	};
}
