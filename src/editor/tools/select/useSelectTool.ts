import type { CanvasInput } from "../../canvas/input/canvasInput";
import { useStore } from "../../store";
import type { ToolEnv } from "../defineTool";

const MARQUEE: CanvasInput = { type: "select", marquee: true };

export type SelectController = {
	count: number;
	canSelectAll: boolean;
	selectAll: () => void;
	selectNone: () => void;
	canvasInput: CanvasInput;
};

export function useSelectTool({ document }: ToolEnv): SelectController {
	const count = useStore((state) => state.selectedLayerIds.length);
	const selectAll = useStore((state) => state.actions.selectAll);
	const selectLayer = useStore((state) => state.actions.selectLayer);
	const canSelectAll = document.layers.some(
		(layer) => !layer.hidden && !layer.locked,
	);
	return {
		count,
		canSelectAll,
		selectAll,
		selectNone: () => selectLayer(null),
		canvasInput: MARQUEE,
	};
}
