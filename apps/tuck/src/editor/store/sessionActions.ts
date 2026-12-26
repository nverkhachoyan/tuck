import type { EditorSet, EditorState } from "./editorSlice";
import {
	MAX_HISTORY,
	pastBefore,
	pastIn,
	snapshotOf,
	stepsByMark,
	type ToolSession,
	type ToolSessionSteps,
} from "./history";
import { selectCanRedo, selectCanUndo } from "./selectors";

export function createSessionActions(set: EditorSet, get: () => EditorState) {
	// With `absorbs`, the session starts before the last undo step, as though its tool made it.
	const beginToolSession = (
		previews = false,
		steps: ToolSessionSteps = "one",
		absorbs = false,
	) => {
		const { document, selectedLayerIds, past, future, toolSession } = get();
		if (!document || toolSession) return;
		const absorbed = absorbs ? past.at(-1) : undefined;
		const newSession: ToolSession = {
			...(absorbed ?? { document, selectedLayerIds }),
			opened: document,
			undoStop: past.at(absorbed ? -2 : -1),
			redoStop: future[0],
			previews,
			steps,
		};
		set({ toolSession: newSession }, false, "editor/beginToolSession");
	};

	// For a change a tool makes as it opens, which isn't the user's to undo.
	const startToolSessionHere = () => {
		const { document, toolSession } = get();
		if (!document || !toolSession || toolSession.opened === document) return;
		set(
			{ toolSession: { ...toolSession, opened: document } },
			false,
			"editor/startToolSessionHere",
		);
	};

	// Redo brings the canceled changes back as one step, unless they were only previewed:
	// then redo goes back to the steps from before the session.
	const cancelToolSession = () => {
		const { document, selectedLayerIds, toolSession, past, future } = get();
		if (!document || !toolSession) return;
		if (toolSession.previews) {
			const stop = toolSession.redoStop
				? future.indexOf(toolSession.redoStop)
				: -1;
			set(
				{
					...snapshotOf(toolSession),
					past: pastBefore(past, toolSession),
					future: stop === -1 ? [] : future.slice(stop),
					toolSession: null,
				},
				false,
				"editor/cancelToolSession",
			);
			return;
		}
		if (document === toolSession.document) {
			set({ toolSession: null }, false, "editor/cancelToolSession");
			return;
		}
		set(
			{
				...snapshotOf(toolSession),
				past: pastBefore(past, toolSession),
				future: [{ document, selectedLayerIds }, ...future],
				toolSession: null,
			},
			false,
			"editor/cancelToolSession",
		);
	};

	// Marks undo to the starting selection; "each" keeps each step's own.
	const commitToolSession = () => {
		const { document, selectedLayerIds, toolSession, past } = get();
		if (!document || !toolSession) return;
		if (document === toolSession.document) {
			set({ toolSession: null }, false, "editor/commitToolSession");
			return;
		}
		// Nothing changed since it opened, so an absorbed step or opening change goes too.
		if (document === toolSession.opened) {
			cancelToolSession();
			return;
		}
		const own = pastIn(past, toolSession);
		const kept =
			toolSession.steps === "one"
				? [snapshotOf(toolSession)]
				: toolSession.steps === "each"
					? own
					: stepsByMark(own, { document, selectedLayerIds }).map((step) => ({
							document: step.document,
							selectedLayerIds: toolSession.selectedLayerIds,
						}));
		set(
			{
				past: [...pastBefore(past, toolSession), ...kept].slice(-MAX_HISTORY),
				future: [],
				toolSession: null,
			},
			false,
			"editor/commitToolSession",
		);
	};

	return {
		beginToolSession,
		startToolSessionHere,
		commitToolSession,
		cancelToolSession,

		undo: () => {
			const { document, selectedLayerIds, past, future, undos } = get();
			const previous = past.at(-1);
			if (!document || !previous || !selectCanUndo(get())) return;
			set(
				{
					...previous,
					past: past.slice(0, -1),
					future: [{ document, selectedLayerIds }, ...future],
					undos: undos + 1,
				},
				false,
				"editor/undo",
			);
		},

		redo: () => {
			const { document, selectedLayerIds, past, future, undos } = get();
			const [next, ...rest] = future;
			if (!document || !next || !selectCanRedo(get())) return;
			set(
				{
					...next,
					past: [...past, { document, selectedLayerIds }],
					future: rest,
					undos: undos + 1,
				},
				false,
				"editor/redo",
			);
		},
	};
}
