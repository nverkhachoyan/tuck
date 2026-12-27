import {
	createLayerGroup,
	type EditorDocument,
	findLayer,
	type LayerGroup,
	replaceLayer,
	withLayers,
} from "../document/document";
import {
	type Box,
	boundingBox,
	boxCorners,
	type GroupTransformChange,
	liesOver,
	type Point,
	type Transform,
	toDocumentSpace,
	toLayerSpace,
} from "../document/geometry";
import {
	createLayerId,
	type LayerBlendMode,
	layerBlendMode,
	supportsBlendMode,
} from "./base";
import { restyleDrawing } from "./drawing/drawingEdits";
import { replacePhoto } from "./image/imageEdits";
import {
	emptySlotsInReadingOrder,
	fillPhotoSlot,
	type SlotImage,
} from "./image/photoSlots";
import {
	duplicateDistance,
	duplicateLayer,
	type Layer,
	layerKindName,
	moveLayerTransform,
	resizeLayerBox,
	setLayerControl,
	transformLayerAbout,
} from "./layer";
import { applyLayerStyle, type CopiedLayerStyle } from "./layerStyle";
import type { RedactionEffect, RedactionLayer } from "./redaction/redaction";
import {
	setRedactionEffect,
	strengthenRedactions,
} from "./redaction/redactionEdits";
import {
	detachInvalidBindings,
	detachLineBindings,
	isSequenceBadge,
	recomputeBoundLines,
	remapBindingsOnDuplicate,
	renumberCopiedBadges,
	resequenceStepBadges,
} from "./shape/connectorBindings";
import { isLine, isPhotoSlot, type LineShape } from "./shape/shape";
import { setShapeSize, setShapeStyle } from "./shape/shapeEdits";
import type { TextAlign, TextFont, TextLayerEdit } from "./text/text";
import { updateTextLayer } from "./text/textEdits";

export type ArrangeMove = "front" | "forward" | "backward" | "back";

// `width` is a quick pick's index, which marks and shapes take from their own
// tool's sizes.
export type LayerRestyle = {
	color?: string;
	effect?: RedactionEffect | ((layer: RedactionLayer) => RedactionEffect);
	width?: number;
	font?: TextFont;
	align?: TextAlign;
};

type LayerFlag = "hidden" | "locked";

function findUnlockedLayer(
	document: EditorDocument,
	id: string,
): Layer | undefined {
	const layer = findLayer(document, id);
	return layer?.locked ? undefined : layer;
}

function isBoundLine(layer: Layer): layer is LineShape {
	return (
		layer.type === "shape" &&
		isLine(layer) &&
		(layer.startBinding !== undefined || layer.endBinding !== undefined)
	);
}

function bindingTargetMoved(
	line: LineShape,
	movedIds: ReadonlySet<string>,
): boolean {
	return (
		(line.startBinding !== undefined &&
			movedIds.has(line.startBinding.layerId)) ||
		(line.endBinding !== undefined && movedIds.has(line.endBinding.layerId))
	);
}

function detachFreeBoundLines(
	layers: Layer[],
	movedIds: ReadonlySet<string>,
): Layer[] {
	let changed = false;
	const next = layers.map((layer) => {
		if (
			!movedIds.has(layer.id) ||
			!isBoundLine(layer) ||
			bindingTargetMoved(layer, movedIds)
		) {
			return layer;
		}
		changed = true;
		return detachLineBindings(layer);
	});
	return changed ? next : layers;
}

function resequenceAfterDelete(
	document: EditorDocument,
	deleted: readonly Layer[],
): EditorDocument {
	return deleted.some(isSequenceBadge)
		? resequenceStepBadges(document)
		: document;
}

export function setLayerFlag(
	document: EditorDocument,
	id: string,
	flag: LayerFlag,
	value: boolean,
): EditorDocument {
	const target = findLayer(document, id);
	if (!target || target[flag] === value) return document;
	const next = replaceLayer(document, target, { ...target, [flag]: value });
	return value ? detachInvalidBindings(next) : next;
}

export function fillSlots(
	document: EditorDocument,
	startSlotId: string,
	images: readonly SlotImage[],
	boxOf: (layer: Layer) => Box,
): { document: EditorDocument; rest: SlotImage[] } {
	if (images.length === 0) return { document, rest: [] };
	const startSlot = findLayer(document, startSlotId);
	if (
		!startSlot ||
		!isPhotoSlot(startSlot) ||
		startSlot.hidden ||
		startSlot.locked
	) {
		return { document, rest: [...images] };
	}
	const targets = [
		startSlot,
		...emptySlotsInReadingOrder(document).filter(
			(slot) => slot.id !== startSlotId,
		),
	];
	const count = Math.min(targets.length, images.length);
	const replacements = new Map<string, Layer>();
	for (let i = 0; i < count; i++) {
		replacements.set(targets[i].id, fillPhotoSlot(targets[i], images[i]));
	}
	const filledIds = targets.slice(0, count).map((slot) => slot.id);
	const next = withLayers(
		document,
		document.layers.map((layer) => replacements.get(layer.id) ?? layer),
	);
	return {
		document: recomputeBoundLines(next, filledIds, boxOf),
		rest: images.slice(count),
	};
}

export function setLayerGroupFlag(
	document: EditorDocument,
	id: string,
	flag: LayerFlag,
	value: boolean,
): EditorDocument {
	const group = document.groups?.find((candidate) => candidate.id === id);
	return setLayersFlag(document, group?.layerIds ?? [], flag, value);
}

export function setLayersFlag(
	document: EditorDocument,
	ids: readonly string[],
	flag: LayerFlag,
	value: boolean,
): EditorDocument {
	const wanted = new Set(ids);
	const changes = (layer: Layer) =>
		wanted.has(layer.id) && layer[flag] !== value;
	if (!document.layers.some(changes)) return document;
	const next = withLayers(
		document,
		document.layers.map((layer) =>
			changes(layer) ? { ...layer, [flag]: value } : layer,
		),
	);
	return value ? detachInvalidBindings(next) : next;
}

export function deleteLayer(
	document: EditorDocument,
	id: string,
): EditorDocument {
	const target = findLayer(document, id);
	if (!target) return document;
	const next = withLayers(
		document,
		document.layers.filter((layer) => layer.id !== id),
	);
	return resequenceAfterDelete(detachInvalidBindings(next), [target]);
}

/** The group and every layer in it. */
export function deleteLayerGroup(
	document: EditorDocument,
	id: string,
): EditorDocument {
	const group = document.groups?.find((candidate) => candidate.id === id);
	if (!group) return document;
	const ids = new Set(group.layerIds);
	const deleted = document.layers.filter((layer) => ids.has(layer.id));
	const next = {
		...document,
		layers: document.layers.filter((layer) => !ids.has(layer.id)),
		groups: (document.groups ?? []).filter((candidate) => candidate !== group),
	};
	return resequenceAfterDelete(detachInvalidBindings(next), deleted);
}

export const LAYER_NAME_MAX_LENGTH = 40;

export function layerName(text: string): string | null {
	return text.trim().slice(0, LAYER_NAME_MAX_LENGTH).trim() || null;
}

export function renameLayer(
	document: EditorDocument,
	id: string,
	text: string,
): EditorDocument {
	const target = findLayer(document, id);
	if (!target) return document;
	const name = layerName(text);
	if (name === null) {
		if (target.name === undefined) return document;
		const { name: _, ...rest } = target;
		return replaceLayer(document, target, rest as Layer);
	}
	if (name === target.name) return document;
	return replaceLayer(document, target, { ...target, name });
}

export const GROUP_NAME_MAX_LENGTH = 40;

export function groupName(text: string): string | null {
	return text.trim().slice(0, GROUP_NAME_MAX_LENGTH).trim() || null;
}

export function renameLayerGroup(
	document: EditorDocument,
	id: string,
	text: string,
): EditorDocument {
	const name = groupName(text);
	const group = document.groups?.find((candidate) => candidate.id === id);
	if (!group || !name || name === group.name) return document;
	return {
		...document,
		groups: (document.groups ?? []).map((candidate) =>
			candidate === group ? { ...group, name } : candidate,
		),
	};
}

function unlockedIds(document: EditorDocument, ids: readonly string[]) {
	const wanted = new Set(ids);
	return document.layers
		.filter((layer) => !layer.locked && wanted.has(layer.id))
		.map((layer) => layer.id);
}

/**
 * `ids` and every layer of the groups they take whole, hidden and locked ones
 * too: selecting a group in the Layers list leaves those out.
 */
export function withWholeGroups(
	document: EditorDocument,
	ids: readonly string[],
): ReadonlySet<string> {
	const taken = new Set(unlockedIds(document, ids));
	const wanted = new Set(ids);
	const byId = new Map(document.layers.map((layer) => [layer.id, layer]));
	for (const { layerIds } of document.groups ?? []) {
		if (!layerIds.some((id) => taken.has(id))) continue;
		const whole = layerIds.every((id) => {
			const layer = byId.get(id);
			return !layer || layer.locked || layer.hidden || taken.has(id);
		});
		if (whole) for (const id of layerIds) wanted.add(id);
	}
	return wanted;
}

/**
 * The layers a copy of `ids` takes, bottom to top as the document has them: the
 * unlocked ones, and the locked redactions among `ids` or in a group copied
 * whole, so what they hide stays hidden. None when all of `ids` are locked.
 */
export function layersToCopy(
	document: EditorDocument,
	ids: readonly string[],
): Layer[] {
	const taken = new Set(unlockedIds(document, ids));
	if (taken.size === 0) return [];
	const wanted = withWholeGroups(document, ids);
	return document.layers.filter(
		(layer) =>
			taken.has(layer.id) ||
			(layer.locked && layer.type === "redaction" && wanted.has(layer.id)),
	);
}

/**
 * The layers moving, scaling, or turning `ids` takes along, bottom to top: the
 * unlocked ones in `ids`, and each locked redaction `layersToCopy` brings along
 * unless it lies only over stationary locked layers beneath it.
 */
export function layersToMove(
	document: EditorDocument,
	ids: readonly string[],
	boxOf: (layer: Layer) => Box,
): Layer[] {
	const candidates = layersToCopy(document, ids);
	if (!candidates.some((layer) => layer.locked)) return candidates;
	const moving = new Set(unlockedIds(document, ids));
	const boxes = new Map<string, Box>();
	const boxFor = (layer: Layer) => {
		let box = boxes.get(layer.id);
		if (!box) {
			box = boxOf(layer);
			boxes.set(layer.id, box);
		}
		return box;
	};
	return candidates.filter((layer) => {
		if (!layer.locked) return true;
		const index = document.layers.indexOf(layer);
		const corners = boxCorners(layer.transform, boxFor(layer));
		let coversLocked = false;
		for (let under = 0; under < index; under++) {
			const covered = document.layers[under];
			if (
				covered.hidden ||
				covered.type === "redaction" ||
				(!moving.has(covered.id) && !covered.locked) ||
				!liesOver(corners, covered.transform, boxFor(covered))
			) {
				continue;
			}
			if (moving.has(covered.id)) return true;
			coversLocked = true;
		}
		return !coversLocked;
	});
}

// Only unlocked layers move with a group, and a redaction left behind would
// uncover what it hides.
function unlockedCopy<T extends Layer>(layer: T): T {
	return layer.locked ? { ...layer, locked: false } : layer;
}

function segmentHitsBox(
	ax: number,
	ay: number,
	bx: number,
	by: number,
	halfWidth: number,
	halfHeight: number,
): boolean {
	let t0 = 0;
	let t1 = 1;
	const dx = bx - ax;
	const dy = by - ay;
	const clip = (p: number, q: number): boolean => {
		if (p === 0) return q >= 0;
		const r = q / p;
		if (p < 0) {
			if (r > t1) return false;
			if (r > t0) t0 = r;
		} else {
			if (r < t0) return false;
			if (r < t1) t1 = r;
		}
		return true;
	};
	return (
		clip(-dx, ax + halfWidth) &&
		clip(dx, halfWidth - ax) &&
		clip(-dy, ay + halfHeight) &&
		clip(dy, halfHeight - ay)
	);
}

function redactionOverlapsLayer(
	redaction: RedactionLayer,
	redactionBox: Box,
	redactionCorners: readonly Point[],
	under: Layer,
	underBox: Box,
): boolean {
	// Test both layers' axes (full OBB SAT) so rotated boxes near a diagonal
	// corner don't falsely overlap.
	if (
		!liesOver(redactionCorners, under.transform, underBox) ||
		!liesOver(
			boxCorners(under.transform, underBox),
			redaction.transform,
			redactionBox,
		)
	) {
		return false;
	}
	if (redaction.shape !== "strokes") return true;
	const redactionScale = Math.max(
		redaction.transform.scaleX,
		redaction.transform.scaleY,
	);
	for (const stroke of redaction.strokes) {
		if (stroke.type !== "pen" || stroke.points.length < 2) continue;
		const radiusDoc = (stroke.width / 2) * redactionScale;
		const halfWidth = underBox.halfWidth + radiusDoc / under.transform.scaleX;
		const halfHeight = underBox.halfHeight + radiusDoc / under.transform.scaleY;
		let prev = toLayerSpace(
			under.transform,
			toDocumentSpace(redaction.transform, {
				x: stroke.points[0],
				y: stroke.points[1],
			}),
		);
		if (stroke.points.length === 2) {
			if (Math.abs(prev.x) <= halfWidth && Math.abs(prev.y) <= halfHeight) {
				return true;
			}
			continue;
		}
		for (let i = 2; i < stroke.points.length; i += 2) {
			const next = toLayerSpace(
				under.transform,
				toDocumentSpace(redaction.transform, {
					x: stroke.points[i],
					y: stroke.points[i + 1],
				}),
			);
			if (
				segmentHitsBox(prev.x, prev.y, next.x, next.y, halfWidth, halfHeight)
			) {
				return true;
			}
			prev = next;
		}
	}
	return false;
}

/**
 * Visible redactions in `document` not already in `included` that sit above
 * and overlap at least one visible non-redaction layer in `included`, returned
 * bottom to top.
 */
export function overlappingRedactionsAbove(
	document: EditorDocument,
	included: readonly Layer[],
	boxOf: (layer: Layer) => Box,
): RedactionLayer[] {
	if (included.length === 0) return [];
	const includedIds = new Set(included.map((layer) => layer.id));
	const below: { layer: Layer; box: Box }[] = [];
	const covers: RedactionLayer[] = [];
	for (const layer of document.layers) {
		if (includedIds.has(layer.id)) {
			if (!layer.hidden && layer.type !== "redaction") {
				below.push({ layer, box: boxOf(layer) });
			}
			continue;
		}
		if (layer.hidden || layer.type !== "redaction" || below.length === 0) {
			continue;
		}
		const redactionBox = boxOf(layer);
		const redactionCorners = boxCorners(layer.transform, redactionBox);
		if (
			below.some(({ layer: under, box: underBox }) =>
				redactionOverlapsLayer(
					layer,
					redactionBox,
					redactionCorners,
					under,
					underBox,
				),
			)
		) {
			covers.push(layer);
		}
	}
	return covers;
}

export type DuplicateExtraOptions = {
	extraRedactionIds?: readonly string[];
	reuseCopyIds?: ReadonlyMap<string, string>;
};

function layersWithExtraRedactions(
	document: EditorDocument,
	sources: readonly Layer[],
	extraRedactionIds?: readonly string[],
): Layer[] {
	if (!extraRedactionIds || extraRedactionIds.length === 0) return [...sources];
	const sourceIds = new Set(sources.map((layer) => layer.id));
	const extra = new Set(extraRedactionIds);
	return document.layers.filter(
		(layer) =>
			sourceIds.has(layer.id) ||
			(!layer.hidden && layer.type === "redaction" && extra.has(layer.id)),
	);
}

/** The group whose unlocked layers are exactly the unlocked layers in `ids`. */
export function groupOfLayers(
	document: EditorDocument,
	ids: readonly string[],
): LayerGroup | undefined {
	const unlocked = unlockedIds(document, ids);
	if (unlocked.length === 0) return undefined;
	const key = unlocked.join(" ");
	return document.groups?.find(
		(group) => unlockedIds(document, group.layerIds).join(" ") === key,
	);
}

/** The one name the header and inspector give `layers`. */
export function selectionTitle(
	document: EditorDocument,
	layers: readonly Layer[],
): string {
	if (layers.length === 1) return layers[0].name ?? layerKindName(layers[0]);
	const ids = layers.map((layer) => layer.id);
	const group = document.groups?.find((candidate) =>
		ids.every((id) => candidate.layerIds.includes(id)),
	);
	// A group locked throughout has no unlocked layers to match, so it's whole
	// only with all of its layers.
	const whole =
		group &&
		(group.layerIds.length === ids.length ||
			groupOfLayers(document, ids) === group);
	return whole ? group.name : `${layers.length} layers`;
}

/**
 * The unlocked layers of each group that a tap on any of them selects whole.
 * Find's are left out, so that one false positive can be deleted.
 */
export function groupsSelectedWhole(document: EditorDocument): Layer[][] {
	return (document.groups ?? []).flatMap((group) => {
		if (group.from === "find") return [];
		const ids = new Set(group.layerIds);
		const unlocked = document.layers.filter(
			(layer) => !layer.locked && ids.has(layer.id),
		);
		return unlocked.length >= 2 ? [unlocked] : [];
	});
}

function nextGroupName(groups: readonly LayerGroup[]): string {
	const names = new Set(groups.map((group) => group.name));
	let n = 1;
	while (names.has(`Group ${n}`)) n++;
	return `Group ${n}`;
}

/**
 * Groups the unlocked layers in `ids`, if two or more not already grouped, taking them out of other
 * groups and gathering them at the topmost one's place in the stack.
 */
export function groupLayers(
	document: EditorDocument,
	ids: readonly string[],
): { document: EditorDocument; groupId: string | null } {
	const members = new Set(unlockedIds(document, ids));
	if (members.size < 2 || groupOfLayers(document, ids)) {
		return { document, groupId: null };
	}
	const gathered = document.layers.filter((layer) => members.has(layer.id));
	const top = gathered[gathered.length - 1];
	const layers = document.layers.flatMap((layer) =>
		layer === top ? gathered : members.has(layer.id) ? [] : [layer],
	);
	const others = (document.groups ?? []).flatMap((group) => {
		const layerIds = group.layerIds.filter((id) => !members.has(id));
		return layerIds.length >= 2 ? [{ ...group, layerIds }] : [];
	});
	const group = createLayerGroup(
		nextGroupName(others),
		gathered.map((layer) => layer.id),
	);
	return {
		document: { ...document, layers, groups: [...others, group] },
		groupId: group.id,
	};
}

/** Dissolves the group, leaving its layers where they are. */
export function ungroupLayers(
	document: EditorDocument,
	id: string,
): EditorDocument {
	const groups = document.groups ?? [];
	if (!groups.some((group) => group.id === id)) return document;
	return { ...document, groups: groups.filter((group) => group.id !== id) };
}

/**
 * Moves a row of the Layers list, a layer or a whole group, directly above the
 * topmost layer of the row `belowId`, or to the bottom for null. A group's
 * layers come together, in order.
 */
export function moveLayerEntry(
	document: EditorDocument,
	id: string,
	belowId: string | null,
): EditorDocument {
	const { layers, groups } = document;
	const idsOf = (entryId: string) =>
		groups?.find((group) => group.id === entryId)?.layerIds ?? [entryId];
	const ids = idsOf(id);
	const moved = layers.filter((layer) => ids.includes(layer.id));
	const rest = layers.filter((layer) => !ids.includes(layer.id));
	const placeOf = (layerId: string) =>
		rest.findIndex((layer) => layer.id === layerId);
	const at =
		belowId === null ? 0 : Math.max(...idsOf(belowId).map(placeOf)) + 1;
	if (belowId !== null && at === 0) return document;
	return withStack(document, [
		...rest.slice(0, at),
		...moved,
		...rest.slice(at),
	]);
}

/**
 * Moves a layer directly above another of its group, or to the group's bottom
 * for null, among the places in the stack the group already holds.
 */
export function moveLayerInGroup(
	document: EditorDocument,
	id: string,
	belowId: string | null,
): EditorDocument {
	const { layers, groups } = document;
	const group = groups?.find((candidate) => candidate.layerIds.includes(id));
	if (!group) return document;
	const inGroup = (layer: Layer) => group.layerIds.includes(layer.id);
	const members = layers.filter(inGroup);
	const rest = members.filter((layer) => layer.id !== id);
	const at = rest.findIndex((layer) => layer.id === belowId) + 1;
	if (belowId !== null && at === 0) return document;
	const reordered = [
		...rest.slice(0, at),
		...members.filter((layer) => layer.id === id),
		...rest.slice(at),
	];
	let place = 0;
	return withStack(
		document,
		layers.map((layer) => (inGroup(layer) ? reordered[place++] : layer)),
	);
}

function withStack(document: EditorDocument, layers: Layer[]): EditorDocument {
	return layers.every((layer, index) => layer === document.layers[index])
		? document
		: withLayers(document, layers);
}

export function transformLayer(
	document: EditorDocument,
	id: string,
	transform: Transform,
	boxOf: (layer: Layer) => Box,
	holdSpotOffset?: Point,
): EditorDocument {
	const target = findUnlockedLayer(document, id);
	if (!target) return document;
	const moved = moveLayerTransform(target, transform, holdSpotOffset);
	if (moved === target) return document;
	const bound = isBoundLine(moved);
	const next = replaceLayer(
		document,
		target,
		bound ? detachLineBindings(moved) : moved,
	);
	return strengthenRedactions(
		document,
		bound ? next : recomputeBoundLines(next, [id], boxOf),
		boxOf,
	);
}

/**
 * Like `transformLayer`, for a box resized by its handles, a redaction's or a
 * shape's: its size changes, and its center moves with the sides that did.
 * A line's length is `width`, and its ends turn it too.
 */
export function resizeBox(
	document: EditorDocument,
	id: string,
	transform: Transform,
	width: number,
	height: number,
	boxOf: (layer: Layer) => Box,
): EditorDocument {
	const target = findUnlockedLayer(document, id);
	const resized = target && resizeLayerBox(target, transform, width, height);
	if (!target || !resized) return document;
	const next = replaceLayer(document, target, resized);
	return strengthenRedactions(
		document,
		recomputeBoundLines(next, [id], boxOf),
		boxOf,
	);
}

/** Commits a layer's custom on-canvas control handle (`point` in layer units). */
export function setControlPoint(
	document: EditorDocument,
	id: string,
	point: Point,
): EditorDocument {
	const target = findUnlockedLayer(document, id);
	const updated = target && setLayerControl(target, point);
	if (!target || !updated) return document;
	return replaceLayer(document, target, updated);
}

export function setLayerResizable(
	document: EditorDocument,
	id: string,
	resizable: boolean,
): EditorDocument {
	const target = findUnlockedLayer(document, id);
	if (
		(target?.type !== "image" && target?.type !== "text") ||
		target.resizable === resizable
	) {
		return document;
	}
	return replaceLayer(document, target, { ...target, resizable });
}

/**
 * Fades each unlocked layer in `ids` but a redaction to `opacity`, 0 to 1.
 * Opaque drops the field, so an unfaded layer saves as it always has.
 */
export function setLayersOpacity(
	document: EditorDocument,
	ids: readonly string[],
	opacity: number,
): EditorDocument {
	const chosen = new Set(ids);
	const clamped = Math.min(1, Math.max(0, opacity));
	let changed = false;
	const layers = document.layers.map((layer) => {
		if (
			!chosen.has(layer.id) ||
			layer.locked ||
			layer.type === "redaction" ||
			(layer.opacity ?? 1) === clamped
		) {
			return layer;
		}
		changed = true;
		const { opacity: _, ...rest } = layer;
		return (clamped === 1 ? rest : { ...rest, opacity: clamped }) as Layer;
	});
	return changed ? withLayers(document, layers) : document;
}

/**
 * Blends each unlocked layer in `ids` that supports blending to `blend`.
 * Normal drops the field, so an unblended layer saves as it always has.
 */
export function setLayersBlend(
	document: EditorDocument,
	ids: readonly string[],
	blend: LayerBlendMode,
): EditorDocument {
	const chosen = new Set(ids);
	let changed = false;
	const layers = document.layers.map((layer) => {
		if (
			!chosen.has(layer.id) ||
			layer.locked ||
			!supportsBlendMode(layer.type) ||
			layerBlendMode(layer) === blend
		) {
			return layer;
		}
		changed = true;
		const { blend: _, ...rest } = layer;
		return (blend === "normal" ? rest : { ...rest, blend }) as Layer;
	});
	return changed ? withLayers(document, layers) : document;
}

/** Moves a layer by a document-space offset. */
export function nudgeLayer(
	document: EditorDocument,
	id: string,
	dx: number,
	dy: number,
	boxOf: (layer: Layer) => Box,
): EditorDocument {
	const target = findUnlockedLayer(document, id);
	if (!target || (dx === 0 && dy === 0)) return document;
	const { x, y } = target.transform;
	const bound = isBoundLine(target);
	const moved = bound ? detachLineBindings(target) : target;
	const next = replaceLayer(document, target, {
		...moved,
		transform: { ...target.transform, x: x + dx, y: y + dy },
	});
	return bound ? next : recomputeBoundLines(next, [id], boxOf);
}

export function deleteLayers(
	document: EditorDocument,
	ids: readonly string[],
): EditorDocument {
	if (ids.length === 0) return document;
	const doomed = new Set(ids);
	const deleted = document.layers.filter((layer) => doomed.has(layer.id));
	if (deleted.length === 0) return document;
	const next = withLayers(
		document,
		document.layers.filter((layer) => !doomed.has(layer.id)),
	);
	return resequenceAfterDelete(detachInvalidBindings(next), deleted);
}

// Each group whose unlocked layers are all in `copied`, with the layers of it
// that are, bottom to top.
function groupsCopiedWhole(
	document: EditorDocument,
	copied: ReadonlySet<string>,
): LayerGroup[] {
	return (document.groups ?? []).flatMap((group) => {
		const unlocked = unlockedIds(document, group.layerIds);
		if (unlocked.length === 0 || !unlocked.every((id) => copied.has(id))) {
			return [];
		}
		const members = new Set(group.layerIds);
		const layerIds = document.layers
			.filter(({ id }) => members.has(id) && copied.has(id))
			.map(({ id }) => id);
		return [{ ...group, layerIds }];
	});
}

function groupsForCopies(
	document: EditorDocument,
	newIds: ReadonlyMap<string, string>,
): LayerGroup[] {
	return groupsCopiedWhole(document, new Set(newIds.keys())).flatMap(
		({ name, layerIds, from }) =>
			layerIds.length >= 2
				? [
						createLayerGroup(
							name,
							layerIds.flatMap((id) => newIds.get(id) ?? []),
							from,
						),
					]
				: [],
	);
}

/**
 * Duplicates the layers a copy of `ids` takes, all on top in their bottom-to-top
 * document order and all offset by the largest distance any would get alone,
 * preserving any group whose unlocked layers are all included.
 * Returns the document itself when nothing matches, and the new copies' ids for
 * the store to select.
 */
export function duplicateLayers(
	document: EditorDocument,
	ids: readonly string[],
	options?: DuplicateExtraOptions,
): { document: EditorDocument; copyIds: string[] } {
	const baseSources = layersToCopy(document, ids);
	if (baseSources.length === 0) return { document, copyIds: [] };
	// Offsets of their own would slide a redaction off what it covers, and an
	// arrow off what it points at. Keep the base selection's offset so including
	// left-out redactions never shifts the copies already placed.
	const distance = Math.max(...baseSources.map(duplicateDistance));
	const sources = layersWithExtraRedactions(
		document,
		baseSources,
		options?.extraRedactionIds,
	);
	const pairs = sources.map((source) => {
		const copy = duplicateLayer(unlockedCopy(source), distance);
		const reusedId = options?.reuseCopyIds?.get(source.id);
		return {
			source,
			copy: reusedId === undefined ? copy : { ...copy, id: reusedId },
		};
	});
	const idMap = new Map(pairs.map(({ source, copy }) => [source.id, copy.id]));
	const copies = renumberCopiedBadges(
		document,
		remapBindingsOnDuplicate(
			pairs.map(({ copy }) => copy),
			idMap,
		),
	);
	return {
		document: {
			...withLayers(document, [...document.layers, ...copies]),
			groups: [...(document.groups ?? []), ...groupsForCopies(document, idMap)],
		},
		copyIds: copies.map((copy) => copy.id),
	};
}

/**
 * Duplicates the layers a copy of `ids` takes with `change` applied directly (no
 * diagonal offset), preserving any group whose unlocked layers are all included.
 * Copies are inserted immediately above the topmost layer copied. Returns the
 * document itself when nothing would move or duplicate.
 */
export function duplicateLayersAt(
	document: EditorDocument,
	ids: readonly string[],
	change: GroupTransformChange,
	boxOf: (layer: Layer) => Box,
	options?: DuplicateExtraOptions,
): { document: EditorDocument; copyIds: string[] } {
	if (
		ids.length === 0 ||
		(change.dx === 0 &&
			change.dy === 0 &&
			change.scale === 1 &&
			change.rotation === 0)
	) {
		return { document, copyIds: [] };
	}
	const baseSources = layersToCopy(document, ids);
	if (baseSources.length === 0) return { document, copyIds: [] };
	const sources = layersWithExtraRedactions(
		document,
		baseSources,
		options?.extraRedactionIds,
	);
	const newIds = new Map(
		sources.map((layer) => [
			layer.id,
			options?.reuseCopyIds?.get(layer.id) ?? createLayerId(layer.type),
		]),
	);
	const remapped = remapBindingsOnDuplicate(
		sources.map((layer) => {
			const moved = transformLayerAbout(unlockedCopy(layer), change);
			return {
				...moved,
				id: newIds.get(layer.id) ?? createLayerId(layer.type),
			};
		}),
		newIds,
	);
	const copies = renumberCopiedBadges(document, remapped);
	const index = document.layers.indexOf(sources[sources.length - 1]) + 1;
	const layers = [
		...document.layers.slice(0, index),
		...copies,
		...document.layers.slice(index),
	];
	const copyIds = copies.map((copy) => copy.id);
	const next = {
		...withLayers(document, layers),
		groups: [...(document.groups ?? []), ...groupsForCopies(document, newIds)],
	};
	return {
		document: recomputeBoundLines(next, copyIds, boxOf),
		copyIds,
	};
}

/** Layers bottom to top, with each group whose unlocked layers all came along. */
export type CopiedLayers = { layers: Layer[]; groups: LayerGroup[] };

export function copyLayers(
	document: EditorDocument,
	ids: readonly string[],
): CopiedLayers | null {
	const layers = layersToCopy(document, ids);
	if (layers.length === 0) return null;
	return {
		layers: layers.map(unlockedCopy),
		groups: groupsCopiedWhole(document, new Set(layers.map(({ id }) => id))),
	};
}

/**
 * Like `copyLayers`, plus any visible redactions above the selection that
 * overlap it (unlocked, in document order), for kits and the clipboard Include
 * action.
 */
export function copyLayersWithRedactions(
	document: EditorDocument,
	ids: readonly string[],
	boxOf: (layer: Layer) => Box,
): CopiedLayers | null {
	const base = layersToCopy(document, ids);
	if (base.length === 0) return null;
	const covers = overlappingRedactionsAbove(document, base, boxOf);
	const included = new Set([
		...base.map((layer) => layer.id),
		...covers.map((layer) => layer.id),
	]);
	const layers = document.layers.filter((layer) => included.has(layer.id));
	return {
		layers: layers.map(unlockedCopy),
		groups: groupsCopiedWhole(document, included),
	};
}

/**
 * Adds copies of `copied` with new ids above the topmost layer in `aboveIds`,
 * or on top. They keep their place if their bounds together fit on the
 * canvas, and are otherwise centered on it together.
 */
export function pasteLayers(
	document: EditorDocument,
	copied: CopiedLayers,
	aboveIds: readonly string[],
	boxOf: (layer: Layer) => Box,
): { document: EditorDocument; pastedIds: string[] } {
	const { dx, dy } = pasteOffset(document, copied.layers, boxOf);
	const newIds = new Map(
		copied.layers.map((layer) => [layer.id, createLayerId(layer.type)]),
	);
	const remapped = remapBindingsOnDuplicate(
		copied.layers.map((layer) => ({
			...layer,
			id: newIds.get(layer.id) ?? layer.id,
			transform: {
				...layer.transform,
				x: layer.transform.x + dx,
				y: layer.transform.y + dy,
			},
		})),
		newIds,
	);
	const pasted = renumberCopiedBadges(document, remapped);
	const groups = copied.groups.map((group) =>
		createLayerGroup(
			group.name,
			group.layerIds.flatMap((id) => newIds.get(id) ?? []),
			group.from,
		),
	);
	const above = new Set(aboveIds);
	const topmost = document.layers.reduce(
		(top, layer, i) => (above.has(layer.id) ? i : top),
		-1,
	);
	const index = topmost === -1 ? document.layers.length : topmost + 1;
	return {
		document: {
			...document,
			layers: [
				...document.layers.slice(0, index),
				...pasted,
				...document.layers.slice(index),
			],
			groups: [...(document.groups ?? []), ...groups],
		},
		pastedIds: pasted.map((layer) => layer.id),
	};
}

function pasteOffset(
	canvas: Pick<EditorDocument, "width" | "height">,
	layers: readonly Layer[],
	boxOf: (layer: Layer) => Box,
): { dx: number; dy: number } {
	const bounds = layers.map((layer) => {
		const { halfWidth, halfHeight } = boundingBox(
			layer.transform,
			boxOf(layer),
		);
		const { x, y } = layer.transform;
		return [x - halfWidth, y - halfHeight, x + halfWidth, y + halfHeight];
	});
	const left = Math.min(...bounds.map((box) => box[0]));
	const top = Math.min(...bounds.map((box) => box[1]));
	const right = Math.max(...bounds.map((box) => box[2]));
	const bottom = Math.max(...bounds.map((box) => box[3]));
	if (
		left >= 0 &&
		top >= 0 &&
		right <= canvas.width &&
		bottom <= canvas.height
	) {
		return { dx: 0, dy: 0 };
	}
	return {
		dx: (canvas.width - left - right) / 2,
		dy: (canvas.height - top - bottom) / 2,
	};
}

export function canArrangeLayers(
	layers: readonly Layer[],
	ids: readonly string[],
	direction: "forward" | "backward",
): boolean {
	if (ids.length === 0) return false;
	const selected = new Set(ids);
	let seenSelected = false;
	let seenUnselected = false;
	for (const layer of layers) {
		if (layer.locked) continue;
		if (selected.has(layer.id)) {
			if (direction === "backward" && seenUnselected) return true;
			seenSelected = true;
		} else {
			if (direction === "forward" && seenSelected) return true;
			seenUnselected = true;
		}
	}
	return false;
}

/**
 * Moves the unlocked layers in `ids` forward, backward, to front, or to back
 * while keeping their relative order. Locked layers stay at their indices.
 */
export function arrangeLayers(
	document: EditorDocument,
	ids: readonly string[],
	move: ArrangeMove,
): EditorDocument {
	if (ids.length === 0) return document;
	const selected = new Set(ids);
	const unlocked = document.layers.filter((layer) => !layer.locked);
	if (!unlocked.some((layer) => selected.has(layer.id))) return document;

	let nextUnlocked: Layer[];
	if (move === "front") {
		nextUnlocked = [
			...unlocked.filter((layer) => !selected.has(layer.id)),
			...unlocked.filter((layer) => selected.has(layer.id)),
		];
	} else if (move === "back") {
		nextUnlocked = [
			...unlocked.filter((layer) => selected.has(layer.id)),
			...unlocked.filter((layer) => !selected.has(layer.id)),
		];
	} else if (move === "forward") {
		nextUnlocked = unlocked.slice();
		for (let i = nextUnlocked.length - 2; i >= 0; i--) {
			if (
				selected.has(nextUnlocked[i].id) &&
				!selected.has(nextUnlocked[i + 1].id)
			) {
				[nextUnlocked[i], nextUnlocked[i + 1]] = [
					nextUnlocked[i + 1],
					nextUnlocked[i],
				];
			}
		}
	} else {
		nextUnlocked = unlocked.slice();
		for (let i = 1; i < nextUnlocked.length; i++) {
			if (
				selected.has(nextUnlocked[i].id) &&
				!selected.has(nextUnlocked[i - 1].id)
			) {
				[nextUnlocked[i - 1], nextUnlocked[i]] = [
					nextUnlocked[i],
					nextUnlocked[i - 1],
				];
			}
		}
	}

	if (nextUnlocked.every((layer, index) => layer === unlocked[index])) {
		return document;
	}
	let cursor = 0;
	const nextLayers = document.layers.map((layer) =>
		layer.locked ? layer : nextUnlocked[cursor++],
	);
	return withLayers(document, nextLayers);
}

export function syncMovedLayers(
	document: EditorDocument,
	movedIds: ReadonlySet<string>,
	boxOf: (layer: Layer) => Box,
): EditorDocument {
	const detached = detachFreeBoundLines(document.layers, movedIds);
	const next =
		detached === document.layers ? document : withLayers(document, detached);
	return recomputeBoundLines(next, movedIds, boxOf);
}

export function nudgeLayers(
	document: EditorDocument,
	ids: readonly string[],
	dx: number,
	dy: number,
	boxOf: (layer: Layer) => Box,
): EditorDocument {
	if (ids.length === 0 || (dx === 0 && dy === 0)) return document;
	const movedIds = new Set(
		layersToMove(document, ids, boxOf).map((layer) => layer.id),
	);
	if (movedIds.size === 0) return document;
	const nextLayers = document.layers.map((layer) => {
		if (!movedIds.has(layer.id)) return layer;
		return {
			...layer,
			transform: {
				...layer.transform,
				x: layer.transform.x + dx,
				y: layer.transform.y + dy,
			},
		};
	});
	const detached = detachFreeBoundLines(nextLayers, movedIds);
	const next = withLayers(document, detached);
	return recomputeBoundLines(next, movedIds, boxOf);
}

export function transformLayers(
	document: EditorDocument,
	ids: readonly string[],
	change: GroupTransformChange,
	boxOf: (layer: Layer) => Box,
): EditorDocument {
	if (
		ids.length === 0 ||
		(change.dx === 0 &&
			change.dy === 0 &&
			change.scale === 1 &&
			change.rotation === 0)
	) {
		return document;
	}
	const targets = new Set(
		layersToMove(document, ids, boxOf).map((layer) => layer.id),
	);
	if (targets.size === 0) return document;
	const movedIds = new Set<string>();
	let changed = false;
	const nextLayers = document.layers.map((layer) => {
		if (!targets.has(layer.id)) return layer;
		const next = transformLayerAbout(layer, change);
		if (next !== layer) {
			changed = true;
			movedIds.add(layer.id);
		}
		return next;
	});
	if (!changed) return document;
	const detached = detachFreeBoundLines(nextLayers, movedIds);
	const next = withLayers(document, detached);
	return strengthenRedactions(
		document,
		recomputeBoundLines(next, movedIds, boxOf),
		boxOf,
	);
}

function restyleLayer(
	document: EditorDocument,
	id: string,
	{ color, effect, width, font, align }: LayerRestyle,
	boxOf: (layer: Layer) => Box,
): EditorDocument {
	const layer = findLayer(document, id);
	if (!layer || layer.locked) return document;
	switch (layer.type) {
		case "redaction":
			return effect
				? setRedactionEffect(
						document,
						id,
						typeof effect === "function" ? effect(layer) : effect,
					)
				: document;
		case "drawing":
			return restyleDrawing(document, id, { color, size: width });
		case "shape": {
			const styled = setShapeStyle(document, id, { color });
			return width === undefined ? styled : setShapeSize(styled, id, width);
		}
		case "text": {
			const textEdit: TextLayerEdit = {};
			if (color !== undefined) textEdit.color = color;
			if (font !== undefined) textEdit.font = font;
			if (align !== undefined) textEdit.align = align;
			return Object.keys(textEdit).length === 0
				? document
				: updateTextLayer(document, id, textEdit, boxOf);
		}
		default:
			return document;
	}
}

/**
 * Applies `patch` across every unlocked layer in `ids` that supports each field,
 * returning `document` itself when nothing changes.
 */
export function restyleLayers(
	document: EditorDocument,
	ids: readonly string[],
	patch: LayerRestyle,
	boxOf: (layer: Layer) => Box,
): EditorDocument {
	if (ids.length === 0) return document;
	return ids.reduce(
		(next, id) => restyleLayer(next, id, patch, boxOf),
		document,
	);
}

/**
 * Applies `style` across every unlocked layer in `ids` in one atomic document
 * update, returning `document` itself when nothing changes.
 */
export function pasteLayerStyle(
	document: EditorDocument,
	ids: readonly string[],
	style: CopiedLayerStyle,
	boxOf: (layer: Layer) => Box,
): EditorDocument {
	const pasted = [...new Set(ids)].reduce((next, id) => {
		// From `next`, since a window added to one photo can move the others.
		const layer = findUnlockedLayer(next, id);
		if (!layer) return next;
		const styled = applyLayerStyle(layer, style);
		return layer.type === "image" && styled.type === "image"
			? replacePhoto(next, layer, styled)
			: replaceLayer(next, layer, styled);
	}, document);
	return pasted === document
		? document
		: recomputeBoundLines(pasted, ids, boxOf);
}
