/** Toggle one project id in a selection, updating the range anchor. */
export function toggleProjectSelection(
	selectedIds: readonly string[],
	id: string,
): { selectedIds: string[]; anchorId: string } {
	const has = selectedIds.includes(id);
	return {
		selectedIds: has
			? selectedIds.filter((existing) => existing !== id)
			: [...selectedIds, id],
		anchorId: id,
	};
}

/**
 * Select the contiguous slice between `anchorId` and `targetId` in `orderedIds`.
 * When `additive` is true, existing selections outside the slice are kept.
 */
export function selectProjectRange(
	orderedIds: readonly string[],
	selectedIds: readonly string[],
	anchorId: string | null,
	targetId: string,
	additive = false,
): { selectedIds: string[]; anchorId: string } {
	const targetIndex = orderedIds.indexOf(targetId);
	if (targetIndex === -1) {
		return { selectedIds: [...selectedIds], anchorId: anchorId ?? targetId };
	}
	const anchor =
		anchorId && orderedIds.includes(anchorId) ? anchorId : targetId;
	const anchorIndex = orderedIds.indexOf(anchor);
	const from = Math.min(anchorIndex, targetIndex);
	const to = Math.max(anchorIndex, targetIndex);
	const slice = orderedIds.slice(from, to + 1);
	if (!additive) {
		return { selectedIds: slice, anchorId: anchor };
	}
	const seen = new Set(selectedIds);
	const merged = [...selectedIds];
	for (const id of slice) {
		if (!seen.has(id)) {
			seen.add(id);
			merged.push(id);
		}
	}
	return { selectedIds: merged, anchorId: anchor };
}

/** Drop ids that are no longer in the project library. */
export function pruneSelectedProjects(
	selectedIds: readonly string[],
	validIds: readonly string[],
): string[] {
	if (selectedIds.length === 0) return [];
	const valid = new Set(validIds);
	return selectedIds.filter((id) => valid.has(id));
}

export function allShownSelected(
	selectedIds: readonly string[],
	shownIds: readonly string[],
): boolean {
	if (shownIds.length === 0) return false;
	const chosen = new Set(selectedIds);
	return shownIds.every((id) => chosen.has(id));
}
