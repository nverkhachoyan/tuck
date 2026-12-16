import {
	addLayerOnTop,
	type EditorDocument,
	findLayer,
	replaceLayer,
	withLayers,
} from "../../document/document.ts";
import { type Point, toLayerSpace } from "../../document/geometry.ts";
import { createLayerId, identityTransform } from "../base.ts";
import type { Layer } from "../layer.ts";
import { erasesShape } from "../shape/shapeGeometry.ts";
import {
	addStroke,
	boxesOverlap,
	drawingBox,
	type Extent,
	lineBox,
	nearLine,
	pointInBox,
	recenterDrawing,
	segmentsNear,
	strokeBoxes,
	strokesHitBy,
} from "../strokes.ts";
import {
	createDrawingLayer,
	type DrawingLayer,
	layerBlend,
	PEN_SIZES,
	type PenEnds,
	type PenTip,
	penBrush,
	pruneErased,
	type Stroke,
	strokeBlend,
	visibleReach,
} from "./drawing.ts";

export function drawStroke(
	document: EditorDocument,
	joinId: string | null,
	stroke: Stroke & { type: "pen" },
): EditorDocument {
	if (stroke.points.length < 2) return document;
	const joined = findLayer(document, joinId);
	if (
		joined?.type === "drawing" &&
		!joined.locked &&
		strokeBlend(stroke) === layerBlend(joined)
	) {
		return withLayers(
			document,
			document.layers.map((layer) =>
				layer === joined ? addStroke(joined, stroke) : layer,
			),
		);
	}
	return addLayerOnTop(document, createDrawingLayer(stroke));
}

function missesBox(
	layer: DrawingLayer,
	points: number[],
	reach: number,
): boolean {
	const { halfWidth, halfHeight } = drawingBox(layer);
	const local: number[] = [];
	for (let i = 0; i < points.length; i += 2) {
		const { x, y } = toLayerSpace(layer.transform, {
			x: points[i],
			y: points[i + 1],
		});
		local.push(x, y);
	}
	return !boxesOverlap(lineBox(local, 0), {
		minX: -halfWidth - reach,
		minY: -halfHeight - reach,
		maxX: halfWidth + reach,
		maxY: halfHeight + reach,
	});
}

// Generous, by each pen's full reach, so ink cleared live doesn't come back once
// the stroke lands.
function erasesDrawing(
	layer: DrawingLayer,
	stroke: Stroke & { type: "eraser" },
): boolean {
	const { transform } = layer;
	const half = stroke.width / 2 / transform.scaleX;
	const pens = layer.strokes.filter((pen) => pen.type === "pen");
	if (pens.length === 0) return false;
	const reach = half + Math.max(...pens.map(visibleReach));
	if (missesBox(layer, stroke.points, reach)) return false;
	const lines = pens.map((pen) => {
		const penReach = half + visibleReach(pen);
		return { pen, reach: penReach, box: lineBox(pen.points, penReach) };
	});
	return segmentsNear(stroke.points, transform, half, (point) =>
		lines.some(
			(line) =>
				pointInBox(line.box, point) &&
				nearLine(line.pen.points, point, line.reach),
		),
	);
}

export function eraseStroke(
	document: EditorDocument,
	stroke: Stroke & { type: "eraser" },
	scope: string | null,
): EditorDocument {
	if (stroke.points.length < 2) return document;
	let changed = false;
	const layers: Layer[] = [];
	for (const layer of document.layers) {
		if (layer.locked || layer.hidden) {
			layers.push(layer);
		} else if (
			layer.type === "drawing" &&
			(scope === null || layer.id === scope) &&
			erasesDrawing(layer, stroke)
		) {
			changed = true;
			const erased = addStroke(layer, stroke);
			const strokes = pruneErased(erased.strokes);
			if (strokes.some((kept) => kept.type === "pen")) {
				layers.push(
					strokes === erased.strokes
						? erased
						: recenterDrawing({ ...erased, strokes }),
				);
			}
		} else if (
			layer.type === "shape" &&
			scope === null &&
			erasesShape(layer, stroke.points, stroke.width)
		) {
			changed = true;
		} else {
			layers.push(layer);
		}
	}
	return changed ? withLayers(document, layers) : document;
}

export function eraseWholeStrokes(
	document: EditorDocument,
	points: number[],
	reach: number,
	scope: string | null,
	removes: (stroke: Stroke) => boolean = () => true,
): EditorDocument {
	if (points.length < 2) return document;
	let changed = false;
	const layers: Layer[] = [];
	for (const layer of document.layers) {
		if (layer.locked || layer.hidden) {
			layers.push(layer);
			continue;
		}
		if (layer.type === "drawing" && (scope === null || layer.id === scope)) {
			const hit = missesBox(layer, points, reach / layer.transform.scaleX)
				? []
				: strokesHitBy(
						layer.strokes,
						layer.transform,
						points,
						reach,
						strokeBoxes(layer.strokes),
					).filter((index) => removes(layer.strokes[index]));
			if (hit.length === 0) {
				layers.push(layer);
				continue;
			}
			changed = true;
			const strokes = pruneErased(
				layer.strokes.filter((_, index) => !hit.includes(index)),
			);
			if (strokes.some((kept) => kept.type === "pen")) {
				layers.push(recenterDrawing({ ...layer, strokes }));
			}
		} else if (
			layer.type === "shape" &&
			scope === null &&
			erasesShape(layer, points, reach * 2)
		) {
			changed = true;
		} else {
			layers.push(layer);
		}
	}
	return changed ? withLayers(document, layers) : document;
}

function nearestOnLine(points: number[], point: Point): Point {
	let best = { x: points[0], y: points[1] };
	let bestDistance = Number.POSITIVE_INFINITY;
	const last = Math.max(0, points.length - 4);
	for (let i = 0; i <= last; i += 2) {
		const end = Math.min(i + 2, points.length - 2);
		const fromX = points[i];
		const fromY = points[i + 1];
		const dx = points[end] - fromX;
		const dy = points[end + 1] - fromY;
		const lengthSquared = dx * dx + dy * dy;
		const along =
			lengthSquared === 0
				? 0
				: Math.max(
						0,
						Math.min(
							1,
							((point.x - fromX) * dx + (point.y - fromY) * dy) / lengthSquared,
						),
					);
		const x = fromX + along * dx;
		const y = fromY + along * dy;
		const distance = (x - point.x) ** 2 + (y - point.y) ** 2;
		if (distance < bestDistance) {
			bestDistance = distance;
			best = { x, y };
		}
	}
	return best;
}

type EraserEntry = {
	index: number;
	points: number[];
	radius: number;
	box: Extent;
};

function collectErasers(strokes: Stroke[]): EraserEntry[] {
	const erasers: EraserEntry[] = [];
	for (let i = 0; i < strokes.length; i++) {
		const stroke = strokes[i];
		if (stroke.type !== "eraser") continue;
		const radius = stroke.width / 2;
		erasers.push({
			index: i,
			points: stroke.points,
			radius,
			box: lineBox(stroke.points, radius),
		});
	}
	return erasers;
}

function isErasedAt(
	erasers: EraserEntry[],
	from: number,
	point: Point,
): boolean {
	for (let i = 0; i < erasers.length; i++) {
		const eraser = erasers[i];
		if (eraser.index < from) continue;
		const { box } = eraser;
		if (
			point.x < box.minX ||
			point.x > box.maxX ||
			point.y < box.minY ||
			point.y > box.maxY
		) {
			continue;
		}
		if (nearLine(eraser.points, point, eraser.radius)) return true;
	}
	return false;
}

function inkTouches(
	strokes: Stroke[],
	a: number,
	b: number,
	secondBox: Extent,
	erasers: EraserEntry[],
): boolean {
	const first = strokes[a];
	const second = strokes[b];
	const firstReach = visibleReach(first);
	const reach = firstReach + visibleReach(second);
	const reachSquared = reach * reach;
	const minX = secondBox.minX - firstReach;
	const maxX = secondBox.maxX + firstReach;
	const minY = secondBox.minY - firstReach;
	const maxY = secondBox.maxY + firstReach;
	const step = Math.max(first.width / 4, 0.5);
	return segmentsNear(first.points, identityTransform, step, (point) => {
		if (point.x < minX || point.x > maxX || point.y < minY || point.y > maxY) {
			return false;
		}
		const near = nearestOnLine(second.points, point);
		const dx = near.x - point.x;
		const dy = near.y - point.y;
		if (dx * dx + dy * dy > reachSquared) return false;
		if (erasers.length === 0) return true;
		return (
			!isErasedAt(erasers, a + 1, point) && !isErasedAt(erasers, b + 1, near)
		);
	});
}

// Strokes never change in place, so connected pieces are cached by array identity.
const pieces = new WeakMap<Stroke[], number[][]>();
const multiplePieces = new WeakMap<Stroke[], boolean>();

function hasBoxGap(boxes: Extent[], order: number[], axis: "x" | "y"): boolean {
	let reach = axis === "x" ? boxes[order[0]].maxX : boxes[order[0]].maxY;
	for (let i = 1; i < order.length; i++) {
		const box = boxes[order[i]];
		const start = axis === "x" ? box.minX : box.minY;
		if (start > reach) return true;
		const end = axis === "x" ? box.maxX : box.maxY;
		if (end > reach) reach = end;
	}
	return false;
}

function penGeometry(strokes: Stroke[]) {
	const pens: number[] = [];
	const boxes: Extent[] = [];
	for (let i = 0; i < strokes.length; i++) {
		const stroke = strokes[i];
		if (stroke.type !== "pen") continue;
		pens.push(i);
		boxes.push(lineBox(stroke.points, visibleReach(stroke)));
	}
	const order = pens.map((_, p) => p);
	order.sort((left, right) => boxes[left].minX - boxes[right].minX);
	return { pens, boxes, order };
}

function unitePieces(
	strokes: Stroke[],
	pens: number[],
	boxes: Extent[],
	order: number[],
	stopWhenSingle: boolean,
): { parent: number[]; components: number } {
	const erasers = collectErasers(strokes);
	const parent = pens.map((_, p) => p);
	const root = (index: number): number => {
		let at = index;
		while (parent[at] !== at) at = parent[at];
		let cur = index;
		while (cur !== at) {
			const next = parent[cur];
			parent[cur] = at;
			cur = next;
		}
		return at;
	};
	let components = pens.length;
	for (let i = 0; i < order.length; i++) {
		const left = order[i];
		const leftBox = boxes[left];
		for (let j = i + 1; j < order.length; j++) {
			const right = order[j];
			const rightBox = boxes[right];
			if (rightBox.minX > leftBox.maxX) break;
			if (leftBox.minY > rightBox.maxY || rightBox.minY > leftBox.maxY) {
				continue;
			}
			const a = root(left);
			const b = root(right);
			if (a === b) continue;
			const first = Math.min(left, right);
			const second = Math.max(left, right);
			if (
				inkTouches(strokes, pens[first], pens[second], boxes[second], erasers)
			) {
				parent[Math.max(a, b)] = Math.min(a, b);
				components -= 1;
				if (stopWhenSingle && components === 1) {
					return { parent, components };
				}
			}
		}
	}
	return { parent, components };
}

export function hasMultipleDrawingPieces(layer: DrawingLayer): boolean {
	const cachedPieces = pieces.get(layer.strokes);
	if (cachedPieces) return cachedPieces.length > 1;
	const cached = multiplePieces.get(layer.strokes);
	if (cached !== undefined) return cached;
	const { strokes } = layer;
	const { pens, boxes, order } = penGeometry(strokes);
	if (pens.length <= 1) {
		multiplePieces.set(strokes, false);
		return false;
	}
	if (hasBoxGap(boxes, order, "x")) {
		multiplePieces.set(strokes, true);
		return true;
	}
	const byY = [...order].sort(
		(left, right) => boxes[left].minY - boxes[right].minY,
	);
	if (hasBoxGap(boxes, byY, "y")) {
		multiplePieces.set(strokes, true);
		return true;
	}
	const { components } = unitePieces(strokes, pens, boxes, order, true);
	const result = components > 1;
	multiplePieces.set(strokes, result);
	return result;
}

export function drawingPieces(layer: DrawingLayer): number[][] {
	const cached = pieces.get(layer.strokes);
	if (cached) return cached;
	const { strokes } = layer;
	const { pens, boxes, order } = penGeometry(strokes);
	if (pens.length === 0) {
		pieces.set(strokes, []);
		multiplePieces.set(strokes, false);
		return [];
	}
	if (pens.length === 1) {
		const single = [pens];
		pieces.set(strokes, single);
		multiplePieces.set(strokes, false);
		return single;
	}
	const { parent } = unitePieces(strokes, pens, boxes, order, false);
	const root = (index: number): number => {
		let at = index;
		while (parent[at] !== at) at = parent[at];
		return at;
	};
	const groups = new Map<number, number[]>();
	for (let p = 0; p < pens.length; p++) {
		const key = root(p);
		let group = groups.get(key);
		if (!group) {
			group = [];
			groups.set(key, group);
		}
		group.push(pens[p]);
	}
	const result = [...groups.values()];
	pieces.set(strokes, result);
	multiplePieces.set(strokes, result.length > 1);
	return result;
}

function erases(strokes: Stroke[], eraser: number, pen: number): boolean {
	if (pen > eraser) return false;
	const { points, width } = strokes[eraser];
	const reach = width / 2 + visibleReach(strokes[pen]);
	const step = Math.max(width / 4, 0.5);
	return segmentsNear(points, identityTransform, step, (point) =>
		nearLine(strokes[pen].points, point, reach),
	);
}

// The first piece keeps the layer's id, so the selection and its row stay put.
export function separateDrawing(
	document: EditorDocument,
	id: string,
): EditorDocument {
	const target = findLayer(document, id);
	if (target?.type !== "drawing" || target.locked) return document;
	const groups = drawingPieces(target);
	if (groups.length < 2) return document;
	const { strokes } = target;
	const split = groups.map((group, n): DrawingLayer => {
		const kept = strokes.filter(
			(stroke, index) =>
				group.includes(index) ||
				(stroke.type === "eraser" &&
					group.some((pen) => erases(strokes, index, pen))),
		);
		return recenterDrawing({
			...target,
			id: n === 0 ? target.id : createLayerId("drawing"),
			strokes: kept,
		});
	});
	return withLayers(
		document,
		document.layers.flatMap((layer) => (layer === target ? split : [layer])),
	);
}

// `tip: null` is the round pen, and `opacity: null` the tip's own. `size` is
// a quick pick (`PEN_SIZES`), which each stroke takes for its own tip.
export type MarkPatch = {
	color?: string;
	tip?: PenTip | null;
	width?: number;
	size?: number;
	ends?: PenEnds;
	opacity?: number | null;
};

export function restyleDrawing(
	document: EditorDocument,
	id: string,
	patch: MarkPatch,
): EditorDocument {
	const target = findLayer(document, id);
	if (target?.type !== "drawing" || target.locked) return document;
	const scale = target.transform.scaleX;
	const unit = Math.min(document.width, document.height) / scale;
	let changed = false;
	const strokes = target.strokes.map((stroke): Stroke => {
		if (stroke.type !== "pen") return stroke;
		const tip = patch.tip === undefined ? stroke.tip : (patch.tip ?? undefined);
		const restyled = penBrush({
			color: patch.color ?? stroke.color,
			width:
				patch.size !== undefined
					? PEN_SIZES[tip ?? "pen"][patch.size] * unit
					: patch.width !== undefined
						? patch.width / scale
						: stroke.width,
			tip,
			ends: patch.ends ?? stroke.ends,
			opacity:
				patch.opacity === undefined
					? stroke.opacity
					: (patch.opacity ?? undefined),
		});
		if (
			restyled.color === stroke.color &&
			restyled.tip === stroke.tip &&
			restyled.width === stroke.width &&
			restyled.ends === stroke.ends &&
			restyled.opacity === stroke.opacity
		) {
			return stroke;
		}
		changed = true;
		return {
			...restyled,
			points: stroke.points,
			...(stroke.widths ? { widths: stroke.widths } : {}),
		};
	});
	if (!changed) return document;
	const blend =
		patch.tip === undefined
			? layerBlend(target)
			: strokeBlend({
					type: "pen",
					color: "",
					width: 1,
					tip: patch.tip ?? undefined,
				});
	const { blend: __, ...rest } = target;
	const restyled: DrawingLayer = recenterDrawing({
		...rest,
		strokes,
		...(blend ? { blend } : {}),
	});
	return replaceLayer(document, target, restyled);
}

export function removedLayers(
	before: EditorDocument,
	after: EditorDocument,
): Layer[] {
	const kept = new Set(after.layers.map((layer) => layer.id));
	return before.layers.filter((layer) => !kept.has(layer.id));
}
