import type { EditorDocument } from "../editor/core.ts";

const AUTOSAVE_DELAY_MS = 500;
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
	let saveTimer: ReturnType<typeof setTimeout> | undefined;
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

	function cancelPending(id: string) {
		if (pendingSave?.id !== id) return;
		clearTimeout(saveTimer);
		pendingSave = null;
	}

	function queueAutosave(id: string, document: EditorDocument) {
		pendingSave = { id, document, revision: ++latestSaveRevision };
		clearTimeout(saveTimer);
		saveTimer = setTimeout(flushAutosave, AUTOSAVE_DELAY_MS);
	}

	function flushAutosave() {
		clearTimeout(saveTimer);
		const pending = pendingSave;
		pendingSave = null;
		if (!pending) return;
		save(pending.id, pending.document)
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
