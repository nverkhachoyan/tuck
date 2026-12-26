import type { EditorDocument } from "./document/document";
import type { PickedImageRef } from "./layers/image/image";
import { useStore } from "./store";
import type { EditorState } from "./store/editorSlice";
import { selectAppDocument } from "./store/selectors";

// While a tool only previews, document is where the session started.
export type OpenDocument = Pick<
	EditorState,
	"document" | "key" | "selectedLayerIds"
>;

const openDocumentOf = (state: EditorState): OpenDocument => ({
	document: selectAppDocument(state),
	key: state.key,
	selectedLayerIds: state.selectedLayerIds,
});

export function useOpenDocument<T>(select: (openDoc: OpenDocument) => T): T {
	return useStore((state) => select(openDocumentOf(state)));
}

// For a read outside React, or after an `await`.
export function getOpenDocument(): OpenDocument {
	return openDocumentOf(useStore.getState());
}

export function openDocument(document: EditorDocument, key: string | null) {
	useStore.getState().actions.openDocument(document, key);
}

export function addImageLayers(images: readonly PickedImageRef[]) {
	useStore.getState().actions.addImageLayers(images);
}

/** Tells `listener` the key of the open document whenever an edit changes it. */
export function subscribeToEdits(listener: (key: string) => void): () => void {
	return useStore.subscribe((state, previous) => {
		const { document, key } = openDocumentOf(state);
		const before = openDocumentOf(previous);
		if (!document || !before.document || document === before.document) return;
		if (key !== null && key === before.key) listener(key);
	});
}

const openEditors = new Set<() => void>();

/** Has `finishOpenTools` call `finishTool` until the returned function is called. */
export function onFinishOpenTools(finishTool: () => void): () => void {
	openEditors.add(finishTool);
	return () => {
		openEditors.delete(finishTool);
	};
}

/** Keeps or drops an open tool's work, as leaving through the Tuck menu does. */
export function finishOpenTools() {
	for (const finishTool of openEditors) finishTool();
}

export function closeDocument() {
	useStore.getState().actions.closeDocument();
}
