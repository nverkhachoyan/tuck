import { useReducer } from "react";
import {
	type EditorModeAction,
	type EditorModeState,
	editorModeReducer,
	initialEditorMode,
	type ModeTargets,
	settle,
} from "./editorMode";
import type { ToolId, ToolSpecs } from "./tools/toolSpec";

/**
 * The editor's mode (see `EditorModeState`) for the tools in `specs`, which
 * must not change while it's mounted, settled against `targets` and armed
 * with `resting` as it renders. What's settled is kept, not only shown: a
 * tool or picker whose target went away stays closed if the target comes back.
 */
export function useEditorMode(
	targets: ModeTargets,
	specs: ToolSpecs,
	resting: ToolId | null,
) {
	const [state, dispatch] = useReducer(
		(current: EditorModeState, action: EditorModeAction) =>
			editorModeReducer(current, action, specs),
		initialEditorMode,
	);
	const rested =
		state.resting === resting
			? state
			: editorModeReducer(state, { type: "setResting", tool: resting }, specs);
	if (rested !== state) dispatch({ type: "setResting", tool: resting });
	const settled = settle(rested, targets, specs);
	if (settled !== rested) dispatch({ type: "settle", targets });
	return [settled, dispatch] as const;
}
