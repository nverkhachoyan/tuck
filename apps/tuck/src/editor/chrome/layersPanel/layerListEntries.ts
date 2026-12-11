import { contrastRatio } from "../../../ui/color/color.ts";
import type { LayerGroup } from "../../document/document.ts";
import type { DrawingLayer, PenTip } from "../../layers/drawing/drawing.ts";
import type { Layer } from "../../layers/layer.ts";
import { swatchName } from "../../shell/swatches.ts";

// Not Pen's own names for its tips ("Highlighter"), since the panel can't import
// a tool.
const MARK_KINDS: Record<PenTip | "pen", string> = {
	pen: "pen",
	marker: "highlight",
	ink: "marker",
	neon: "neon",
};

// "Red pen", or just "Pen" for a color that isn't a swatch. "Drawing" when the
// strokes differ, as in a drawing saved before marks, or there are none.
export function markName(layer: DrawingLayer): string {
	let tip: PenTip | "pen" | null = null;
	let color: string | null = null;
	for (const stroke of layer.strokes) {
		if (stroke.type !== "pen") continue;
		const strokeTip = stroke.tip ?? "pen";
		const strokeColor = stroke.color.toUpperCase();
		if (tip === null) {
			tip = strokeTip;
			color = strokeColor;
		} else if (tip !== strokeTip || color !== strokeColor) {
			return "Drawing";
		}
	}
	if (tip === null || color === null) return "Drawing";
	const kind = MARK_KINDS[tip];
	const swatch = swatchName(color);
	return swatch
		? `${swatch} ${kind}`
		: `${kind[0].toUpperCase()}${kind.slice(1)}`;
}

// The tile a mark's pen colors stand out from most, judged by the faintest of
// them, so black ink doesn't sit on a dark tile.
export function markTile(
	layer: DrawingLayer,
	tiles: readonly string[],
): string {
	let best = tiles[0];
	let bestContrast = -1;
	for (const tile of tiles) {
		let faintest = Number.POSITIVE_INFINITY;
		for (const stroke of layer.strokes) {
			if (stroke.type === "pen") {
				faintest = Math.min(faintest, contrastRatio(stroke.color, tile));
			}
		}
		if (faintest > bestContrast) {
			best = tile;
			bestContrast = faintest;
		}
	}
	return best;
}

type LayerListEntry =
	| { type: "layer"; layer: Layer }
	| { type: "group"; group: LayerGroup; layers: Layer[] };

// Rows top first, a group's where its topmost layer is. A group lists only the
// layers the document still has.
export function layerListEntries(
	layers: readonly Layer[],
	groups: readonly LayerGroup[],
): LayerListEntry[] {
	const groupsByLayer = new Map<string, LayerGroup>();
	for (const group of groups) {
		for (const id of group.layerIds) groupsByLayer.set(id, group);
	}
	const topFirst = layers.slice().reverse();
	const shown = new Set<string>();
	const entries: LayerListEntry[] = [];
	for (const layer of topFirst) {
		const group = groupsByLayer.get(layer.id);
		if (!group) {
			entries.push({ type: "layer", layer });
		} else if (!shown.has(group.id)) {
			shown.add(group.id);
			entries.push({
				type: "group",
				group,
				layers: topFirst.filter((candidate) =>
					group.layerIds.includes(candidate.id),
				),
			});
		}
	}
	return entries;
}

// The layers Shift-clicking a row selects, from the anchor row to it, where a
// group's row stands for several layers. An anchor no longer selected gives way
// to the topmost selected layer.
export function layerRange(
	layers: readonly Layer[],
	groups: readonly LayerGroup[],
	selectedIds: readonly string[],
	anchorIds: readonly string[],
	targetIds: readonly string[],
): { anchorIds: readonly string[]; layerIds: string[] } {
	const rows = layerListEntries(layers, groups).flatMap((entry) =>
		entry.type === "layer" ? [entry.layer] : entry.layers,
	);
	const selected = rows
		.map((layer) => layer.id)
		.filter((id) => selectedIds.includes(id));
	let anchor: readonly string[] = selected.filter((id) =>
		anchorIds.includes(id),
	);
	if (anchor.length === 0) anchor = selected.slice(0, 1);
	if (anchor.length === 0) anchor = targetIds;
	const ends = [...anchor, ...targetIds].map((id) =>
		rows.findIndex((layer) => layer.id === id),
	);
	return {
		anchorIds: anchor,
		layerIds: rows
			.slice(Math.min(...ends), Math.max(...ends) + 1)
			.filter((layer) => !layer.hidden && !layer.locked)
			.map((layer) => layer.id),
	};
}
