import type { EditorDocument } from "../document/document.ts";
import type { Layer } from "../layers/layer.ts";

export const MAX_HISTORY = 100;

export type EditorSnapshot = {
	document: EditorDocument;
	selectedLayerIds: readonly string[];
};

// "one" squashes the session, "each" keeps every edit, "marks" groups by mark.
export type ToolSessionSteps = "one" | "each" | "marks";

// Undo stops at opened (open-time doc, or past an absorbed/setup edit) and redo at redoStop.
// Previews hide uncommitted changes from selectAppDocument until commit.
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

// Steps after undoStop, or all of past if undoStop was evicted.
export function pastIn(
	past: EditorSnapshot[],
	{ undoStop }: ToolSession,
): EditorSnapshot[] {
	return undoStop ? past.slice(past.indexOf(undoStop) + 1) : past;
}

// Steps up to and including undoStop, or empty if undoStop was evicted.
export function pastBefore(
	past: EditorSnapshot[],
	{ undoStop }: ToolSession,
): EditorSnapshot[] {
	return undoStop ? past.slice(0, past.indexOf(undoStop) + 1) : [];
}

// Keeps one snapshot per consecutive run of edits to the same mark (added/changed/removed layer).
// Multi-layer edits stay isolated; layer-unchanged edits fall back to selection; reverted marks drop.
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
		a.background === b.background &&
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
