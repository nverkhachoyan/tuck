/// <reference types="node" />
import { devtools } from "zustand/middleware";
import { createStore } from "zustand/vanilla";
import { createDocumentFromImage } from "../../document/document.ts";
import type { TextLayer } from "../../layers/text/text.ts";
import { createEditorSlice, type EditorSlice } from "../editorSlice.ts";

export const photo = () =>
	createDocumentFromImage("file:///photo.jpg", 4000, 3000, true);

export function createTestStore() {
	return createStore<EditorSlice>()(
		devtools((...args) => ({ ...createEditorSlice(...args) }), {
			enabled: false,
		}),
	);
}

export function storeWithText() {
	const store = createTestStore();
	const actions = store.getState().actions;
	actions.openDocument(photo(), "project-1");
	actions.addTextLayer("TOP TEXT");
	const text = store.getState().document?.layers.at(-1) as TextLayer;
	return { store, text };
}

export function textLayers(store: ReturnType<typeof createTestStore>) {
	return (store.getState().document?.layers ?? []).filter(
		(layer): layer is TextLayer => layer.type === "text",
	);
}
