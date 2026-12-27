import { useState } from "react";
import { errorMessage } from "@/ui/errorMessage";
import { showAlert } from "@/ui/overlays/showAlert";
import { layerVisualBounds } from "../../canvas/selection/layerBounds";
import type { LayerAction } from "../../controls/toolList";
import type { EditorDocument } from "../../document/document";
import type { Layer } from "../../layers/layer";
import {
	layersToCopy,
	overlappingRedactionsAbove,
} from "../../layers/layerEdits";
import { saveKitFromSelection } from "../../savedKits/saveKit";
import { useStore } from "../../store";

/**
 * Saves the selection as a reusable kit. It's offered again once one of the
 * layers it saves changes.
 */
export function useSaveToKit({
	document,
	notify,
}: {
	document: EditorDocument;
	notify: (message: string) => void;
}) {
	const [last, setLast] = useState<{
		layers: readonly Layer[];
		status: "saving" | "saved";
	} | null>(null);
	const saving = last?.status === "saving";

	const save = async (ids: readonly string[], layers: readonly Layer[]) => {
		if (saving) return;
		setLast({ layers, status: "saving" });
		try {
			const document = useStore.getState().document;
			if (!document) throw new Error("Nothing is selected.");
			const saved = await saveKitFromSelection(
				document,
				ids,
				layerVisualBounds,
			);
			setLast({ layers, status: "saved" });
			notify(`Saved "${saved.name}" to kits`);
		} catch (error) {
			setLast(null);
			showAlert("Couldn't save kit", errorMessage(error));
		}
	};

	return (selected: readonly Layer[]): LayerAction | null => {
		const ids = selected.map((layer) => layer.id);
		const base = layersToCopy(document, ids);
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
		const isLast =
			last?.layers.length === layers.length &&
			last.layers.every((layer, index) => layer === layers[index]);
		const saved = isLast && last.status === "saved";
		return {
			label: saved ? "Saved" : "Save to kit",
			icon: saved ? "check" : "view-grid-plus-outline",
			busy: isLast && saving,
			disabled: saved || saving,
			onPress: () => void save(ids, layers),
		};
	};
}
