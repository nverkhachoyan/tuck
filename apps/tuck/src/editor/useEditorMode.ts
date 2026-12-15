import { useReducer } from "react";
import {
	editorModeReducer,
	initialEditorMode,
	type ModeTargets,
	settle,
} from "./editorMode";
import type { ToolId } from "./tools/toolSpec";

/**
 * The editor's mode (see `EditorModeState`), settled against `targets` and
 * armed with `defaultTool` as it renders. What's settled is kept, not only shown:
 * a tool or picker whose target went away stays closed if the target comes back.
 */
export function useEditorMode(
	targets: ModeTargets,
	defaultTool: ToolId | null,
) {
	const [state, dispatch] = useReducer(editorModeReducer, initialEditorMode);
	const synced =
		state.defaultTool === defaultTool
			? state
			: editorModeReducer(state, {
					type: "setDefaultTool",
					tool: defaultTool,
				});
	if (synced !== state) dispatch({ type: "setDefaultTool", tool: defaultTool });
	const settled = settle(synced, targets);
	if (settled !== synced) dispatch({ type: "settle", targets });
	return [settled, dispatch] as const;
}
