// Option box in its group's or parent option's coordinate space.
export type ItemBox = { parent: string; x: number; width: number };

type Edges = { left: number; right: number };

// Sums each option's ancestor offsets into scrolling-row coordinates.
export function rowEdges(
	groups: Record<string, number>,
	items: Record<string, ItemBox>,
): Edges[] {
	const origin = (parent: string, depth: number): number | null => {
		if (depth > 8) return null;
		const groupX = groups[parent];
		if (groupX != null) return groupX;
		const above = items[parent];
		if (!above) return null;
		const base = origin(above.parent, depth + 1);
		return base == null ? null : base + above.x;
	};
	const edges: Edges[] = [];
	for (const item of Object.values(items)) {
		const base = origin(item.parent, 0);
		if (base == null || item.width <= 0) continue;
		const left = base + item.x;
		edges.push({ left, right: left + item.width });
	}
	return edges;
}

// Drops boxes that only hold smaller options, as a segmented control's does, so
// the fade stops at the options inside.
export function leafEdges(edges: Edges[]): Edges[] {
	return edges.filter((edge) => {
		const width = edge.right - edge.left;
		return !edges.some((other) => {
			if (other === edge) return false;
			return (
				other.left >= edge.left - 0.5 &&
				other.right <= edge.right + 0.5 &&
				other.right - other.left < width - 0.5
			);
		});
	});
}

// The left edge of the first option past `visibleRight`, or null when the row
// already ends between options.
export function fadeCut(edges: readonly Edges[], visibleRight: number) {
	let cut: number | null = null;
	for (const edge of edges) {
		if (edge.right <= visibleRight + 1) continue;
		if (cut == null || edge.left < cut) cut = edge.left;
	}
	if (cut == null || cut >= visibleRight) return null;
	return cut;
}

// The right edge of the last option cut off at `offset`, or null when the row
// already starts between options.
export function fadeCutLeft(edges: readonly Edges[], offset: number) {
	let cut: number | null = null;
	for (const edge of edges) {
		if (edge.left >= offset - 1) continue;
		if (cut == null || edge.right > cut) cut = edge.right;
	}
	if (cut == null || cut <= offset) return null;
	return cut;
}
