import { defineTool } from "../defineTool";
import { CropCanvas } from "./CropCanvas";
import { CropControls, CropDock } from "./CropDock";
import { CropPanel } from "./CropPanel";
import { cropSpec } from "./cropSpec";
import { type CropController, useCropTool } from "./useCropTool";

export const cropTool = defineTool<CropController>({
	spec: cropSpec,
	useController: useCropTool,
	views: {
		Dock: CropDock,
		Panel: CropPanel,
		Stage: CropCanvas,
		Controls: CropControls,
	},
	done: (crop) => crop.done(),
	reset: (crop) => (crop.changed ? crop.reset : undefined),
});
