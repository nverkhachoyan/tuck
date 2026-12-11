import { defineTool } from "../defineTool";
import { CropBar } from "./CropBar";
import { CropCanvas } from "./CropCanvas";
import { CropControls, CropDock } from "./CropDock";
import { cropSpec } from "./cropSpec";
import { type CropController, useCropTool } from "./useCropTool";

export const cropTool = defineTool<CropController>({
	spec: cropSpec,
	useController: useCropTool,
	views: {
		Dock: CropDock,
		Bar: CropBar,
		Stage: CropCanvas,
		Controls: CropControls,
	},
	done: (crop) => crop.done(),
	reset: (crop) => (crop.changed ? crop.reset : undefined),
});
