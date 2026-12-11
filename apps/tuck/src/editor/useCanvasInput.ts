import { canvasInputFor } from "./canvas/input/canvasInput";
import type { ToolStroke } from "./canvas/input/canvasTool";
import type { EditorDocument } from "./document/document";
import type { Point } from "./document/geometry";
import type { EditorModeAction, Eyedropper } from "./editorMode";
import { sampleColor } from "./render/renderDocument";
import { isCustomColor } from "./shell/ColorSwatches";
import type { ToolControllers } from "./tools/defineTool";
import type { ToolId } from "./tools/toolSpec";

export function useCanvasInput({
	document,
	tool,
	controllers,
	eyedropper,
	dispatchMode,
	onCustomColor,
}: {
	document: EditorDocument;
	tool: ToolId | null;
	controllers: ToolControllers;
	eyedropper: Eyedropper | null;
	dispatchMode: (action: EditorModeAction) => void;
	onCustomColor: (color: string) => void;
}) {
	const open = tool ? controllers[tool] : null;
	const input = canvasInputFor({
		eyedropper: eyedropper !== null,
		toolInput: open?.definition.canvasInput?.(open.controller) ?? null,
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
		else open?.definition.finishStroke?.(open.controller, stroke);
	};

	return { input, onToolStroke: finishStroke };
}
