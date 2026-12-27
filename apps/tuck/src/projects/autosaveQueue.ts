import type { EditorDocument } from "@/editor/core";

export const AUTOSAVE_DELAY_MS = 500;
export const AUTOSAVE_MAX_WAIT_MS = 5000;
const AUTOSAVE_FAILED_MESSAGE = "Your latest edits couldn't be saved.";

type PendingSave = {
	id: string;
	document: EditorDocument;
	revision: number;
};

export function createAutosaveQueue({
	save,
	isOpen,
}: {
	save: (id: string, document: EditorDocument) => Promise<void>;
	isOpen: (id: string) => boolean;
}) {
	let latestSaveRevision = 0;
	let pendingSave: PendingSave | null = null;
	let debounceTimer: ReturnType<typeof setTimeout> | undefined;
	// Monotonic deadline from the first unsaved edit so continuous drawing still
	// saves periodically, without depending on wall-clock Date.now().
	let maxWaitTimer: ReturnType<typeof setTimeout> | undefined;
	// Serializes writes here so slow storage never queues redundant intermediate saves.
	let writing = false;
	let flushWhenDone = false;
	let autosaveError: string | null = null;
	const listeners = new Set<() => void>();

	function setAutosaveError(error: string | null) {
		if (autosaveError === error) return;
		autosaveError = error;
		for (const listener of listeners) listener();
	}

	function subscribeAutosave(listener: () => void) {
		listeners.add(listener);
		return () => listeners.delete(listener);
	}

	function getAutosaveError() {
		return autosaveError;
	}

	function clearAutosaveError() {
		setAutosaveError(null);
	}

	function clearTimers() {
		clearTimeout(debounceTimer);
		debounceTimer = undefined;
		clearTimeout(maxWaitTimer);
		maxWaitTimer = undefined;
	}

	function cancelPending(id: string) {
		if (pendingSave?.id !== id) return;
		clearTimers();
		pendingSave = null;
		flushWhenDone = false;
	}

	function queueAutosave(id: string, document: EditorDocument) {
		if (pendingSave !== null && pendingSave.id !== id) {
			clearTimeout(maxWaitTimer);
			maxWaitTimer = undefined;
			flushWhenDone = false;
		}
		pendingSave = { id, document, revision: ++latestSaveRevision };
		clearTimeout(debounceTimer);
		debounceTimer = setTimeout(flushAutosave, AUTOSAVE_DELAY_MS);
		if (maxWaitTimer === undefined) {
			maxWaitTimer = setTimeout(flushAutosave, AUTOSAVE_MAX_WAIT_MS);
		}
	}

	function flushAutosave() {
		clearTimers();
		if (!pendingSave) return;
		if (writing) {
			flushWhenDone = true;
			return;
		}
		const pending = pendingSave;
		pendingSave = null;
		writing = true;
		flushWhenDone = false;
		let saving: Promise<void>;
		try {
			saving = save(pending.id, pending.document);
		} catch (error) {
			saving = Promise.reject(error);
		}
		saving
			.then(() => {
				if (!pendingSave && pending.revision === latestSaveRevision) {
					setAutosaveError(null);
				}
			})
			.catch((error: unknown) => {
				if (!isOpen(pending.id)) return;
				// A newer edit may already be writing, with no timer left to find.
				if (pending.revision === latestSaveRevision && !pendingSave) {
					pendingSave = pending;
				}
				console.warn("Autosave failed", error);
				setAutosaveError(AUTOSAVE_FAILED_MESSAGE);
			})
			.finally(() => {
				writing = false;
				if (flushWhenDone && pendingSave) {
					flushWhenDone = false;
					flushAutosave();
				}
			});
	}

	return {
		queueAutosave,
		flushAutosave,
		cancelPending,
		clearAutosaveError,
		subscribeAutosave,
		getAutosaveError,
	};
}
