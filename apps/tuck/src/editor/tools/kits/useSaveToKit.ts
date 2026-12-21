import { useState } from "react";
import { errorMessage } from "@/ui/errorMessage";
import { showAlert } from "@/ui/overlays/showAlert";
import { layerVisualBounds } from "../../canvas/selection/layerBounds";
import type { LayerAction } from "../../controls/toolList";
import type { Layer } from "../../layers/layer";
import { saveKitFromSelection } from "../../savedKits/saveKit";
import { useStore } from "../../store";

/**
 * Saves the selection as a reusable kit. It's offered again once one of the
 * selected layers changes.
 */
export function useSaveToKit({
	notify,
}: {
	notify: (message: string) => void;
}) {
	const [last, setLast] = useState<{
		layers: readonly Layer[];
		status: "saving" | "saved";
	} | null>(null);
	const saving = last?.status === "saving";

	const save = async (layers: readonly Layer[]) => {
		if (saving) return;
		setLast({ layers, status: "saving" });
		try {
			const document = useStore.getState().document;
			if (!document) throw new Error("Nothing is selected.");
			const saved = await saveKitFromSelection(
				document,
				layers.map((layer) => layer.id),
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
		if (!selected.some((layer) => !layer.locked)) return null;
		const isLast =
			last?.layers.length === selected.length &&
			last.layers.every((layer, index) => layer === selected[index]);
		const saved = isLast && last.status === "saved";
		return {
			label: saved ? "Saved" : "Save to kit",
			icon: saved ? "check" : "view-grid-plus-outline",
			busy: isLast && saving,
			disabled: saved || saving,
			onPress: () => void save(selected),
		};
	};
}
