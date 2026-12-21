import { type EditorDocument, withLayers } from "../document/document";
import { type Box, boundingBox } from "../document/geometry";
import type { Layer } from "./layer";
import { syncMovedLayers } from "./layerEdits";

export type Alignment =
	| "left"
	| "center"
	| "right"
	| "top"
	| "middle"
	| "bottom";

export type DistributeAxis = "horizontal" | "vertical";

type Span = { id: string; min: number; max: number };

function spansOf(
	document: EditorDocument,
	ids: readonly string[],
	boxOf: (layer: Layer) => Box,
	horizontal: boolean,
): Span[] {
	const selected = new Set(ids);
	return document.layers.flatMap((layer) => {
		if (layer.locked || !selected.has(layer.id)) return [];
		const { halfWidth, halfHeight } = boundingBox(
			layer.transform,
			boxOf(layer),
		);
		const center = horizontal ? layer.transform.x : layer.transform.y;
		const half = horizontal ? halfWidth : halfHeight;
		return [{ id: layer.id, min: center - half, max: center + half }];
	});
}

function moveAlong(
	document: EditorDocument,
	offsets: ReadonlyMap<string, number>,
	horizontal: boolean,
): { document: EditorDocument; movedIds: Set<string> } {
	const movedIds = new Set<string>();
	const nextLayers = document.layers.map((layer) => {
		const offset = offsets.get(layer.id) ?? 0;
		if (Math.abs(offset) < 1e-6) return layer;
		movedIds.add(layer.id);
		const { x, y } = layer.transform;
		return {
			...layer,
			transform: horizontal
				? { ...layer.transform, x: x + offset }
				: { ...layer.transform, y: y + offset },
		};
	});
	return movedIds.size > 0
		? { document: withLayers(document, nextLayers), movedIds }
		: { document, movedIds };
}

export function alignLayers(
	document: EditorDocument,
	ids: readonly string[],
	alignment: Alignment,
	boxOf: (layer: Layer) => Box,
): EditorDocument {
	const horizontal =
		alignment === "left" || alignment === "center" || alignment === "right";
	const spans = spansOf(document, ids, boxOf, horizontal);
	if (spans.length < 2) return document;
	const min = Math.min(...spans.map((span) => span.min));
	const max = Math.max(...spans.map((span) => span.max));
	const offsets = new Map(
		spans.map((span) => {
			if (alignment === "left" || alignment === "top") {
				return [span.id, min - span.min];
			}
			if (alignment === "right" || alignment === "bottom") {
				return [span.id, max - span.max];
			}
			return [span.id, (min + max - span.min - span.max) / 2];
		}),
	);
	const moved = moveAlong(document, offsets, horizontal);
	return moved.document === document
		? document
		: syncMovedLayers(moved.document, moved.movedIds, boxOf);
}

/**
 * Spaces the unlocked layers in `ids` so the gaps between their bounds are
 * equal, keeping the first and last by center in place. Gaps may be negative.
 */
export function distributeLayers(
	document: EditorDocument,
	ids: readonly string[],
	axis: DistributeAxis,
	boxOf: (layer: Layer) => Box,
): EditorDocument {
	const horizontal = axis === "horizontal";
	const spans = spansOf(document, ids, boxOf, horizontal).sort(
		(a, b) => a.min + a.max - (b.min + b.max),
	);
	if (spans.length < 3) return document;
	const first = spans[0];
	const last = spans[spans.length - 1];
	const sizes = spans.reduce((sum, span) => sum + span.max - span.min, 0);
	const gap = (last.max - first.min - sizes) / (spans.length - 1);
	const offsets = new Map<string, number>();
	let cursor = first.max + gap;
	for (const span of spans.slice(1, -1)) {
		offsets.set(span.id, cursor - span.min);
		cursor += span.max - span.min + gap;
	}
	const moved = moveAlong(document, offsets, horizontal);
	return moved.document === document
		? document
		: syncMovedLayers(moved.document, moved.movedIds, boxOf);
}
