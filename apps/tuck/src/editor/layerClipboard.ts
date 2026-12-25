import { useSyncExternalStore } from "react";
import { Platform } from "react-native";
import {
	copyToTemporaryFile,
	deleteTemporaryFile,
} from "@/platform/temporaryFile";
import { errorMessage } from "@/ui/errorMessage";
import { showAlert } from "@/ui/overlays/showAlert";
import { layerBounds } from "./canvas/selection/layerBounds";
import { type EditorDocument, findLayer } from "./document/document";
import type { EditorHost } from "./editorHost";
import { withImageFiles } from "./layers/image/image";
import { type Layer, layerKindName } from "./layers/layer";
import { type CopiedLayers, copyLayers } from "./layers/layerEdits";
import { useStore } from "./store";

// Copies of the layers' image files, so a paste outlives the project they
// came from.
type Clipboard = CopiedLayers & {
	files: Map<string, { opaque: boolean; copy: Promise<string> }>;
};

// One for the app session, outside any editor, so layers paste into another
// project.
let clipboard: Clipboard | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

const hasLayers = () => clipboard !== null;

function imageFiles(layers: readonly Layer[]): Map<string, boolean> {
	const files = new Map<string, boolean>();
	for (const layer of layers) {
		if (layer.type === "image") {
			files.set(layer.uri, layer.opaque);
			if (layer.mask !== undefined) files.set(layer.mask, false);
			for (const fill of layer.fills ?? []) files.set(fill.uri, false);
		} else if (layer.type === "redaction" && layer.shape === "mask") {
			files.set(layer.mask, false);
		}
	}
	return files;
}

function withImageUris(layer: Layer, map: (uri: string) => string): Layer {
	if (layer.type === "image") return withImageFiles(layer, map);
	if (layer.type === "redaction" && layer.shape === "mask") {
		return { ...layer, mask: map(layer.mask) };
	}
	return layer;
}

function keep(copied: CopiedLayers) {
	const previous = clipboard;
	const files = new Map(
		[...imageFiles(copied.layers)].map(([uri, opaque]) => {
			const copy = copyToTemporaryFile(uri);
			copy.catch(() => {});
			return [uri, { opaque, copy }];
		}),
	);
	clipboard = { ...copied, files };
	for (const { copy } of previous?.files.values() ?? []) {
		copy.then(deleteTemporaryFile, () => {});
	}
	for (const listener of listeners) listener();
	// So ⌘V pastes these layers rather than an image copied earlier.
	if (Platform.OS === "web") navigator.clipboard?.writeText("").catch(() => {});
}

// A file the open document or its undo steps still draw is shared, as
// Duplicate shares it; any other is stored in the project anew.
async function contents(
	documents: readonly EditorDocument[],
	addImage: EditorHost["addImage"],
): Promise<CopiedLayers | null> {
	const copied = clipboard;
	if (!copied) return null;
	const live = new Set(
		documents.flatMap((document) => [...imageFiles(document.layers).keys()]),
	);
	const stored = new Map<string, string>();
	for (const [uri, { opaque, copy }] of copied.files) {
		if (live.has(uri)) continue;
		// Storing a file moves it on native, so each paste stores its own copy.
		stored.set(
			uri,
			await addImage(await copyToTemporaryFile(await copy), opaque),
		);
	}
	return {
		groups: copied.groups,
		layers: copied.layers.map((layer) =>
			withImageUris(layer, (uri) => stored.get(uri) ?? uri),
		),
	};
}

export function useLayerClipboard({
	addImage,
	notify,
	deleteLayers,
}: {
	addImage: EditorHost["addImage"];
	notify: (message: string) => void;
	deleteLayers: (ids: readonly string[]) => void;
}) {
	const canPaste = useSyncExternalStore(subscribe, hasLayers, hasLayers);
	const pasteLayers = useStore((state) => state.actions.pasteLayers);

	const copySelected = () => {
		const { document, selectedLayerIds } = useStore.getState();
		const copied = document && copyLayers(document, selectedLayerIds);
		if (copied) keep(copied);
		return copied;
	};

	return {
		copy: () => {
			const copied = copySelected();
			if (!copied) return;
			notify(
				copied.layers.length === 1
					? `${layerKindName(copied.layers[0])} copied`
					: `${copied.layers.length} layers copied`,
			);
		},
		cut: () => {
			const { document } = useStore.getState();
			const copied = copySelected();
			if (!document || !copied) return;
			// A locked redaction is copied unlocked, and its original stays.
			deleteLayers(
				copied.layers.flatMap(({ id }) =>
					findLayer(document, id)?.locked ? [] : id,
				),
			);
		},
		paste: canPaste
			? async () => {
					const { document, past, future } = useStore.getState();
					if (!document) return;
					try {
						const pasted = await contents(
							[
								document,
								...past.map((step) => step.document),
								...future.map((step) => step.document),
							],
							addImage,
						);
						if (pasted) pasteLayers(pasted, layerBounds);
					} catch (error) {
						showAlert("Couldn't paste", errorMessage(error));
					}
				}
			: null,
	};
}
