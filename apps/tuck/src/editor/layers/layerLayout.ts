import { type EditorDocument, withLayers } from "../document/document";
import {
	documentFraming,
	framingAnchor,
	reframeDocument,
} from "../document/framing";
import {
	type Box,
	boundingBox,
	type Size,
	shortSide,
} from "../document/geometry";
import { clampCanvasSide, MIN_CANVAS_SIDE } from "../document/values";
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

export type TidyLayout = "row" | "column" | "grid";

export type TidyOptions = {
	layout: TidyLayout;
	gap: number;
	columns: number | null;
};

export const MAX_TIDY_GAP_SHARE = 0.25;

export function defaultTidyGap(canvas: Size): number {
	return Math.round(shortSide(canvas) * 0.03);
}

type TidyMember = {
	id: string;
	index: number;
	cx: number;
	cy: number;
	left: number;
	top: number;
	width: number;
	height: number;
};

function median(values: readonly number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	const n = sorted.length;
	return n % 2 === 1
		? sorted[(n - 1) / 2]
		: (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
}

function tidyColumns(
	layout: TidyLayout,
	count: number,
	requested: number | null,
): number {
	if (layout === "row") return count;
	if (layout === "column") return 1;
	if (requested === null) return Math.ceil(Math.sqrt(count));
	return Math.max(1, Math.min(count, Math.round(requested)));
}

/**
 * Places the unlocked layers in `ids` into a row, column, or grid, keeping the
 * selection's top-left anchor in place and centering members in equal-sized cells.
 */
export function tidyLayers(
	document: EditorDocument,
	ids: readonly string[],
	options: TidyOptions,
	boxOf: (layer: Layer) => Box,
): EditorDocument {
	const selected = new Set(ids);
	const members: TidyMember[] = [];
	document.layers.forEach((layer, index) => {
		if (layer.locked || !selected.has(layer.id)) return;
		const { halfWidth, halfHeight } = boundingBox(
			layer.transform,
			boxOf(layer),
		);
		members.push({
			id: layer.id,
			index,
			cx: layer.transform.x,
			cy: layer.transform.y,
			left: layer.transform.x - halfWidth,
			top: layer.transform.y - halfHeight,
			width: halfWidth * 2,
			height: halfHeight * 2,
		});
	});
	if (members.length < 2) return document;

	const originX = Math.min(...members.map((member) => member.left));
	const originY = Math.min(...members.map((member) => member.top));
	const maxGap = shortSide(document) * MAX_TIDY_GAP_SHARE;
	const gap = Math.max(
		0,
		Math.min(maxGap, Number.isFinite(options.gap) ? options.gap : 0),
	);

	const band = median(members.map((member) => member.height)) / 2;
	const byY = [...members].sort(
		(a, b) => a.cy - b.cy || a.cx - b.cx || a.index - b.index,
	);
	const rows: TidyMember[][] = [];
	let rowY = byY[0].cy;
	let currentRow: TidyMember[] = [byY[0]];
	for (const member of byY.slice(1)) {
		if (Math.abs(member.cy - rowY) <= band) {
			currentRow.push(member);
		} else {
			rows.push(currentRow);
			currentRow = [member];
			rowY = member.cy;
		}
	}
	rows.push(currentRow);
	const ordered = rows.flatMap((row) =>
		[...row].sort((a, b) => a.cx - b.cx || a.index - b.index),
	);

	const cols = tidyColumns(options.layout, ordered.length, options.columns);
	const rowCount = Math.ceil(ordered.length / cols);
	const colWidths = Array.from({ length: cols }, () => 0);
	const rowHeights = Array.from({ length: rowCount }, () => 0);
	ordered.forEach((member, i) => {
		const r = Math.floor(i / cols);
		const c = i % cols;
		colWidths[c] = Math.max(colWidths[c], member.width);
		rowHeights[r] = Math.max(rowHeights[r], member.height);
	});
	const colX = Array.from({ length: cols }, () => 0);
	const rowTop = Array.from({ length: rowCount }, () => 0);
	for (let c = 0; c < cols; c++) {
		colX[c] = c === 0 ? originX : colX[c - 1] + colWidths[c - 1] + gap;
	}
	for (let r = 0; r < rowCount; r++) {
		rowTop[r] = r === 0 ? originY : rowTop[r - 1] + rowHeights[r - 1] + gap;
	}

	const offsets = new Map<string, { dx: number; dy: number }>();
	ordered.forEach((member, i) => {
		const r = Math.floor(i / cols);
		const c = i % cols;
		const targetX = colX[c] + colWidths[c] / 2;
		const targetY = rowTop[r] + rowHeights[r] / 2;
		offsets.set(member.id, {
			dx: targetX - member.cx,
			dy: targetY - member.cy,
		});
	});

	const movedIds = new Set<string>();
	const nextLayers = document.layers.map((layer) => {
		const offset = offsets.get(layer.id);
		if (!offset) return layer;
		if (Math.abs(offset.dx) < 1e-6 && Math.abs(offset.dy) < 1e-6) {
			return layer;
		}
		movedIds.add(layer.id);
		return {
			...layer,
			transform: {
				...layer.transform,
				x: layer.transform.x + offset.dx,
				y: layer.transform.y + offset.dy,
			},
		};
	});
	if (movedIds.size === 0) return document;
	return syncMovedLayers(withLayers(document, nextLayers), movedIds, boxOf);
}

/**
 * Resizes the canvas to the visible layers plus whole-pixel padding, keeping the
 * content centered. No-op when a locked framing anchor exists.
 */
export function fitCanvasToLayers(
	document: EditorDocument,
	padding: number,
	boxOf: (layer: Layer) => Box,
): EditorDocument {
	if (framingAnchor(document).layer !== null) return document;
	const visible = document.layers.filter((layer) => !layer.hidden);
	if (visible.length === 0) return document;
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const layer of visible) {
		const { halfWidth, halfHeight } = boundingBox(
			layer.transform,
			boxOf(layer),
		);
		minX = Math.min(minX, layer.transform.x - halfWidth);
		maxX = Math.max(maxX, layer.transform.x + halfWidth);
		minY = Math.min(minY, layer.transform.y - halfHeight);
		maxY = Math.max(maxY, layer.transform.y + halfHeight);
	}
	const pad = Math.max(0, Number.isFinite(padding) ? Math.round(padding) : 0);
	const left = Math.floor(minX) - pad;
	const top = Math.floor(minY) - pad;
	const right = Math.ceil(maxX) + pad;
	const bottom = Math.ceil(maxY) + pad;
	const rawWidth = Math.max(MIN_CANVAS_SIDE, right - left);
	const rawHeight = Math.max(MIN_CANVAS_SIDE, bottom - top);
	const width = Math.round(
		clampCanvasSide(rawWidth, document.width, rawHeight),
	);
	const height = Math.round(clampCanvasSide(rawHeight, document.height, width));
	const dx = Math.round((width - (right - left)) / 2) - left;
	const dy = Math.round((height - (bottom - top)) / 2) - top;
	if (
		width === document.width &&
		height === document.height &&
		Math.abs(dx) < 1e-6 &&
		Math.abs(dy) < 1e-6
	) {
		return document;
	}
	const framing = documentFraming(document);
	return reframeDocument(
		document,
		{
			...framing,
			width,
			height,
			transform: {
				...framing.transform,
				x: framing.transform.x + dx,
				y: framing.transform.y + dy,
			},
		},
		false,
	);
}
