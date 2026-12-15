import { useMemo } from "react";
import type { CanvasInput } from "../../canvas/input/canvasInput";
import { useStore } from "../../store";
import type { ToolEnv } from "../toolEnv";

const MARQUEE: CanvasInput = { type: "select", marquee: true };
// At rest a drag moves what it starts on, and draws a box only from empty canvas.
const BOX: CanvasInput = { type: "select", box: true };

export type SelectController = {
	count: number;
	canSelectAll: boolean;
	selectAll: () => void;
	selectNone: () => void;
	canvasInput: CanvasInput;
};

export function useSelectTool({
	document,
	isDefaultTool,
}: Pick<ToolEnv, "document" | "isDefaultTool">): SelectController {
	const count = useStore((state) => state.selectedLayerIds.length);
	const selectAll = useStore((state) => state.actions.selectAll);
	const selectLayer = useStore((state) => state.actions.selectLayer);
	const canSelectAll = document.layers.some(
		(layer) => !layer.hidden && !layer.locked,
	);
	return useMemo(
		() => ({
			count,
			canSelectAll,
			selectAll,
			selectNone: () => selectLayer(null),
			canvasInput: isDefaultTool ? BOX : MARQUEE,
		}),
		[count, canSelectAll, selectAll, selectLayer, isDefaultTool],
	);
}
