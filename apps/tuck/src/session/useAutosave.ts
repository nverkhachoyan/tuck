import { useEffect, useLayoutEffect, useSyncExternalStore } from "react";
import { AppState, Platform } from "react-native";
import { type EditorDocument, hasEdits } from "@/editor/core";
import { finishOpenTools } from "@/editor/openDocument";
import { gesturesLanded } from "@/platform/gesturesLanded";
import { projects } from "@/projects/projectService";

/**
 * Saves the open project once edits pause, and right away when the app
 * leaves the foreground, since it may not come back. With no project `id`,
 * nothing is saved; on web, leaving the page with edits still asks first.
 */
export function useAutosave(
	id: string | null,
	document: EditorDocument | null,
	latestDocument?: () => EditorDocument | null,
) {
	const error = useSyncExternalStore(
		projects.subscribeAutosave,
		projects.getAutosaveError,
		projects.getAutosaveError,
	);

	useEffect(() => {
		if (!id || !document) return;
		projects.queueAutosave(id, document);
	}, [id, document]);

	useEffect(() => {
		let watching = true;
		const saveLatest = () => {
			// Read the latest document: React's autosave effect may not run for
			// it before suspension.
			const latest = latestDocument?.();
			if (id && latest) projects.queueAutosave(id, latest);
			projects.flushAutosave();
			return latest;
		};
		const subscription = AppState.addEventListener("change", (state) => {
			if (state !== "active") {
				const saved = saveLatest();
				// Android stops timers in the background, so a stroke that lands now
				// wouldn't be autosaved.
				void gesturesLanded().then(() => {
					if (watching && latestDocument?.() !== saved) saveLatest();
				});
			} else if (projects.getAutosaveError()) {
				projects.flushAutosave();
			}
		});
		return () => {
			watching = false;
			subscription.remove();
		};
	}, [id, latestDocument]);

	useLayoutEffect(() => {
		if (Platform.OS !== "web" || !document) return;
		const warn = (event: BeforeUnloadEvent) => {
			const unsaved = id
				? projects.hasUnsavedChanges(id, document)
				: hasEdits(document);
			if (unsaved) event.preventDefault();
		};
		window.addEventListener("beforeunload", warn);
		return () => window.removeEventListener("beforeunload", warn);
	}, [id, document]);

	// Closing the tab doesn't unmount the editor.
	useEffect(() => {
		if (Platform.OS !== "web" || !id) return;
		const keepOpenWork = () => {
			finishOpenTools();
			const latest = latestDocument?.();
			if (latest) projects.queueAutosave(id, latest);
			projects.flushAutosave();
		};
		window.addEventListener("pagehide", keepOpenWork);
		return () => window.removeEventListener("pagehide", keepOpenWork);
	}, [id, latestDocument]);

	return { error, retry: projects.flushAutosave };
}
