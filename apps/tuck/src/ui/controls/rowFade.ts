// Option box in its group's or parent option's coordinate space.
export type ItemBox = { parent: string; x: number; width: number };

export type Edges = { left: number; right: number };

// The strip a chevron takes from each end of the row that has more past it.
export const CHEVRON_WIDTH = 24;

export type RowView = { offset: number; width: number; contentWidth: number };

// `start` and `end` bound the part of the row clear of its chevrons.
export type RowWindow = {
	before: boolean;
	after: boolean;
	start: number;
	end: number;
};

// Sums each option's ancestor offsets into scrolling-row coordinates.
export function rowEdges(
	groups: Record<string, number>,
	items: Record<string, ItemBox>,
): Edges[] {
	return [...optionEdges(groups, items).values()];
}

export function optionEdges(
	groups: Record<string, number>,
	items: Record<string, ItemBox>,
): Map<string, Edges> {
	const origin = (parent: string, depth: number): number | null => {
		if (depth > 8) return null;
		const groupX = groups[parent];
		if (groupX != null) return groupX;
		const above = items[parent];
		if (!above) return null;
		const base = origin(above.parent, depth + 1);
		return base == null ? null : base + above.x;
	};
	const edges = new Map<string, Edges>();
	for (const [id, item] of Object.entries(items)) {
		const base = origin(item.parent, 0);
		if (base == null || item.width <= 0) continue;
		const left = base + item.x;
		edges.set(id, { left, right: left + item.width });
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

// Padding past the last option isn't more: a chevron there would cover an
// option that's already in view.
export function rowWindow(
	leaves: readonly Edges[],
	{ offset, width, contentWidth }: RowView,
): RowWindow {
	const unmeasured = leaves.length === 0;
	const past = contentWidth - offset - width;
	const before =
		offset > 1 &&
		(unmeasured ||
			offset > CHEVRON_WIDTH ||
			leaves.some((edge) => edge.left < offset - 1));
	const after =
		width > 0 &&
		past > 1 &&
		(unmeasured ||
			past > CHEVRON_WIDTH ||
			leaves.some((edge) => edge.right > offset + width + 1));
	return {
		before,
		after,
		start: before ? offset + CHEVRON_WIDTH : offset,
		end: offset + width - (after ? CHEVRON_WIDTH : 0),
	};
}

// Covering an option that fills the whole view would leave it never seen.
function fills(edge: Edges, start: number, end: number) {
	return edge.left <= start + 0.5 && edge.right >= end - 0.5;
}

export function isCovered(
	edge: Edges,
	{ before, after, start, end }: RowWindow,
) {
	if (fills(edge, start, end)) return false;
	return (after && edge.right > end + 1) || (before && edge.left < start - 1);
}

// The left edge of the first option past `visibleRight`, or null when the row
// already ends between options.
export function fadeCut(
	edges: readonly Edges[],
	visibleRight: number,
	visibleLeft = Number.NEGATIVE_INFINITY,
) {
	let cut: number | null = null;
	for (const edge of edges) {
		if (edge.right <= visibleRight + 1) continue;
		if (fills(edge, visibleLeft, visibleRight)) continue;
		if (cut == null || edge.left < cut) cut = edge.left;
	}
	if (cut == null || cut >= visibleRight) return null;
	return cut;
}

// The right edge of the last option cut off at `offset`, or null when the row
// already starts between options.
export function fadeCutLeft(
	edges: readonly Edges[],
	offset: number,
	visibleRight = Number.POSITIVE_INFINITY,
) {
	let cut: number | null = null;
	for (const edge of edges) {
		if (edge.left >= offset - 1) continue;
		if (fills(edge, offset, visibleRight)) continue;
		if (cut == null || edge.right > cut) cut = edge.right;
	}
	if (cut == null || cut <= offset) return null;
	return cut;
}

function clampOffset(offset: number, { width, contentWidth }: RowView) {
	return Math.max(0, Math.min(offset, contentWidth - width));
}

// Where to scroll, as little as it takes, to put `edge` clear of the chevrons,
// or null to stay. One wider than the space between them lines up with its start.
export function scrollTarget(
	edge: Edges,
	leaves: readonly Edges[],
	view: RowView,
): number | null {
	const { start, end } = rowWindow(leaves, view);
	if (edge.left >= start - 0.5 && edge.right <= end + 0.5) return null;
	const space = view.width - 2 * CHEVRON_WIDTH;
	const fromStart = edge.left < start || edge.right - edge.left > space;
	const target = clampOffset(
		fromStart
			? edge.left - CHEVRON_WIDTH
			: edge.right - view.width + CHEVRON_WIDTH,
		view,
	);
	return Math.abs(target - view.offset) < 0.5 ? null : target;
}

// Where a chevron press scrolls: to the nearest hidden option at its end, or
// along by a screenful when there's none, or the row is already at its start.
export function chevronTarget(
	leaves: readonly Edges[],
	view: RowView,
	side: "start" | "end",
): number {
	const { start, end } = rowWindow(leaves, view);
	const forward = side === "end";
	let next: Edges | null = null;
	for (const edge of leaves) {
		if (forward ? edge.right <= end + 1 : edge.left >= start - 1) continue;
		if (!next || (forward ? edge.left < next.left : edge.right > next.right)) {
			next = edge;
		}
	}
	const target = next && scrollTarget(next, leaves, view);
	if (target != null && (forward ? target > view.offset : target < view.offset))
		return target;
	const page = view.width - 2 * CHEVRON_WIDTH;
	return clampOffset(view.offset + (forward ? page : -page), view);
}
