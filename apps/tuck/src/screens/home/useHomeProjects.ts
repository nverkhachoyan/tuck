import {
	useFocusEffect,
	useIsFocused,
	useLocalSearchParams,
	useRouter,
} from "expo-router";
import {
	useCallback,
	useEffect,
	useEffectEvent,
	useRef,
	useState,
} from "react";
import type { EditorDocument, Size } from "@/editor/core";
import {
	importPhoto,
	pasteClipboardImage,
	pickPhoto,
} from "@/photos/photoImport";
import {
	importSharedPhoto,
	listenForLaunchedPhotos,
} from "@/photos/sharedPhoto";
import { deleteTemporaryFile } from "@/platform/temporaryFile";
import { usePreference } from "@/platform/usePreference";
import {
	CANVAS_FILL_PREFERENCE,
	type CanvasFill,
	parseCanvasFill,
} from "@/projects/canvasSize";
import {
	type ChangeElsewhere,
	isProjectOpenElsewhere,
} from "@/projects/projectContract";
import {
	copyName,
	type ProjectSummary,
	relistProject,
} from "@/projects/projectFile";
import { editorHref } from "@/projects/projectRoute";
import { projects as projectService } from "@/projects/projectService";
import { exportTuckFile, pickTuckFile } from "@/projects/projectTransfer";
import type { StarterTemplate } from "@/projects/starterTemplates";
import {
	end,
	hasOpenSession,
	hasSavedSession,
	open as openSession,
	useProjectAsTemplate as openSessionAsTemplate,
	openCopy as openSessionCopy,
	startBlank,
	startFromPhoto,
	startFromPhotos,
	startFromTemplate as startSessionTemplate,
	updateThumbnail,
} from "@/session/appSession";
import {
	subscribeToSessionEdits,
	useHasOpenSession,
} from "@/session/useProjectSession";
import { errorMessage } from "@/ui/errorMessage";
import { showAlert } from "@/ui/overlays/showAlert";
import { displayLabel } from "./projectGrid";
import { deleteConfirmation } from "./projectSelection";

// A null id edits a photo that couldn't be saved.
type Opened = { id: string | null; document: EditorDocument } | null;

export type HomeStatus =
	| "loading"
	| "saving"
	| "saveFailed"
	| "opening"
	| "idle";

// A blank canvas's action names the preset, or "custom", that started it.
export type HomeBusyAction =
	| "choose"
	| "paste"
	| "project"
	| "template"
	| "import"
	| `canvas:${string}`
	| null;

export function useHomeProjects({ renaming }: { renaming: boolean }) {
	const router = useRouter();
	const focused = useIsFocused();
	const focusedRef = useRef(focused);
	focusedRef.current = focused;
	const [status, setStatus] = useState<HomeStatus>("loading");
	const [busyAction, setBusyAction] = useState<HomeBusyAction>(null);
	const [openingProjectId, setOpeningProjectId] = useState<string | null>(null);
	const [announcement, setAnnouncement] = useState<string | null>(null);
	const [projects, setProjects] = useState<ProjectSummary[]>([]);
	const [listed, setListed] = useState(false);
	const [canvasFill] = usePreference(CANVAS_FILL_PREFERENCE, parseCanvasFill);
	// Set synchronously so a second tap can't start work before status re-renders.
	const busy = useRef(false);
	const thumbnailPass = useRef(0);
	// The projects another tab changed since they were last read here.
	const changedElsewhere = useRef(new Set<string>());
	const readingChanged = useRef(false);
	const listing = useRef(false);

	const run = useCallback(
		async (during: HomeStatus, work: () => Promise<HomeStatus | undefined>) => {
			if (busy.current) return;
			busy.current = true;
			thumbnailPass.current++;
			setStatus(during);
			let after: HomeStatus | undefined;
			try {
				after = await work();
			} finally {
				busy.current = false;
				setStatus(after ?? "idle");
			}
		},
		[],
	);

	const withholdThumbnail = useCallback((id: string) => {
		setProjects((current) =>
			// Every save of an open project says so, but only the first changes the list.
			current.some(
				(listed) =>
					listed.id === id && listed.status === "ready" && listed.thumbnail,
			)
				? current.map((listed) =>
						listed.id === id && listed.status === "ready"
							? { ...listed, thumbnail: null, thumbnailOutdated: true }
							: listed,
					)
				: current,
		);
	}, []);

	useEffect(
		() => projectService.subscribeThumbnailWithheld(withholdThumbnail),
		[withholdThumbnail],
	);

	// As it's edited rather than saved, or Home would come into view with the
	// outdated picture until the save is done.
	useEffect(
		() => subscribeToSessionEdits(withholdThumbnail),
		[withholdThumbnail],
	);

	const updateThumbnails = useCallback(async (list: ProjectSummary[]) => {
		const pass = ++thumbnailPass.current;
		for (const project of list) {
			if (pass !== thumbnailPass.current) return;
			if (project.status !== "ready" || !project.thumbnailOutdated) continue;
			const thumbnail = await updateThumbnail(project.id);
			if (!thumbnail || pass !== thumbnailPass.current) continue;
			setProjects((current) =>
				current.map((listed) =>
					listed.id === project.id && listed.status === "ready"
						? { ...listed, thumbnail, thumbnailOutdated: false }
						: listed,
				),
			);
		}
	}, []);

	const refreshProjects = useCallback(async () => {
		listing.current = true;
		try {
			let list = await projectService.listProjects();
			// Another tab may have saved one after it was read.
			const changed = changedElsewhere.current;
			for (const id of changed) {
				changed.delete(id);
				list = relistProject(list, id, await projectService.listProject(id));
			}
			setProjects(list);
			void updateThumbnails(list);
		} catch (error) {
			showAlert("Couldn't load your projects", errorMessage(error));
		} finally {
			listing.current = false;
			setListed(true);
		}
	}, [updateThumbnails]);

	const readChangedElsewhere = useEffectEvent(async () => {
		// Cards can change places, which would end a rename.
		if (renaming || listing.current || readingChanged.current) return;
		readingChanged.current = true;
		const changed = changedElsewhere.current;
		try {
			for (const id of changed) {
				// A list being read may be older, so it reads the rest again itself.
				if (listing.current) break;
				changed.delete(id);
				const listed = await projectService.listProject(id);
				setProjects((current) => relistProject(current, id, listed));
			}
		} catch (error) {
			console.warn("Couldn't list what another tab changed", error);
		} finally {
			readingChanged.current = false;
		}
	});

	useEffect(() => {
		if (!renaming) void readChangedElsewhere();
	}, [renaming]);

	const onElsewhere = useEffectEvent((change: ChangeElsewhere) => {
		switch (change.type) {
			case "saving":
				withholdThumbnail(change.id);
				return;
			case "saved":
				changedElsewhere.current.add(change.id);
				void readChangedElsewhere();
				return;
			case "missed":
				// Home lists again by itself once it's done with either.
				if (!renaming && !busy.current && !hasOpenSession()) {
					void refreshProjects();
				}
		}
	});
	useEffect(
		() => projectService.subscribeElsewhere((change) => onElsewhere(change)),
		[],
	);

	const finishSession = useCallback(() => {
		return run(hasSavedSession() ? "saving" : "loading", async () => {
			try {
				await end();
			} catch (error) {
				showAlert("Couldn't save your edits", errorMessage(error));
				return "saveFailed";
			}
			await refreshProjects();
		});
	}, [run, refreshProjects]);

	useFocusEffect(
		useCallback(() => {
			void finishSession();
			return () => {
				thumbnailPass.current++;
			};
		}, [finishSession]),
	);

	const open = (
		failure: string,
		load: () => Promise<Opened>,
		target?: { action: HomeBusyAction; projectId?: string },
	) => {
		if (hasOpenSession()) return;
		return run("opening", async () => {
			if (target) setBusyAction(target.action);
			if (target?.projectId) setOpeningProjectId(target.projectId);
			try {
				const opened = await load();
				if (opened && focusedRef.current) {
					router.push(editorHref(opened.id));
				}
			} catch (error) {
				showAlert(failure, errorMessage(error));
				// The list may be out of date, as when another tab deleted a project.
				await refreshProjects();
			} finally {
				setBusyAction(null);
				setOpeningProjectId(null);
			}
		});
	};

	const choosePhoto = () =>
		open(
			"Couldn't open photo",
			async () => {
				const result = await pickPhoto();
				if (result.status === "canceled") return null;
				return startFromPhoto(result.photo);
			},
			{ action: "choose" },
		);

	const openImages = (uris: string[]) =>
		open(
			"Couldn't open image",
			() =>
				startFromPhotos(uris, importPhoto, (error) =>
					showAlert("Couldn't add photo", errorMessage(error)),
				),
			{ action: "choose" },
		);

	const openSharedPhoto = (name: string) =>
		open(
			"Couldn't open the shared photo",
			async () => startFromPhoto(await importSharedPhoto(name)),
			{ action: "choose" },
		);
	useSharedPhotos(status, openSharedPhoto);

	// Reads the clipboard only from this user action so iOS can prompt here.
	const pasteImage = () =>
		open(
			"Couldn't paste image",
			async () => {
				const uri = await pasteClipboardImage();
				if (!uri) {
					showAlert("No image to paste", "Copy an image first.");
					return null;
				}
				try {
					return await startFromPhoto(await importPhoto(uri));
				} finally {
					deleteTemporaryFile(uri);
				}
			},
			{ action: "paste" },
		);

	const startBlankCanvas = (
		size: Size,
		key: string,
		fill: CanvasFill = canvasFill,
	) =>
		open(
			"Couldn't start the canvas",
			() => startBlank({ ...size, background: fill }),
			{ action: `canvas:${key}` },
		);

	const startStarterTemplate = (template: StarterTemplate) =>
		open("Couldn't start template", () => startSessionTemplate(template), {
			action: "template",
		});

	// After the alert closes, so it isn't nested inside the open that failed.
	const openCopy = (id: string) =>
		open("Couldn't open a copy", () => openSessionCopy(id), {
			action: "project",
			projectId: id,
		});

	const openAsTemplate = (id: string) =>
		open("Couldn't use template", () => openSessionAsTemplate(id), {
			action: "project",
			projectId: id,
		});

	const openSavedProject = (id: string) =>
		open(
			"Couldn't open project",
			async () => {
				try {
					return await openSession(id, () => focusedRef.current);
				} catch (error) {
					if (!isProjectOpenElsewhere(error)) throw error;
					showAlert("Couldn't open project", errorMessage(error), [
						{ text: "Cancel", style: "cancel" },
						{ text: "Open a copy", onPress: () => void openCopy(id) },
					]);
					return null;
				}
			},
			{ action: "project", projectId: id },
		);

	const confirmDeleteProjects = (
		ids: readonly string[],
		onDeleted?: () => void,
	) => {
		const unique = [...new Set(ids)];
		if (unique.length === 0) return;
		const singleTarget =
			unique.length === 1
				? projects.find((project) => project.id === unique[0])
				: undefined;
		const singleName =
			singleTarget?.status === "ready"
				? displayLabel(singleTarget.label)
				: "project";
		const { title, message } = deleteConfirmation(unique, projects);
		showAlert(title, message, [
			{ text: "Cancel", style: "cancel" },
			{
				text: "Delete",
				style: "destructive",
				onPress: () =>
					run("loading", async () => {
						setAnnouncement(null);
						let deletedCount = 0;
						let firstError: unknown = null;
						for (const id of unique) {
							try {
								await projectService.deleteProject(id);
								deletedCount += 1;
							} catch (error) {
								firstError ??= error;
							}
						}
						await refreshProjects();
						if (firstError !== null) {
							showAlert(
								unique.length === 1
									? "Couldn't delete project"
									: "Couldn't delete all projects",
								errorMessage(firstError),
							);
						} else if (deletedCount > 0) {
							onDeleted?.();
						}
						if (deletedCount > 0) {
							setAnnouncement(
								unique.length === 1
									? `Deleted ${singleName}`
									: deletedCount === 1
										? "Deleted 1 project"
										: `Deleted ${deletedCount} projects`,
							);
						}
					}),
			},
		]);
	};

	const confirmDeleteProject = (id: string) => confirmDeleteProjects([id]);

	const changeProject = (failure: string, change: () => Promise<void>) =>
		run("saving", async () => {
			try {
				await change();
			} catch (error) {
				showAlert(failure, errorMessage(error));
			}
			await refreshProjects();
		});

	const renameSavedProject = (id: string, name: string) =>
		changeProject("Couldn't rename project", () =>
			projectService.renameProject(id, name),
		);

	const setProjectTemplate = async (id: string, template: boolean) => {
		let changed = false;
		await run("saving", async () => {
			try {
				await projectService.setProjectTemplate(id, template);
				changed = true;
			} catch (error) {
				showAlert(
					template
						? "Couldn't save as template"
						: "Couldn't remove from templates",
					errorMessage(error),
				);
			}
			await refreshProjects();
		});
		if (changed) {
			setAnnouncement(
				template ? "Saved as template" : "Removed from templates",
			);
		}
	};

	const duplicateSavedProject = async (id: string): Promise<boolean> => {
		const original = projects.find((project) => project.id === id);
		if (original?.status !== "ready") return false;
		const labels = projects.flatMap((project) =>
			project.status === "ready" ? [project.label] : [],
		);
		const nextName = copyName(original.label, labels);
		let created = false;
		await changeProject("Couldn't duplicate project", async () => {
			setAnnouncement(null);
			await projectService.duplicateProject(id, nextName);
			created = true;
		});
		if (created) setAnnouncement(`Created ${displayLabel(nextName)}`);
		return created;
	};

	const exportProject = async (id: string) => {
		try {
			const { fileName, bytes } = await projectService.exportProjectArchive(id);
			if (!(await exportTuckFile(fileName, bytes))) {
				showAlert(
					"Couldn't export project",
					"Sharing isn't available on this device.",
				);
				return;
			}
			setAnnouncement(`Exported ${fileName}`);
		} catch (error) {
			showAlert("Couldn't export project", errorMessage(error));
		}
	};

	const announceImport = () => setAnnouncement("Imported project");

	const importBytes = async (bytes: Uint8Array): Promise<boolean> => {
		try {
			await projectService.importProjectArchive(bytes);
			await refreshProjects();
			announceImport();
			return true;
		} catch (error) {
			showAlert("Couldn't import project", errorMessage(error));
			return false;
		}
	};

	const importProjectBytes = async (bytes: Uint8Array): Promise<boolean> => {
		let imported = false;
		await run("loading", async () => {
			setBusyAction("import");
			try {
				imported = await importBytes(bytes);
			} finally {
				setBusyAction(null);
			}
		});
		return imported;
	};

	const importProjectFile = async (): Promise<boolean> => {
		let imported = false;
		await run("loading", async () => {
			setBusyAction("import");
			try {
				const bytes = await pickTuckFile();
				if (bytes !== null) imported = await importBytes(bytes);
			} catch (error) {
				showAlert("Couldn't import project", errorMessage(error));
			} finally {
				setBusyAction(null);
			}
		});
		return imported;
	};

	return {
		status,
		busyAction,
		openingProjectId,
		announcement,
		projects,
		listed,
		finishSession,
		choosePhoto,
		openImages,
		pasteImage,
		startBlankCanvas,
		startStarterTemplate,
		useAsTemplate: openAsTemplate,
		setProjectTemplate,
		openProject: openSavedProject,
		renameProject: renameSavedProject,
		duplicateProject: duplicateSavedProject,
		deleteProject: confirmDeleteProject,
		deleteProjects: confirmDeleteProjects,
		exportProject,
		importProjectFile,
		importProjectBytes,
		announceImport,
	};
}

// A photo shared from another app arrives as home's `shared` param, and so does
// one the installed web app is opened with.
function useSharedPhotos(
	status: HomeStatus,
	openSharedPhoto: (name: string) => void,
) {
	const router = useRouter();
	const focused = useIsFocused();
	const { shared } = useLocalSearchParams<{ shared?: string }>();
	const sessionOpen = useHasOpenSession();
	useEffect(() => {
		// Back from the editor, home is idle for a render before it starts saving,
		// so this waits for the session to end.
		if (!shared || !focused || status !== "idle" || sessionOpen) return;
		// Cleared at once, so it opens only once.
		router.setParams({ shared: undefined });
		void openSharedPhoto(shared);
	}, [shared, focused, status, sessionOpen, router, openSharedPhoto]);
	useEffect(
		() => listenForLaunchedPhotos((name) => router.setParams({ shared: name })),
		[router],
	);
}
