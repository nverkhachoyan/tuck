import { defineTool } from "../defineTool";
import { AdjustPanel, AdjustSliders } from "./AdjustPanel";
import { adjustSpec } from "./adjustSpec";
import { type AdjustController, useAdjustTool } from "./useAdjustTool";

export const adjustTool = defineTool<AdjustController>({
	spec: adjustSpec,
	useController: useAdjustTool,
	views: { Dock: AdjustPanel, Panel: AdjustSliders },
	canvasInput: (adjust) => adjust.canvasInput,
	reset: (adjust) => adjust.reset,
	properties: {
		title: adjustSpec.label,
		owns: (layer) => layer.type === "image",
		View: AdjustSliders,
		reset: (adjust) => adjust.reset,
		reveal: (adjust) => adjust.reveal(),
	},
	adjusting: (adjust) => adjust.adjusting,
});
