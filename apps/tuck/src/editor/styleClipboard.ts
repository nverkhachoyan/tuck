import { useSyncExternalStore } from "react";
import { layerBounds } from "./canvas/selection/layerBounds";
import { findLayer } from "./document/document";
import { type CopiedLayerStyle, copyLayerStyle } from "./layers/layerStyle";
import { useStore } from "./store";

// One for the app session, outside any editor, so copied styles paste across
// projects in the same session.
let clipboard: CopiedLayerStyle | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

const hasStyle = () => clipboard !== null;

function setClipboard(next: CopiedLayerStyle | null) {
	clipboard = next;
	for (const listener of listeners) listener();
}

export function getStyleClipboard(): CopiedLayerStyle | null {
	return clipboard;
}

export function clearStyleClipboard() {
	if (clipboard === null) return;
	setClipboard(null);
}

/**
 * Copies visual styling from the single selected layer into the session style
 * clipboard. Returns `true` when a style was copied.
 */
export function copySelectedStyle(notify?: (message: string) => void): boolean {
	const { document, selectedLayerIds } = useStore.getState();
	if (!document || selectedLayerIds.length !== 1) return false;
	const layer = findLayer(document, selectedLayerIds[0]);
	if (!layer) return false;
	setClipboard(copyLayerStyle(layer));
	notify?.("Style copied");
	return true;
}

/**
 * Pastes the session clipboard style onto the currently selected unlocked
 * layers in one undo step. Returns `true` when at least one layer changed.
 */
export function pasteSelectedStyle(
	notify?: (message: string) => void,
): boolean {
	const copied = clipboard;
	if (!copied) return false;
	const state = useStore.getState();
	const before = state.document;
	if (!before || state.selectedLayerIds.length === 0) return false;
	state.actions.pasteLayerStyle(copied, layerBounds);
	if (useStore.getState().document === before) return false;
	notify?.("Style pasted");
	return true;
}

export type StyleClipboard = {
	canPasteStyle: boolean;
	copyStyle: () => boolean;
	pasteStyle: () => boolean;
};

export function useStyleClipboard({
	notify,
}: {
	notify: (message: string) => void;
}): StyleClipboard {
	const canPasteStyle = useSyncExternalStore(subscribe, hasStyle, hasStyle);
	return {
		canPasteStyle,
		copyStyle: () => copySelectedStyle(notify),
		pasteStyle: () => pasteSelectedStyle(notify),
	};
}
