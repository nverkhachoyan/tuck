import type { EditorDocument } from "./document/document";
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

export function closeDocument() {
	useStore.getState().actions.closeDocument();
}
