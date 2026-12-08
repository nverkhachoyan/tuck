import { useEffect, useState } from "react";
import { layerKindName } from "./chrome/layersPanel/LayerThumbnail";
import type { EditorDocument } from "./document/document";
import { useStore } from "./store";
import type { NoticeAction } from "./tools/defineTool";

// Long enough to read it and reach Undo, short enough not to linger. A
// note with a second action (Refine) stays up longer: deciding on it takes
// more than reaching for Undo.
const SHOWN_MS = 5000;
const ACTION_SHOWN_MS = 20000;

type Notice = {
	message: string;
	before?: EditorDocument | null;
	after: EditorDocument | null;
	action?: NoticeAction;
};

/**
 * Deleting a layer or a group of layers, and what a tool notifies (Find's
 * redaction), say so, with Undo, and the tool's own `action` if it gives one.
 * The note goes once anything else changes the document or drops the deletion's
 * undo step (as finishing a tool does when a mark was drawn and deleted in one
 * run), since Undo would then take back another change instead, after a few
 * seconds, or once its action is pressed. A note with a second action (Refine)
 * stays up longer, since deciding on it takes more than reaching for Undo.
 */
export function useEditNotice(document: EditorDocument) {
	const {
		undo,
		deleteLayer,
		deleteLayers,
		deleteLayerGroup,
		beginToolSession,
		commitToolSession,
	} = useStore((state) => state.actions);
	const previous = useStore((state) => state.past.at(-1)?.document ?? null);
	const [notice, setNotice] = useState<Notice | null>(null);

	useEffect(() => {
		if (!notice) return;
		if (
			document !== notice.after ||
			(notice.before !== undefined && previous !== notice.before)
		) {
			setNotice(null);
		}
	}, [document, previous, notice]);

	useEffect(() => {
		if (!notice) return;
		const timer = setTimeout(
			() => setNotice(null),
			notice.action ? ACTION_SHOWN_MS : SHOWN_MS,
		);
		return () => clearTimeout(timer);
	}, [notice]);

	// Runs `remove`, then shows `message` if it changed the document.
	const deleted = (message: string, remove: () => void) => {
		const before = useStore.getState().document;
		remove();
		const after = useStore.getState().document;
		if (after !== before) setNotice({ message, before, after });
	};

	return {
		message: notice?.message ?? null,
		// Sends the note away without taking anything back.
		dismiss: () => setNotice(null),
		action: notice?.action && {
			label: notice.action.label,
			onPress: () => {
				setNotice(null);
				notice.action?.onPress();
			},
		},
		deleteLayer: (id: string) => {
			const layer = document.layers.find((candidate) => candidate.id === id);
			if (!layer) return;
			deleted(`${layerKindName(layer)} deleted`, () => deleteLayer(id));
		},
		deleteLayers: (ids: readonly string[]) => {
			if (ids.length === 0) return;
			const selected = new Set(ids);
			const targets = document.layers.filter((layer) => selected.has(layer.id));
			if (targets.length === 0) return;
			const message =
				targets.length === 1
					? `${layerKindName(targets[0])} deleted`
					: `${targets.length} layers deleted`;
			deleted(message, () => deleteLayers(targets.map((layer) => layer.id)));
		},
		deleteGroup: (id: string) => {
			const group = document.groups?.find((candidate) => candidate.id === id);
			if (!group) return;
			deleted(`${group.name} deleted`, () => deleteLayerGroup(id));
		},
		// Shows `message`, once a tool has changed the document.
		notify: (message: string, action?: NoticeAction) =>
			setNotice({ message, after: useStore.getState().document, action }),
		// A change made just before a tool opened (Find's redaction, as Redact
		// opens) sits before the new session's start, where Undo doesn't
		// reach. The session has no changes of its own while the note shows,
		// so it's closed for the Undo and opened again.
		undo: () => {
			const { toolSession, document: current } = useStore.getState();
			if (toolSession && toolSession.document === current) {
				commitToolSession();
				undo();
				beginToolSession(toolSession.previews, toolSession.steps);
			} else {
				undo();
			}
			setNotice(null);
		},
	};
}
