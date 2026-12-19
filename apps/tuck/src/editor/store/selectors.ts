import type { EditorDocument } from "../document/document";
import type { Layer } from "../layers/layer";
import type { LoupeLayer } from "../layers/loupe/loupe";
import type { RedactionLayer } from "../layers/redaction/redaction";
import type { ShapeLayer } from "../layers/shape/shape";
import type { SpotlightLayer } from "../layers/spotlight/spotlight";
import type { TextLayer } from "../layers/text/text";
import type { EditorState } from "./editorSlice";

export const NO_IDS: readonly string[] = [];
const NO_LAYERS: readonly Layer[] = [];

export function sameIds(a: readonly string[], b: readonly string[]): boolean {
	return a.length === b.length && a.every((id, index) => id === b[index]);
}

export function normalizeSelection(
	document: EditorDocument | null,
	ids: readonly string[],
): readonly string[] {
	if (!document || ids.length === 0) return NO_IDS;
	const wanted = new Set(ids);
	const ordered = document.layers
		.filter((layer) => wanted.has(layer.id))
		.map((layer) => layer.id);
	return ordered.length === 0 ? NO_IDS : ordered;
}

export const selectSelectedLayerId = ({
	selectedLayerIds,
}: Pick<EditorState, "selectedLayerIds">): string | null =>
	selectedLayerIds.length === 1 ? selectedLayerIds[0] : null;

export const selectSelectedLayer = (state: EditorState): Layer | undefined => {
	const id = selectSelectedLayerId(state);
	return id === null
		? undefined
		: state.document?.layers.find((layer) => layer.id === id);
};

let cachedLayersDoc: EditorDocument | null = null;
let cachedLayersIds: readonly string[] = NO_IDS;
let cachedLayers: readonly Layer[] = NO_LAYERS;

export const selectSelectedLayers = ({
	document,
	selectedLayerIds,
}: Pick<EditorState, "document" | "selectedLayerIds">): readonly Layer[] => {
	if (!document || selectedLayerIds.length === 0) return NO_LAYERS;
	if (document === cachedLayersDoc && selectedLayerIds === cachedLayersIds) {
		return cachedLayers;
	}
	const selected = new Set(selectedLayerIds);
	cachedLayersDoc = document;
	cachedLayersIds = selectedLayerIds;
	cachedLayers = document.layers.filter((layer) => selected.has(layer.id));
	return cachedLayers;
};

export const selectSelectedTextLayer = (
	state: EditorState,
): TextLayer | undefined => {
	const layer = selectSelectedLayer(state);
	return layer?.type === "text" ? layer : undefined;
};

export const selectSelectedRedaction = (
	state: EditorState,
): RedactionLayer | undefined => {
	const layer = selectSelectedLayer(state);
	return layer?.type === "redaction" ? layer : undefined;
};

export const selectSelectedShape = (
	state: EditorState,
): ShapeLayer | undefined => {
	const layer = selectSelectedLayer(state);
	return layer?.type === "shape" ? layer : undefined;
};

export const selectSelectedSpotlight = (
	state: EditorState,
): SpotlightLayer | undefined => {
	const layer = selectSelectedLayer(state);
	return layer?.type === "spotlight" ? layer : undefined;
};

export const selectSelectedLoupe = (
	state: EditorState,
): LoupeLayer | undefined => {
	const layer = selectSelectedLayer(state);
	return layer?.type === "loupe" ? layer : undefined;
};

// While a session only previews, the app sees where it started.
export const selectAppDocument = ({ document, toolSession }: EditorState) =>
	toolSession?.previews ? toolSession.document : document;

// Within a session, undo stops at opened; Cancel is the way back past it.
export const selectCanUndo = ({ past, document, toolSession }: EditorState) =>
	past.length > 0 && document !== toolSession?.opened;

export const selectCanRedo = ({ future, toolSession }: EditorState) =>
	future.length > 0 && future[0] !== toolSession?.redoStop;
