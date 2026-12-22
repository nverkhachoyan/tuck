import { useState } from "react";
import type { CanvasInput } from "../../canvas/input/canvasInput";
import type { EditorDocument } from "../../document/document";
import type { ToolEnv } from "../toolEnv";
import { useCanvasControls } from "./useCanvasControls";

const VIEW: CanvasInput = { type: "view" };

/** The phone's Canvas tool. The wide editor has its Canvas section instead. */
export function useCanvasTool({ document }: Pick<ToolEnv, "document">) {
	const [restyling, setRestyling] = useState<EditorDocument | null>(null);
	const controls = useCanvasControls(document, setRestyling);
	return { controls, restyling, canvasInput: VIEW };
}
