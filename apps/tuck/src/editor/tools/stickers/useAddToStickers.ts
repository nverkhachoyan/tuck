import { useState } from "react";
import { errorMessage } from "@/ui/errorMessage";
import { showAlert } from "@/ui/overlays/showAlert";
import { layerVisualBounds } from "../../canvas/selection/layerBounds";
import type { LayerAction } from "../../controls/toolList";
import type { EditorDocument } from "../../document/document";
import type { EditorHost } from "../../editorHost";
import type { Layer } from "../../layers/layer";
import {
	layersToCopy,
	overlappingRedactionsAbove,
} from "../../layers/layerEdits";
import {
	layersForSticker,
	looksLikeItsFile,
	SAVED_STICKER_MAX_SIDE,
} from "../../savedStickers/savedStickers";
import { drawSticker, saveSticker } from "../../savedStickers/saveSticker";

/**
 * Adds the selection to the saved stickers as it looks, several layers as one
 * sticker. It's offered again once one of them changes.
 */
export function useAddToStickers(
	importPhoto: EditorHost["importPhoto"],
	document: EditorDocument,
) {
	const [last, setLast] = useState<{
		layers: readonly Layer[];
		status: "adding" | "added";
	} | null>(null);
	const adding = last?.status === "adding";

	const add = async (
		layers: readonly Layer[],
		trimLayers: readonly Layer[],
	) => {
		if (adding) return;
		setLast({ layers, status: "adding" });
		try {
			const [layer] = layers;
			await saveSticker(
				layers.length === 1 &&
					layer.type === "image" &&
					looksLikeItsFile(layer, document)
					? await importPhoto(layer.uri, {
							maxLongSide: SAVED_STICKER_MAX_SIDE,
						})
					: await drawSticker(
							layers,
							layerVisualBounds,
							document,
							trimLayers.length < layers.length ? trimLayers : undefined,
						),
			);
			setLast({ layers, status: "added" });
		} catch (error) {
			setLast(null);
			showAlert("Couldn't add to stickers", errorMessage(error));
		}
	};

	return (selected: readonly Layer[]): LayerAction | null => {
		const ids = selected.map((layer) => layer.id);
		const selectedIds = new Set(ids);
		const copied = new Set(layersToCopy(document, ids));
		// Unlike a copy of the layers, their picture has the locked ones too.
		const base = layersForSticker(
			document.layers.filter(
				(layer) => copied.has(layer) || selectedIds.has(layer.id),
			),
		);
		if (base.length === 0) return null;
		const covers = overlappingRedactionsAbove(
			document,
			base,
			layerVisualBounds,
		);
		const includedIds = new Set([
			...base.map((layer) => layer.id),
			...covers.map((layer) => layer.id),
		]);
		const layers = document.layers.filter((layer) => includedIds.has(layer.id));
		const selectedVisible = base.filter((layer) => selectedIds.has(layer.id));
		const trimLayers = selectedVisible.length > 0 ? selectedVisible : base;
		const isLast =
			last?.layers.length === layers.length &&
			last.layers.every((layer, index) => layer === layers[index]);
		const added = isLast && last.status === "added";
		return {
			label: added ? "Added" : "Add to stickers",
			icon: added ? "sticker-check-outline" : "sticker-plus-outline",
			busy: isLast && adding,
			disabled: added || adding,
			onPress: () => void add(layers, trimLayers),
		};
	};
}
