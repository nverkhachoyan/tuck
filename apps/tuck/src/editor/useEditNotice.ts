import { useEffect, useState } from "react";
import type { EditorDocument } from "./document/document";
import { layerKindName } from "./layers/layer";
import { useStore } from "./store";
import { selectSelectedLayerId, selectSelectedLayers } from "./store/selectors";
import type { NoticeAction } from "./tools/toolEnv";

// A note with a second action (Refine) stays up longer: deciding on it takes more
// than reaching for Undo.
const SHOWN_MS = 5000;
const ACTION_SHOWN_MS = 20000;

type Notice = {
	// Differs from the last notice shown, whose message can be the same.
	id: number;
	message: string;
	before?: EditorDocument | null;
	after: EditorDocument | null;
	action?: NoticeAction;
	// Says what happened without changing the document, so there's nothing to undo.
	plain?: boolean;
};

export function leftOutRedactionsMessage(count: number): string {
	return count === 1 ? "Redaction left out" : `${count} redactions left out`;
}

export function includedRedactionsMessage(count: number): string {
	return count === 1 ? "Redaction included" : `${count} redactions included`;
}

export type DeleteNoticeOverride = {
	message?: string;
	action?: NoticeAction;
};

// The note goes once anything else changes the document or drops its undo step,
// since Undo would then take back another change instead.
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
	const show = (next: Omit<Notice, "id">) =>
		setNotice((last) => ({ ...next, id: (last?.id ?? 0) + 1 }));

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
	const deleted = (
		message: string,
		remove: () => void,
		action?: NoticeAction,
	) => {
		const before = useStore.getState().document;
		remove();
		const after = useStore.getState().document;
		if (after !== before) show({ message, before, after, action });
	};

	const deleteOne = (id: string) => {
		const layer = useStore
			.getState()
			.document?.layers.find((candidate) => candidate.id === id);
		if (!layer) return;
		deleted(`${layerKindName(layer)} deleted`, () => deleteLayer(id));
	};
	const deleteMany = (
		ids: readonly string[],
		override?: DeleteNoticeOverride,
	) => {
		const { document } = useStore.getState();
		if (!document || ids.length === 0) return;
		const selected = new Set(ids);
		const targets = document.layers.filter((layer) => selected.has(layer.id));
		if (targets.length === 0) return;
		const message =
			override?.message ??
			(targets.length === 1
				? `${layerKindName(targets[0])} deleted`
				: `${targets.length} layers deleted`);
		deleted(
			message,
			() => deleteLayers(targets.map((layer) => layer.id)),
			override?.action,
		);
	};

	return {
		id: notice?.id ?? 0,
		message: notice?.message ?? null,
		dismiss: () => setNotice(null),
		action: notice?.action && {
			label: notice.action.label,
			onPress: () => {
				setNotice(null);
				notice.action?.onPress();
			},
		},
		deleteLayer: deleteOne,
		deleteLayers: deleteMany,
		// These ask the store what's selected: a render may be behind it.
		deleteSelected: () =>
			deleteMany(
				selectSelectedLayers(useStore.getState()).flatMap(({ id, locked }) =>
					locked ? [] : id,
				),
			),
		deleteDrawn: () => {
			const id = selectSelectedLayerId(useStore.getState());
			if (id !== null) deleteOne(id);
		},
		deleteGroup: (id: string) => {
			const group = useStore
				.getState()
				.document?.groups?.find((candidate) => candidate.id === id);
			if (!group) return;
			deleted(`${group.name} deleted`, () => deleteLayerGroup(id));
		},
		inform: (message: string, action?: NoticeAction) =>
			show({
				message,
				after: useStore.getState().document,
				action,
				plain: true,
			}),
		// Call it once the tool has changed the document.
		notify: (message: string, action?: NoticeAction) =>
			show({ message, after: useStore.getState().document, action }),
		// A change made just before a tool opened sits before its session, where
		// Undo can't reach, so the unchanged session closes for it and reopens.
		undo: notice?.plain
			? undefined
			: () => {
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
