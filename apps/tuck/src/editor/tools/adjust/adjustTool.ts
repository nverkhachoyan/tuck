import { defineTool } from "../defineTool";
import { AdjustPanel, AdjustPanelView } from "./AdjustPanel";
import { adjustSpec } from "./adjustSpec";
import { type AdjustController, useAdjustTool } from "./useAdjustTool";

export const adjustTool = defineTool<AdjustController>({
	spec: adjustSpec,
	useController: useAdjustTool,
	views: { Dock: AdjustPanel, Panel: AdjustPanelView },
	canvasInput: (adjust) => adjust.canvasInput,
	reset: (adjust) => adjust.reset,
});
