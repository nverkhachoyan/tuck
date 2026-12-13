import { canFillHoles } from "../../detection/subjectDetection";
import { defineTool } from "../defineTool";
import { FillBar, FillPanel } from "./FillPanel";
import { fillSpec } from "./fillSpec";
import { type FillController, useFillTool } from "./useFillTool";

export const fillTool = defineTool<FillController>({
	spec: fillSpec,
	useController: useFillTool,
	views: { Dock: FillPanel, Bar: FillBar },
	available: () => canFillHoles(),
	canvasInput: (fill) => fill.canvasInput,
	finishStroke: (fill, stroke) => fill.finishStroke(stroke),
	stepSize: (fill, step) => fill.stepSize(step),
	announcement: (fill) => fill.news,
	busy: (fill) => fill.filling,
	busyNotice: (fill) =>
		fill.filling
			? {
					message: "Filling…",
					detail: "This can take a moment the first time.",
					delayMs: 200,
				}
			: null,
});
