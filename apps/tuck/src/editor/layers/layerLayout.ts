import { type EditorDocument, withLayers } from "../document/document";
import {
	documentFraming,
	framingAnchor,
	reframeDocument,
} from "../document/framing";
import {
	type Box,
	boundingBox,
	boxCorners,
	groupBounds,
	liesOver,
	type Size,
	shortSide,
	type Transform,
} from "../document/geometry";
import { clampCanvasSide, MIN_CANVAS_SIDE } from "../document/values";
import type { Layer } from "./layer";
import { syncMovedLayers, withWholeGroups } from "./layerEdits";
import { isLine } from "./shape/shape";

export type Alignment =
	| "left"
	| "center"
	| "right"
	| "top"
	| "middle"
	| "bottom";

export type DistributeAxis = "horizontal" | "vertical";

type LayoutItem = {
	ids: readonly string[];
	index: number;
	cx: number;
	cy: number;
	halfWidth: number;
	halfHeight: number;
};

type Offset = { dx: number; dy: number };

/**
 * What a layout of `ids` moves, each as one, bottom to top. A redaction goes
 * with every layer it lies over, so nothing is uncovered, and a line with the
 * layer it's attached to. Neither counts toward the item's size. A line between
 * two items is in neither, since its ends follow them, and a redaction over only
 * locked layers stays with them.
 */
function layoutItems(
	document: EditorDocument,
	ids: readonly string[],
	boxOf: (layer: Layer) => Box,
): LayoutItem[] {
	const selected = new Set(ids);
	const wanted = withWholeGroups(document, ids);
	const layers = document.layers.filter((layer) => wanted.has(layer.id));
	const boxes = layers.map((layer) => boxOf(layer));
	const indexOf = new Map(layers.map((layer, index) => [layer.id, index]));
	const parents = layers.map((_, index) => index);
	const rootOf = (index: number) => {
		let root = index;
		while (parents[root] !== root) {
			parents[root] = parents[parents[root]];
			root = parents[root];
		}
		return root;
	};
	const join = (a: number, b: number) => {
		parents[rootOf(b)] = rootOf(a);
	};

	const targets = layers.map((layer) => {
		if (layer.locked || layer.type !== "shape" || !isLine(layer)) return [];
		const found = [layer.startBinding, layer.endBinding].flatMap((binding) => {
			const index = binding && indexOf.get(binding.layerId);
			return index === undefined ? [] : [index];
		});
		return [...new Set(found)];
	});
	targets.forEach((attachedTo, line) => {
		if (attachedTo.length === 1) join(attachedTo[0], line);
	});
	const overLocked = new Set<number>();
	layers.forEach((layer, index) => {
		if (layer.type !== "redaction") return;
		const corners = boxCorners(layer.transform, boxes[index]);
		for (let under = 0; under < index; under++) {
			const covered = layers[under];
			if (
				covered.type === "redaction" ||
				!liesOver(corners, covered.transform, boxes[under])
			) {
				continue;
			}
			if (covered.locked) {
				overLocked.add(index);
				continue;
			}
			join(under, index);
			for (const target of targets[under]) join(target, under);
		}
	});

	const members = new Map<number, number[]>();
	layers.forEach((_, index) => {
		const root = rootOf(index);
		const together = members.get(root);
		if (together) together.push(index);
		else members.set(root, [index]);
	});
	return [...members.values()].flatMap((together, index) => {
		const moves = together.some(
			(member) => !layers[member].locked && selected.has(layers[member].id),
		);
		const stays =
			together.length === 1 &&
			(targets[together[0]].length > 1 || overLocked.has(together[0]));
		if (!moves || stays) return [];
		const measured = together.filter(
			(member) =>
				layers[member].type !== "redaction" && targets[member].length === 0,
		);
		const bounds = boundsOf(
			(measured.length > 0 ? measured : together).map((member) => ({
				transform: layers[member].transform,
				box: boxes[member],
			})),
		);
		if (!bounds) return [];
		return [
			{ ids: together.map((member) => layers[member].id), index, ...bounds },
		];
	});
}

type Bounds = Pick<LayoutItem, "cx" | "cy" | "halfWidth" | "halfHeight">;

function boundsOf(
	placed: readonly { transform: Transform; box: Box }[],
): Bounds | null {
	// Its own center exactly: rounding would reorder layers placed in line.
	if (placed.length === 1) {
		const [{ transform, box }] = placed;
		return { cx: transform.x, cy: transform.y, ...boundingBox(transform, box) };
	}
	const bounds = groupBounds(placed);
	return (
		bounds && {
			cx: bounds.transform.x,
			cy: bounds.transform.y,
			...bounds.box,
		}
	);
}

/** How many items a layout of `ids` has: 2 can be aligned or tidied, 3 spaced. */
export function countLayoutItems(
	document: EditorDocument,
	ids: readonly string[],
	boxOf: (layer: Layer) => Box,
): number {
	return layoutItems(document, ids, boxOf).length;
}

function moveItems(
	document: EditorDocument,
	items: readonly LayoutItem[],
	offsetOf: (item: LayoutItem, index: number) => Offset,
	boxOf: (layer: Layer) => Box,
): EditorDocument {
	const offsets = new Map<string, Offset>();
	items.forEach((item, index) => {
		const offset = offsetOf(item, index);
		if (Math.abs(offset.dx) < 1e-6 && Math.abs(offset.dy) < 1e-6) return;
		for (const id of item.ids) offsets.set(id, offset);
	});
	if (offsets.size === 0) return document;
	const layers = document.layers.map((layer) => {
		const offset = offsets.get(layer.id);
		if (!offset) return layer;
		const { x, y } = layer.transform;
		return {
			...layer,
			transform: { ...layer.transform, x: x + offset.dx, y: y + offset.dy },
		};
	});
	return syncMovedLayers(
		withLayers(document, layers),
		new Set(offsets.keys()),
		boxOf,
	);
}

type Span = { item: LayoutItem; min: number; max: number };

function spansOf(items: readonly LayoutItem[], horizontal: boolean): Span[] {
	return items.map((item) => {
		const center = horizontal ? item.cx : item.cy;
		const half = horizontal ? item.halfWidth : item.halfHeight;
		return { item, min: center - half, max: center + half };
	});
}

function along(offset: number, horizontal: boolean): Offset {
	return horizontal ? { dx: offset, dy: 0 } : { dx: 0, dy: offset };
}

export function alignLayers(
	document: EditorDocument,
	ids: readonly string[],
	alignment: Alignment,
	boxOf: (layer: Layer) => Box,
): EditorDocument {
	const horizontal =
		alignment === "left" || alignment === "center" || alignment === "right";
	const spans = spansOf(layoutItems(document, ids, boxOf), horizontal);
	if (spans.length < 2) return document;
	const min = Math.min(...spans.map((span) => span.min));
	const max = Math.max(...spans.map((span) => span.max));
	return moveItems(
		document,
		spans.map((span) => span.item),
		(_, index) => {
			const span = spans[index];
			if (alignment === "left" || alignment === "top") {
				return along(min - span.min, horizontal);
			}
			if (alignment === "right" || alignment === "bottom") {
				return along(max - span.max, horizontal);
			}
			return along((min + max - span.min - span.max) / 2, horizontal);
		},
		boxOf,
	);
}

/**
 * Spaces the items of `ids` so the gaps between their bounds are
 * equal, keeping the first and last by center in place. Gaps may be negative.
 */
export function distributeLayers(
	document: EditorDocument,
	ids: readonly string[],
	axis: DistributeAxis,
	boxOf: (layer: Layer) => Box,
): EditorDocument {
	const horizontal = axis === "horizontal";
	const spans = spansOf(layoutItems(document, ids, boxOf), horizontal).sort(
		(a, b) => a.min + a.max - (b.min + b.max),
	);
	if (spans.length < 3) return document;
	const first = spans[0];
	const last = spans[spans.length - 1];
	const sizes = spans.reduce((sum, span) => sum + span.max - span.min, 0);
	const gap = (last.max - first.min - sizes) / (spans.length - 1);
	const offsets: Offset[] = [];
	let cursor = first.max + gap;
	for (const span of spans.slice(1, -1)) {
		offsets.push(along(cursor - span.min, horizontal));
		cursor += span.max - span.min + gap;
	}
	return moveItems(
		document,
		spans.slice(1, -1).map((span) => span.item),
		(_, index) => offsets[index],
		boxOf,
	);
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
 * Places the items of `ids` into a row, column, or grid, keeping the
 * selection's top-left anchor in place and centering items in equal-sized cells.
 */
export function tidyLayers(
	document: EditorDocument,
	ids: readonly string[],
	options: TidyOptions,
	boxOf: (layer: Layer) => Box,
): EditorDocument {
	const items = layoutItems(document, ids, boxOf);
	if (items.length < 2) return document;

	const originX = Math.min(...items.map((item) => item.cx - item.halfWidth));
	const originY = Math.min(...items.map((item) => item.cy - item.halfHeight));
	const maxGap = shortSide(document) * MAX_TIDY_GAP_SHARE;
	const gap = Math.max(
		0,
		Math.min(maxGap, Number.isFinite(options.gap) ? options.gap : 0),
	);

	const band = median(items.map((item) => item.halfHeight * 2)) / 2;
	const byY = [...items].sort(
		(a, b) => a.cy - b.cy || a.cx - b.cx || a.index - b.index,
	);
	const rows: LayoutItem[][] = [];
	let rowY = byY[0].cy;
	let currentRow: LayoutItem[] = [byY[0]];
	for (const item of byY.slice(1)) {
		if (Math.abs(item.cy - rowY) <= band) {
			currentRow.push(item);
		} else {
			rows.push(currentRow);
			currentRow = [item];
			rowY = item.cy;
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
	ordered.forEach((item, i) => {
		const r = Math.floor(i / cols);
		const c = i % cols;
		colWidths[c] = Math.max(colWidths[c], item.halfWidth * 2);
		rowHeights[r] = Math.max(rowHeights[r], item.halfHeight * 2);
	});
	const colX = Array.from({ length: cols }, () => 0);
	const rowTop = Array.from({ length: rowCount }, () => 0);
	for (let c = 0; c < cols; c++) {
		colX[c] = c === 0 ? originX : colX[c - 1] + colWidths[c - 1] + gap;
	}
	for (let r = 0; r < rowCount; r++) {
		rowTop[r] = r === 0 ? originY : rowTop[r - 1] + rowHeights[r - 1] + gap;
	}

	return moveItems(
		document,
		ordered,
		(item, i) => {
			const r = Math.floor(i / cols);
			const c = i % cols;
			return {
				dx: colX[c] + colWidths[c] / 2 - item.cx,
				dy: rowTop[r] + rowHeights[r] / 2 - item.cy,
			};
		},
		boxOf,
	);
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
