import type { EditorSet, EditorState } from "./editorSlice.ts";
import {
	MAX_HISTORY,
	pastBefore,
	pastIn,
	snapshotOf,
	stepsByMark,
	type ToolSession,
	type ToolSessionSteps,
} from "./history.ts";
import { selectCanRedo, selectCanUndo } from "./selectors.ts";

export function createSessionActions(set: EditorSet, get: () => EditorState) {
	// With absorbs, start before the last undo step so this session owns both.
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

	// Advance opened past an automatic setup edit so undo stops here.
	const startToolSessionHere = () => {
		const { document, toolSession } = get();
		if (!document || !toolSession || toolSession.opened === document) return;
		set(
			{ toolSession: { ...toolSession, opened: document } },
			false,
			"editor/startToolSessionHere",
		);
	};

	// A previewing cancel drops session work and restores prior redo; otherwise redo restores it as one step.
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
			const { document, selectedLayerIds, past, future } = get();
			const previous = past.at(-1);
			if (!document || !previous || !selectCanUndo(get())) return;
			set(
				{
					...previous,
					past: past.slice(0, -1),
					future: [{ document, selectedLayerIds }, ...future],
				},
				false,
				"editor/undo",
			);
		},

		redo: () => {
			const { document, selectedLayerIds, past, future } = get();
			const [next, ...rest] = future;
			if (!document || !next || !selectCanRedo(get())) return;
			set(
				{
					...next,
					past: [...past, { document, selectedLayerIds }],
					future: rest,
				},
				false,
				"editor/redo",
			);
		},
	};
}
