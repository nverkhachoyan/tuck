import { canvasInputFor } from "./canvas/input/canvasInput";
import type { ToolStroke } from "./canvas/input/canvasTool";
import type { EditorDocument } from "./document/document";
import type { Point } from "./document/geometry";
import type { EditorModeAction, Eyedropper } from "./editorMode";
import { sampleColor } from "./render/renderDocument";
import { isCustomColor } from "./shell/ColorSwatches";
import {
	type ActiveTool,
	activeBrushSizing,
	activeCanvasInput,
	finishActiveStroke,
} from "./tools/activeTool";

export function useCanvasInput({
	document,
	activeTool,
	eyedropper,
	dispatchMode,
	onCustomColor,
}: {
	document: EditorDocument;
	activeTool: ActiveTool | null;
	eyedropper: Eyedropper | null;
	dispatchMode: (action: EditorModeAction) => void;
	onCustomColor: (color: string) => void;
}) {
	const input = canvasInputFor({
		eyedropper: eyedropper !== null,
		toolInput: activeCanvasInput(activeTool),
	});

	const pickColor = async (point: Point) => {
		const target = eyedropper;
		if (!target) return;
		const color = await sampleColor(document, point).catch(() => null);
		// Nothing is drawn there, so the eyedropper keeps waiting for a tap.
		if (!color) return;
		target.apply(color);
		if (isCustomColor(color)) onCustomColor(color);
		dispatchMode({ type: "stopEyedropper", eyedropper: target });
	};
	const finishStroke = (stroke: ToolStroke) => {
		if (stroke.type === "pickColor") void pickColor(stroke.point);
		else finishActiveStroke(activeTool, stroke);
	};

	return {
		input,
		brushSizing: eyedropper ? null : activeBrushSizing(activeTool),
		onToolStroke: finishStroke,
	};
}
