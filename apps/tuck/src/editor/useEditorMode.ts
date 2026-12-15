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
 * armed with `resting` as it renders. What's settled is kept, not only shown:
 * a tool or picker whose target went away stays closed if the target comes back.
 */
export function useEditorMode(targets: ModeTargets, resting: ToolId | null) {
	const [state, dispatch] = useReducer(editorModeReducer, initialEditorMode);
	const rested =
		state.resting === resting
			? state
			: editorModeReducer(state, { type: "setResting", tool: resting });
	if (rested !== state) dispatch({ type: "setResting", tool: resting });
	const settled = settle(rested, targets);
	if (settled !== rested) dispatch({ type: "settle", targets });
	return [settled, dispatch] as const;
}
