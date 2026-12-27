import { backgroundsEqual } from "../document/background";
import type { EditorDocument } from "../document/document";
import type { Layer } from "../layers/layer";

export const MAX_HISTORY = 100;

export type EditorSnapshot = {
	document: EditorDocument;
	selectedLayerIds: readonly string[];
};

// "one" squashes the session, "each" keeps every edit, "marks" groups by mark.
export type ToolSessionSteps = "one" | "each" | "marks";

// Cancel returns to `document`. Undo stops at `opened`, which is later when the session took
// over the step before it (`absorbs`) or changed the document as it opened.
export type ToolSession = EditorSnapshot & {
	opened: EditorDocument;
	undoStop: EditorSnapshot | undefined;
	redoStop: EditorSnapshot | undefined;
	previews: boolean;
	steps: ToolSessionSteps;
};

export function snapshotOf({
	document,
	selectedLayerIds,
}: EditorSnapshot): EditorSnapshot {
	return { document, selectedLayerIds };
}

export function pastIn(
	past: EditorSnapshot[],
	{ undoStop }: ToolSession,
): EditorSnapshot[] {
	return undoStop ? past.slice(past.indexOf(undoStop) + 1) : past;
}

// Empty once a long session has pushed `undoStop` out of `past`, as `indexOf` gives -1.
export function pastBefore(
	past: EditorSnapshot[],
	{ undoStop }: ToolSession,
): EditorSnapshot[] {
	return undoStop ? past.slice(0, past.indexOf(undoStop) + 1) : [];
}

/**
 * Puts an edit that finished in the background just before the open session, as
 * an undo step of its own: Cancel keeps it, and Done doesn't squash it.
 * `update` is told whether it gets one of the session's previews.
 */
export function editBeforeSession(
	{
		document,
		past,
		future,
	}: { document: EditorDocument } & Record<"past" | "future", EditorSnapshot[]>,
	toolSession: ToolSession,
	update: (document: EditorDocument, previewed: boolean) => EditorDocument,
) {
	// The session compares documents by identity, so equal ones have to stay equal.
	const updated = new Map<EditorDocument, EditorDocument>();
	const within = (held: EditorDocument) => {
		const next = updated.get(held) ?? update(held, toolSession.previews);
		updated.set(held, next);
		return next;
	};
	const stepWithin = (step: EditorSnapshot): EditorSnapshot => ({
		...step,
		document: within(step.document),
	});
	const undoStop = snapshotOf(toolSession);
	const redoStop = toolSession.redoStop
		? future.indexOf(toolSession.redoStop)
		: -1;
	return {
		document: within(document),
		past: [
			...pastBefore(past, toolSession),
			undoStop,
			...pastIn(past, toolSession).map(stepWithin),
		].slice(-MAX_HISTORY),
		// Like any edit, it drops what could be redone before it.
		future: (redoStop === -1 ? future : future.slice(0, redoStop)).map(
			stepWithin,
		),
		toolSession: {
			...toolSession,
			document: toolSession.previews
				? update(toolSession.document, false)
				: within(toolSession.document),
			opened: within(toolSession.opened),
			undoStop,
			redoStop: undefined,
		},
	};
}

// One step per run of changes to the same mark, dropping a mark that ends as it began.
// Marks come from the documents, since a tap between changes moves the selection unrecorded.
export function stepsByMark(
	steps: EditorSnapshot[],
	current: EditorSnapshot,
): EditorSnapshot[] {
	const markOf = (index: number) => {
		const after = index + 1 < steps.length ? steps[index + 1] : current;
		const changed = changedLayers(
			steps[index].document.layers,
			after.document.layers,
		);
		if (changed.length === 0) {
			return after.selectedLayerIds.length === 0
				? null
				: after.selectedLayerIds.length === 1
					? after.selectedLayerIds[0]
					: after.selectedLayerIds.join("\0");
		}
		return changed.length === 1 ? changed[0] : steps[index];
	};
	const runs: { step: EditorSnapshot; mark: ReturnType<typeof markOf> }[] = [];
	for (let i = 0; i < steps.length; i++) {
		const step = steps[i];
		const mark = markOf(i);
		const last = runs.at(-1);
		if (
			last &&
			last.mark !== mark &&
			sameDocument(last.step.document, step.document)
		) {
			runs.pop();
		}
		if (runs.at(-1)?.mark !== mark) {
			runs.push({ step, mark });
		}
	}
	const last = runs.at(-1);
	if (last && sameDocument(last.step.document, current.document)) {
		runs.pop();
	}
	return runs.map(({ step }) => step);
}

// Layer edits rebuild groups, so compare groups by JSON.
function sameDocument(a: EditorDocument, b: EditorDocument): boolean {
	return (
		a.width === b.width &&
		a.height === b.height &&
		backgroundsEqual(a.background, b.background) &&
		a.layers.length === b.layers.length &&
		a.layers.every((layer, index) => layer === b.layers[index]) &&
		JSON.stringify(a.groups ?? []) === JSON.stringify(b.groups ?? [])
	);
}

function changedLayers(
	before: readonly Layer[],
	after: readonly Layer[],
): string[] {
	const byId = new Map(before.map((layer) => [layer.id, layer]));
	const kept = new Set(after.map((layer) => layer.id));
	return [
		...after.filter((layer) => byId.get(layer.id) !== layer),
		...before.filter((layer) => !kept.has(layer.id)),
	].map((layer) => layer.id);
}
