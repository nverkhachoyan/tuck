import type { EditorDocument } from "../../document/document";
import {
	type Box,
	normalizeAngle,
	type Point,
	type Transform,
	toDocumentSpace,
} from "../../document/geometry";
import { imageFrameBounds } from "../image/image";
import type { Layer } from "../layer";
import { drawingBox } from "../strokes";
import {
	type BoxShape,
	type ConnectorAnchor,
	type ConnectorBinding,
	connectorAnchors,
	defaultBadgeText,
	incrementBadgeText,
	isLine,
	type LineShape,
	nextBadgeText,
	normalizeBadgeText,
	parseBadgeSequenceValue,
	shapeBadgeSequence,
	shapeBadgeText,
} from "./shape";
import { shapeBox } from "./shapeGeometry";

export const CONNECTOR_SNAP_PX = 20;

export function isConnectableTarget(layer: Layer): boolean {
	if (layer.hidden || layer.locked) return false;
	switch (layer.type) {
		case "shape":
			return !isLine(layer);
		case "text":
		case "image":
		case "spotlight":
		case "loupe":
			return true;
		case "drawing":
		case "redaction":
			return false;
	}
}

export function defaultLayerBox(layer: Layer): Box {
	"worklet";
	switch (layer.type) {
		case "image": {
			const { width, height } = imageFrameBounds(layer);
			return { halfWidth: width / 2, halfHeight: height / 2 };
		}
		case "shape":
			return shapeBox(layer);
		case "spotlight":
		case "loupe":
			return { halfWidth: layer.width / 2, halfHeight: layer.height / 2 };
		case "redaction":
			return layer.shape === "strokes"
				? drawingBox(layer)
				: { halfWidth: layer.width / 2, halfHeight: layer.height / 2 };
		case "drawing":
			return drawingBox(layer);
		case "text":
			return {
				halfWidth:
					Math.min(
						layer.maxWidth,
						Math.max(layer.fontSize, layer.text.length * layer.fontSize * 0.55),
					) / 2,
				halfHeight: (layer.fontSize * 1.2) / 2,
			};
	}
}

export function connectorPortLocalPoint(
	anchor: ConnectorAnchor,
	box: Box,
): Point {
	"worklet";
	switch (anchor) {
		case "top":
			return { x: 0, y: -box.halfHeight };
		case "right":
			return { x: box.halfWidth, y: 0 };
		case "bottom":
			return { x: 0, y: box.halfHeight };
		case "left":
			return { x: -box.halfWidth, y: 0 };
		case "center":
			return { x: 0, y: 0 };
	}
}

export function connectorPortPoint(
	layer: Layer,
	anchor: ConnectorAnchor,
	boxOf?: (layer: Layer) => Box,
): Point {
	"worklet";
	const box = boxOf ? boxOf(layer) : defaultLayerBox(layer);
	return toDocumentSpace(layer.transform, connectorPortLocalPoint(anchor, box));
}

export type ConnectorPortTarget = {
	id: string;
	transform: Transform;
	box: Box;
};

export type ConnectorPortHit = {
	layerId: string;
	anchor: ConnectorAnchor;
	point: Point;
	distance: number;
};

function isBetterPortHit(
	distance: number,
	anchor: ConnectorAnchor,
	best: ConnectorPortHit,
): boolean {
	"worklet";
	const delta = distance - best.distance;
	if (Math.abs(delta) <= 1e-3) {
		const edge = anchor !== "center";
		const bestEdge = best.anchor !== "center";
		return edge && !bestEdge;
	}
	return delta < 0;
}

export function nearestConnectorPort(
	point: Point,
	targets: readonly ConnectorPortTarget[],
	snapRadius: number,
	excludeLayerId?: string,
): ConnectorPortHit | null {
	"worklet";
	let best: ConnectorPortHit | null = null;
	for (const target of targets) {
		if (target.id === excludeLayerId) continue;
		for (const anchor of connectorAnchors) {
			const port = toDocumentSpace(
				target.transform,
				connectorPortLocalPoint(anchor, target.box),
			);
			const distance = Math.hypot(port.x - point.x, port.y - point.y);
			if (distance > snapRadius) continue;
			if (best === null || isBetterPortHit(distance, anchor, best)) {
				best = { layerId: target.id, anchor, point: port, distance };
			}
		}
	}
	return best;
}

export function lineEndpoints(line: Pick<LineShape, "transform" | "length">): {
	start: Point;
	end: Point;
} {
	"worklet";
	return {
		start: toDocumentSpace(line.transform, { x: -line.length / 2, y: 0 }),
		end: toDocumentSpace(line.transform, { x: line.length / 2, y: 0 }),
	};
}

export function lineFromEndpoints(
	line: LineShape,
	start: Point,
	end: Point,
): LineShape {
	"worklet";
	const dx = end.x - start.x;
	const dy = end.y - start.y;
	const dist = Math.hypot(dx, dy);
	const scale = Math.max(1e-4, Math.abs(line.transform.scaleX));
	const length = Math.max(1, dist / scale);
	const rotation =
		dist >= 1e-6
			? normalizeAngle(
					line.transform.scaleX < 0 ? Math.atan2(-dy, -dx) : Math.atan2(dy, dx),
				)
			: line.transform.rotation;
	const x = (start.x + end.x) / 2;
	const y = (start.y + end.y) / 2;
	if (
		Math.abs(length - line.length) <= 1e-6 &&
		Math.abs(x - line.transform.x) <= 1e-6 &&
		Math.abs(y - line.transform.y) <= 1e-6 &&
		Math.abs(rotation - line.transform.rotation) <= 1e-6
	) {
		return line;
	}
	return {
		...line,
		length,
		transform: { ...line.transform, x, y, rotation },
	};
}

export function detachLineBindings(line: LineShape): LineShape {
	if (line.startBinding === undefined && line.endBinding === undefined) {
		return line;
	}
	const { startBinding: _start, endBinding: _end, ...rest } = line;
	return rest;
}

function validBinding(
	binding: ConnectorBinding | undefined,
	lineId: string,
	byId: ReadonlyMap<string, Layer>,
): ConnectorBinding | undefined {
	if (!binding) return undefined;
	const target = byId.get(binding.layerId);
	if (!target || target.id === lineId || !isConnectableTarget(target)) {
		return undefined;
	}
	return binding;
}

function withLineBindings(
	line: LineShape,
	startBinding: ConnectorBinding | undefined,
	endBinding: ConnectorBinding | undefined,
): LineShape {
	const { startBinding: _start, endBinding: _end, ...rest } = line;
	return {
		...rest,
		...(startBinding ? { startBinding } : {}),
		...(endBinding ? { endBinding } : {}),
	};
}

function withValidBindings(
	line: LineShape,
	byId: ReadonlyMap<string, Layer>,
): LineShape {
	const startBinding = validBinding(line.startBinding, line.id, byId);
	const endBinding = validBinding(line.endBinding, line.id, byId);
	return startBinding === line.startBinding && endBinding === line.endBinding
		? line
		: withLineBindings(line, startBinding, endBinding);
}

/**
 * Detaches the line ends whose layer was deleted, hidden or locked. No end
 * moves, so it needs no layer's size.
 */
export function detachInvalidBindings(
	document: EditorDocument,
): EditorDocument {
	const byId = new Map(document.layers.map((layer) => [layer.id, layer]));
	let changed = false;
	const layers = document.layers.map((layer) => {
		if (layer.type !== "shape" || !isLine(layer)) return layer;
		const next = withValidBindings(layer, byId);
		if (next !== layer) changed = true;
		return next;
	});
	return changed ? { ...document, layers } : document;
}

export function recomputeBoundLines(
	document: EditorDocument,
	changedIds: ReadonlySet<string> | readonly string[],
	boxOf: (layer: Layer) => Box,
): EditorDocument {
	const changed: ReadonlySet<string> =
		changedIds instanceof Set ? changedIds : new Set(changedIds);
	if (changed.size === 0) return document;
	const byId = new Map(document.layers.map((layer) => [layer.id, layer]));
	let documentChanged = false;
	const layers = document.layers.map((layer) => {
		if (layer.type !== "shape" || !isLine(layer)) return layer;
		let next = withValidBindings(layer, byId);
		const { startBinding, endBinding } = next;
		const touchesChanged =
			(startBinding !== undefined && changed.has(startBinding.layerId)) ||
			(endBinding !== undefined && changed.has(endBinding.layerId));
		if (touchesChanged) {
			const { start, end } = lineEndpoints(next);
			const startTarget = startBinding
				? byId.get(startBinding.layerId)
				: undefined;
			const endTarget = endBinding ? byId.get(endBinding.layerId) : undefined;
			const nextStart =
				startTarget && startBinding
					? connectorPortPoint(startTarget, startBinding.anchor, boxOf)
					: start;
			const nextEnd =
				endTarget && endBinding
					? connectorPortPoint(endTarget, endBinding.anchor, boxOf)
					: end;
			next = lineFromEndpoints(next, nextStart, nextEnd);
		}
		if (next !== layer) {
			documentChanged = true;
			return next;
		}
		return layer;
	});
	return documentChanged ? { ...document, layers } : document;
}

/**
 * For fonts that load after a layer was edited and measured without them:
 * `measured` has the boxes from before. Only layers with a line on a side of
 * that box are followed, so lines saved elsewhere stay there.
 */
export function followRemeasuredLayers(
	document: EditorDocument,
	measured: ReadonlyMap<Layer, Box>,
	boxOf: (layer: Layer) => Box,
): EditorDocument {
	const byId = new Map(document.layers.map((layer) => [layer.id, layer]));
	const ids = new Set<string>();
	for (const line of document.layers) {
		if (line.type !== "shape" || !isLine(line)) continue;
		const { start, end } = lineEndpoints(line);
		for (const [binding, point] of [
			[line.startBinding, start],
			[line.endBinding, end],
		] as const) {
			const target = binding && byId.get(binding.layerId);
			const before = target && measured.get(target);
			if (!before) continue;
			const after = boxOf(target);
			if (
				after.halfWidth === before.halfWidth &&
				after.halfHeight === before.halfHeight
			) {
				continue;
			}
			const port = connectorPortPoint(target, binding.anchor, () => before);
			if (Math.hypot(port.x - point.x, port.y - point.y) < 0.01) {
				ids.add(target.id);
			}
		}
	}
	return recomputeBoundLines(document, ids, boxOf);
}

/**
 * Moves the line ends attached to image `id` onto its ports, for an edit that
 * changed only its box. Other ends stay: their layers didn't change, and a
 * text's box could only be estimated here.
 */
export function recomputeImageEnds(
	document: EditorDocument,
	id: string,
): EditorDocument {
	const image = document.layers.find((layer) => layer.id === id);
	if (image?.type !== "image") return document;
	let changed = false;
	const layers = document.layers.map((layer) => {
		if (layer.type !== "shape" || !isLine(layer)) return layer;
		const { startBinding, endBinding } = layer;
		if (startBinding?.layerId !== id && endBinding?.layerId !== id) {
			return layer;
		}
		const { start, end } = lineEndpoints(layer);
		const next = lineFromEndpoints(
			layer,
			startBinding?.layerId === id
				? connectorPortPoint(image, startBinding.anchor)
				: start,
			endBinding?.layerId === id
				? connectorPortPoint(image, endBinding.anchor)
				: end,
		);
		if (next !== layer) changed = true;
		return next;
	});
	return changed ? { ...document, layers } : document;
}

function remapBinding(
	binding: ConnectorBinding | undefined,
	idMap: ReadonlyMap<string, string>,
): ConnectorBinding | undefined {
	if (!binding) return undefined;
	const mapped = idMap.get(binding.layerId);
	return mapped === undefined ? undefined : { ...binding, layerId: mapped };
}

export function remapBindingsOnDuplicate(
	layers: readonly Layer[],
	idMap: ReadonlyMap<string, string>,
): Layer[] {
	return layers.map((layer) => {
		if (layer.type !== "shape" || !isLine(layer)) return layer;
		const startBinding = remapBinding(layer.startBinding, idMap);
		const endBinding = remapBinding(layer.endBinding, idMap);
		if (
			startBinding === layer.startBinding &&
			endBinding === layer.endBinding
		) {
			return layer;
		}
		return withLineBindings(layer, startBinding, endBinding);
	});
}

export function isSequenceBadge(layer: Layer): layer is BoxShape {
	if (layer.type !== "shape" || isLine(layer) || layer.shape !== "badge") {
		return false;
	}
	const text = shapeBadgeText(layer);
	const sequence = shapeBadgeSequence(layer);
	return sequence === "numbers" ? /^\d+$/.test(text) : /^[A-Z]+$/.test(text);
}

function withBadgeText(layer: BoxShape, text: string): BoxShape {
	const { badgeText: _previous, ...rest } = layer;
	const trimmed = normalizeBadgeText(text);
	const sequence = shapeBadgeSequence(layer);
	if (trimmed.length === 0 || trimmed === defaultBadgeText(sequence)) {
		return rest;
	}
	return { ...rest, badgeText: trimmed };
}

/**
 * Gives copied step badges numbers of their own; `document` is without the
 * copies, and its badges keep theirs. A sequence's copies all keep their
 * numbers unless one is taken, and then all count on from the highest.
 */
export function renumberCopiedBadges(
	document: EditorDocument,
	copies: readonly Layer[],
): Layer[] {
	const taken = new Set(
		document.layers.flatMap((layer) =>
			layer.type === "shape" && layer.shape === "badge"
				? [shapeBadgeText(layer)]
				: [],
		),
	);
	const renumbered = new Map<string, BoxShape>();
	for (const sequence of ["numbers", "letters"] as const) {
		const counted = copies.filter(isSequenceBadge).flatMap((layer) => {
			if (shapeBadgeSequence(layer) !== sequence) return [];
			const value = parseBadgeSequenceValue(shapeBadgeText(layer), sequence);
			return value === null ? [] : [{ layer, value }];
		});
		if (!counted.some(({ layer }) => taken.has(shapeBadgeText(layer)))) {
			continue;
		}
		let next = nextBadgeText(document.layers, sequence);
		for (const { layer } of counted.sort((a, b) => a.value - b.value)) {
			renumbered.set(layer.id, withBadgeText(layer, next));
			next = incrementBadgeText(next, sequence);
		}
	}
	return copies.map((layer) => renumbered.get(layer.id) ?? layer);
}

export function resequenceStepBadges(document: EditorDocument): EditorDocument {
	let changed = false;
	let nextNumber = defaultBadgeText("numbers");
	let nextLetter = defaultBadgeText("letters");
	const layers = document.layers.map((layer) => {
		if (layer.hidden || layer.locked || !isSequenceBadge(layer)) {
			return layer;
		}
		const sequence = shapeBadgeSequence(layer);
		const expected = sequence === "numbers" ? nextNumber : nextLetter;
		if (sequence === "numbers") {
			nextNumber = incrementBadgeText(nextNumber, "numbers");
		} else {
			nextLetter = incrementBadgeText(nextLetter, "letters");
		}
		if (shapeBadgeText(layer) === expected) return layer;
		changed = true;
		return withBadgeText(layer, expected);
	});
	return changed ? { ...document, layers } : document;
}

export function countSequenceBadges(layers: readonly Layer[]): number {
	let count = 0;
	for (const layer of layers) {
		if (!layer.hidden && !layer.locked && isSequenceBadge(layer)) count++;
	}
	return count;
}
