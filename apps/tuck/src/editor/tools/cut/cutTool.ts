import { defineTool } from "../defineTool";
import { CutBar } from "./CutBar";
import { CutOptions, CutPanel, TapModifierPill } from "./CutPanel";
import { CutProperties, CutResults } from "./CutProperties";
import { cutSpec } from "./cutSpec";
import { type CutController, useCutTool } from "./useCutTool";

export const cutTool = defineTool<CutController>({
	spec: cutSpec,
	useController: useCutTool,
	views: {
		Dock: CutPanel,
		Bar: CutBar,
		Tray: CutOptions,
		Results: TapModifierPill,
		Panel: CutResults,
	},
	started: (cut, image) => cut.start(image),
	canvasInput: (cut) => cut.canvasInput,
	finishStroke: (cut, stroke) => cut.finishStroke(stroke),
	doneLabel: (cut) => cut.doneLabel,
	doneVariant: (cut) => (cut.canCommit ? cut.doneVariant : undefined),
	done: (cut) => cut.commit(),
	reset: (cut) => cut.reset,
	announcement: (cut) => cut.news,
	busyNotice: (cut) => cut.busyNotice,
	stepSize: (cut, step) => cut.stepSize(step),
	properties: {
		title: "Cutout",
		owns: (layer) => layer.type === "image" && !layer.sticker,
		View: CutProperties,
	},
});
