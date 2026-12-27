import { useLayoutEffect, useMemo } from "react";
import { type SharedValue, useSharedValue } from "react-native-reanimated";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import type {
	Box,
	GroupTransformChange,
	Point,
	Transform,
} from "../../document/geometry";
import {
	liesOver,
	normalizeAngle,
	scaleGrowth,
	toDocumentSpace,
	transformsEqual,
} from "../../document/geometry";
import {
	effectSize,
	effectStrengthForSize,
	enlargedEffectSize,
	type RedactionEffect,
	resizedEffectSize,
	strengthenedEffectSize,
	withEffectSize,
} from "../../layers/redaction/redaction";
import {
	type ConnectorPortTarget,
	connectorPortLocalPoint,
	lineEndpoints,
} from "../../layers/shape/connectorBindings";
import type { LineFrame } from "../../layers/shape/elbowRoute";
import type { ConnectorAnchor } from "../../layers/shape/shape";
import type { LiveTextMetrics } from "../../render/liveText";
import { showQueuedWrites } from "../live/useResting";
import {
	carryDrag,
	changeBetween,
	type DragKind,
	type DragPose,
} from "./carryDrag";
import type { GroupFrame } from "./groupSelection";
import type { ControlMode, HandleExtras, ResizeMode } from "./handleGeometry";
import {
	bendPoint,
	elbowBox,
	elbowHandle,
	type LineSides,
	type LiveElbow,
} from "./liveElbow";
import type { SpacingGuide } from "./snapping";
import {
	computeHeldControl,
	type GroupMember,
	groupElbowFrame,
	groupMemberPose,
	isUnchanged,
	type LiveEffectFloor,
	liveGroupFrame,
} from "./transformGestureMath";

type LiveConnectorPortState = {
	target: ConnectorPortTarget;
	activeAnchor: ConnectorAnchor;
};

type BoundEndpointSource = {
	id: string;
	anchor: ConnectorAnchor;
	transform: Transform;
	box: Box;
};

export type BoundLineSources = {
	start: BoundEndpointSource | null;
	end: BoundEndpointSource | null;
};

// `LiveTransform.activeId` while several layers are selected.
export const SELECTION_GROUP_ID = "__selection_group__";

const NO_GROUP_IDS: readonly string[] = [];
const NO_MEMBERS: readonly GroupMember[] = [];
export const NO_SPACING_GUIDES: readonly SpacingGuide[] = [];

// How far drags already committed have taken `groupMembers`, which a sync hasn't
// replaced yet: their scale, and how much they enlarged the redactions' effects.
type GroupCommitted = { scale: number; growth: number };

const NOTHING_COMMITTED: GroupCommitted = { scale: 1, growth: 1 };

// A redaction that holds still while layers under it are dragged, and gets
// stronger as they grow.
export type LiveCover = {
	id: string;
	// As `strengthenRedactions` will have left it after the drags so far.
	effect: RedactionEffect;
	// Its box, in document space.
	corners: readonly Point[];
	// The dragged layers below it: indices into `groupMembers`, or 0 for one alone.
	under: readonly number[];
};

export const NO_COVERS: readonly LiveCover[] = [];

type Pose = { transform: Transform; box: Box };

export type DragStart = DragPose & {
	controlMode: ControlMode;
	elbow: LiveElbow | null;
};

// What gestures write each frame and the active layer, or group, draws from; the
// document gets only the result. A sync leaves whatever `heldId` holds alone.
export type LiveTransform = {
	activeId: SharedValue<string | null>;
	heldId: SharedValue<string | null>;
	groupIds: SharedValue<readonly string[]>;
	// The members as the document has them, in `groupIds`' order.
	groupMembers: SharedValue<readonly GroupMember[]>;
	groupCommitted: SharedValue<GroupCommitted>;
	covers: SharedValue<readonly LiveCover[]>;
	// The selection's pose as the document has it, or as the last drag left it,
	// which is what the next commit measures growth and overlap from.
	coversFrom: SharedValue<Pose>;
	// Floor metadata for the active filtered redaction being resized alone.
	effectFloor: SharedValue<LiveEffectFloor | null>;
	// Where the drag under way began, and what it changes.
	dragFrom: SharedValue<DragStart>;
	dragKind: SharedValue<DragKind>;
	// Document-space shift before holding an aimed control spot in place; null while moving rigidly.
	dragHoldOffset: SharedValue<Point | null>;
	// Counts the times an undo or redo moved `dragFrom` under a drag.
	dragRestarts: SharedValue<number>;
	// The last undo or redo (`undos` in the store) that the values here include.
	undos: SharedValue<number>;
	groupStartX: SharedValue<number>;
	groupStartY: SharedValue<number>;
	groupStartRotation: SharedValue<number>;
	x: SharedValue<number>;
	y: SharedValue<number>;
	scaleX: SharedValue<number>;
	scaleY: SharedValue<number>;
	rotation: SharedValue<number>;
	// The selection box, as the UI thread can't lay out text to measure it.
	halfWidth: SharedValue<number>;
	halfHeight: SharedValue<number>;
	resizeMode: SharedValue<ResizeMode>;
	// Custom on-canvas `"control"` handle in layer-local units (a curve's
	// `(0, bend)`, the middle of an elbow's run, a callout's tail tip, etc.).
	controlMode: SharedValue<ControlMode>;
	controlX: SharedValue<number>;
	controlY: SharedValue<number>;
	controlActive: SharedValue<boolean>;
	// Chord half-length (`layer.length / 2`) for `"endpoints"` layers, separate
	// from `halfWidth` which may widen for angled curved/elbow tips.
	endpointHalfLength: SharedValue<number>;
	// Set while the active layer is an elbow. Its box and control follow from it.
	elbow: SharedValue<LiveElbow | null>;
	// Calibrated metrics for live UI-thread text reflow when `resizeMode === "textWidth"`.
	textMetrics: SharedValue<LiveTextMetrics | null>;
	// The document's lines a drag has snapped onto, vertical at x = `guideX`.
	guideX: SharedValue<number | null>;
	guideY: SharedValue<number | null>;
	// Equal-spacing gap brackets active while dragging beside/between siblings.
	spacingGuides: SharedValue<readonly SpacingGuide[]>;
	// True while an Alt-drag move is previewing a clone, leaving originals resting.
	duplicating: SharedValue<boolean>;
	// Active hovered connectable target & snapped port while dragging a connector endpoint.
	connectorPort: SharedValue<LiveConnectorPortState | null>;
};

export function useLiveTransform(): LiveTransform {
	const activeId = useSharedValue<string | null>(null);
	const heldId = useSharedValue<string | null>(null);
	const groupIds = useSharedValue<readonly string[]>(NO_GROUP_IDS);
	const groupMembers = useSharedValue<readonly GroupMember[]>(NO_MEMBERS);
	const groupCommitted = useSharedValue(NOTHING_COMMITTED);
	const covers = useSharedValue(NO_COVERS);
	const coversFrom = useSharedValue<Pose>({
		transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
		box: { halfWidth: 0, halfHeight: 0 },
	});
	const effectFloor = useSharedValue<LiveEffectFloor | null>(null);
	const dragFrom = useSharedValue<DragStart>({
		transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
		box: { halfWidth: 0, halfHeight: 0 },
		endpointHalfLength: 0,
		control: { x: 0, y: 0 },
		controlMode: "none",
		elbow: null,
	});
	const dragKind = useSharedValue<DragKind>("whole");
	const dragHoldOffset = useSharedValue<Point | null>(null);
	const dragRestarts = useSharedValue(0);
	const undos = useSharedValue(0);
	const groupStartX = useSharedValue(0);
	const groupStartY = useSharedValue(0);
	const groupStartRotation = useSharedValue(0);
	const x = useSharedValue(0);
	const y = useSharedValue(0);
	const scaleX = useSharedValue(1);
	const scaleY = useSharedValue(1);
	const rotation = useSharedValue(0);
	const halfWidth = useSharedValue(0);
	const halfHeight = useSharedValue(0);
	const resizeMode = useSharedValue<ResizeMode>("none");
	const controlMode = useSharedValue<ControlMode>("none");
	const controlX = useSharedValue(0);
	const controlY = useSharedValue(0);
	const controlActive = useSharedValue(false);
	const endpointHalfLength = useSharedValue(0);
	const elbow = useSharedValue<LiveElbow | null>(null);
	const textMetrics = useSharedValue<LiveTextMetrics | null>(null);
	const guideX = useSharedValue<number | null>(null);
	const guideY = useSharedValue<number | null>(null);
	const spacingGuides =
		useSharedValue<readonly SpacingGuide[]>(NO_SPACING_GUIDES);
	const duplicating = useSharedValue(false);
	const connectorPort = useSharedValue<LiveConnectorPortState | null>(null);
	return useMemo(
		() => ({
			activeId,
			heldId,
			groupIds,
			groupMembers,
			groupCommitted,
			covers,
			coversFrom,
			effectFloor,
			dragFrom,
			dragKind,
			dragHoldOffset,
			dragRestarts,
			undos,
			groupStartX,
			groupStartY,
			groupStartRotation,
			x,
			y,
			scaleX,
			scaleY,
			rotation,
			halfWidth,
			halfHeight,
			resizeMode,
			controlMode,
			controlX,
			controlY,
			controlActive,
			endpointHalfLength,
			elbow,
			textMetrics,
			guideX,
			guideY,
			spacingGuides,
			duplicating,
			connectorPort,
		}),
		[
			activeId,
			heldId,
			groupIds,
			groupMembers,
			groupCommitted,
			covers,
			coversFrom,
			effectFloor,
			dragFrom,
			dragKind,
			dragHoldOffset,
			dragRestarts,
			undos,
			groupStartX,
			groupStartY,
			groupStartRotation,
			x,
			y,
			scaleX,
			scaleY,
			rotation,
			halfWidth,
			halfHeight,
			resizeMode,
			controlMode,
			controlX,
			controlY,
			controlActive,
			endpointHalfLength,
			elbow,
			textMetrics,
			guideX,
			guideY,
			spacingGuides,
			duplicating,
			connectorPort,
		],
	);
}

export type LiveLayerState = {
	transform: Transform;
	box: Box;
	resizeMode: ResizeMode;
	controlMode?: ControlMode;
	control?: Point;
	endpointHalfLength?: number;
	elbow?: LiveElbow;
	textMetrics?: LiveTextMetrics | null;
	// The redactions that dragging it may strengthen.
	covers?: readonly LiveCover[];
	effectFloor?: LiveEffectFloor | null;
};

function writeLayer(live: LiveTransform, layer: LiveLayerState) {
	"worklet";
	live.x.value = layer.transform.x;
	live.y.value = layer.transform.y;
	live.scaleX.value = layer.transform.scaleX;
	live.scaleY.value = layer.transform.scaleY;
	live.rotation.value = layer.transform.rotation;
	live.halfWidth.value = layer.box.halfWidth;
	live.halfHeight.value = layer.box.halfHeight;
	live.resizeMode.value = layer.resizeMode;
	live.controlMode.value = layer.controlMode ?? "none";
	live.controlX.value = layer.control?.x ?? 0;
	live.controlY.value = layer.control?.y ?? 0;
	live.controlActive.value = false;
	live.endpointHalfLength.value =
		layer.endpointHalfLength ?? layer.box.halfWidth;
	live.elbow.value = layer.elbow ?? null;
	live.textMetrics.value = layer.textMetrics ?? null;
	live.covers.value = layer.covers ?? NO_COVERS;
	live.coversFrom.value = { transform: layer.transform, box: layer.box };
	live.effectFloor.value = layer.effectFloor ?? null;
}

function clearGroup(live: LiveTransform) {
	"worklet";
	live.groupIds.value = NO_GROUP_IDS;
	live.groupMembers.value = NO_MEMBERS;
}

function writeGroup(live: LiveTransform, { ids, members, state }: GroupFrame) {
	"worklet";
	writeLayer(live, state);
	live.groupStartX.value = state.transform.x;
	live.groupStartY.value = state.transform.y;
	live.groupStartRotation.value = state.transform.rotation;
	live.groupIds.value = ids;
	live.groupMembers.value = members;
	live.groupCommitted.value = NOTHING_COMMITTED;
}

function writeFrame(live: LiveTransform, frame: SelectionFrame) {
	"worklet";
	const { id, state, groupIds, groupMembers } = frame;
	if (id === null || !state) {
		clearGroup(live);
		live.covers.value = NO_COVERS;
		live.effectFloor.value = null;
	} else if (id === SELECTION_GROUP_ID) {
		writeGroup(live, { ids: groupIds, members: groupMembers, state });
	} else {
		writeLayer(live, state);
		clearGroup(live);
	}
}

export type SelectionFrame = {
	id: string | null;
	state: LiveLayerState | undefined;
	groupIds: readonly string[];
	groupMembers: readonly GroupMember[];
};

// Claims a layer picked on the UI thread before the selection reaches React.
export function holdLayer(
	live: LiveTransform,
	id: string,
	layer: LiveLayerState,
) {
	"worklet";
	writeLayer(live, layer);
	clearGroup(live);
	live.activeId.value = id;
	live.heldId.value = id;
}

// `holdLayer` for a whole group.
export function holdGroup(live: LiveTransform, group: GroupFrame) {
	"worklet";
	writeGroup(live, group);
	live.activeId.value = SELECTION_GROUP_ID;
	live.heldId.value = SELECTION_GROUP_ID;
}

export function readLiveTransform(live: LiveTransform): Transform {
	"worklet";
	return {
		x: live.x.value,
		y: live.y.value,
		scaleX: live.scaleX.value,
		scaleY: live.scaleY.value,
		rotation: live.rotation.value,
	};
}

export function readLiveBox(live: LiveTransform): Box {
	"worklet";
	return { halfWidth: live.halfWidth.value, halfHeight: live.halfHeight.value };
}

export function readLiveHandleExtras(live: LiveTransform): HandleExtras {
	"worklet";
	return {
		controlMode: live.controlMode.value,
		control: { x: live.controlX.value, y: live.controlY.value },
		endpointHalfLength:
			live.resizeMode.value === "endpoints"
				? live.endpointHalfLength.value
				: undefined,
	};
}

// The dragged group's member `id` as it was when `groupMembers` was written. A
// document value can't stand in for it: it may already hold an earlier drag's scale.
export function liveMemberOf(
	live: LiveTransform,
	id: string,
): GroupMember | undefined {
	"worklet";
	return live.activeId.value === SELECTION_GROUP_ID
		? live.groupMembers.value[live.groupIds.value.indexOf(id)]
		: undefined;
}

export function liveEndpointHalfLengthOf(
	live: LiveTransform,
	id: string,
	restingHalfLength: number,
): number {
	"worklet";
	if (live.activeId.value === id) return live.endpointHalfLength.value;
	const half = liveMemberOf(live, id)?.endpointHalfLength;
	return half === undefined ? restingHalfLength : half * live.scaleX.value;
}

export function liveBendOf(
	live: LiveTransform,
	id: string,
	restingBend: number,
): number {
	"worklet";
	if (live.activeId.value === id) {
		return live.elbow.value?.bend ?? live.controlY.value;
	}
	const member = liveMemberOf(live, id);
	const bend = member?.elbow?.bend ?? member?.control?.y;
	return bend === undefined ? restingBend : bend * live.scaleX.value;
}

export function liveElbowSides(
	live: LiveTransform,
	elbow: LiveElbow,
): LineSides {
	"worklet";
	return transformsEqual(readLiveTransform(live), elbow.attachedAt)
		? elbow.sides
		: elbow.movedSides;
}

export function liveElbowHandle(
	live: LiveTransform,
	elbow: LiveElbow,
): { middle: Point; bendAxis: Point | null } {
	"worklet";
	return elbowHandle(elbow, live.endpointHalfLength.value, elbow.bend, {
		rotation: live.rotation.value,
		...liveElbowSides(live, elbow),
	});
}

/** Measures the active elbow again. Call it after each write that moves the line. */
export function measureLiveElbow(live: LiveTransform) {
	"worklet";
	const elbow = live.elbow.value;
	if (elbow === null) return;
	const box = elbowBox(elbow, live.endpointHalfLength.value, elbow.bend, {
		rotation: live.rotation.value,
		...liveElbowSides(live, elbow),
	});
	const { middle, bendAxis } = liveElbowHandle(live, elbow);
	live.halfWidth.value = box.halfWidth;
	live.halfHeight.value = box.halfHeight;
	live.controlMode.value = bendAxis === null ? "none" : "bend";
	live.controlX.value = middle.x;
	live.controlY.value = middle.y;
}

export function readDragPose(live: LiveTransform): DragPose {
	"worklet";
	const elbow = live.elbow.value;
	return {
		transform: readLiveTransform(live),
		box: readLiveBox(live),
		endpointHalfLength: live.endpointHalfLength.value,
		control: elbow
			? bendPoint(elbow.bend, liveElbowHandle(live, elbow).bendAxis)
			: { x: live.controlX.value, y: live.controlY.value },
	};
}

export function readDragStart(live: LiveTransform): DragStart {
	"worklet";
	return {
		...readDragPose(live),
		controlMode: live.controlMode.value,
		elbow: live.elbow.value,
	};
}

function writeDragPose(live: LiveTransform, pose: DragPose) {
	"worklet";
	const { transform, box, control } = pose;
	live.x.value = transform.x;
	live.y.value = transform.y;
	live.scaleX.value = transform.scaleX;
	live.scaleY.value = transform.scaleY;
	live.rotation.value = transform.rotation;
	live.halfWidth.value = box.halfWidth;
	live.halfHeight.value = box.halfHeight;
	live.endpointHalfLength.value = pose.endpointHalfLength;
	const elbow = live.elbow.value;
	if (elbow === null) {
		live.controlX.value = control.x;
		live.controlY.value = control.y;
		return;
	}
	const axis = liveElbowHandle(live, elbow).bendAxis;
	if (axis) {
		const bend = control.x * axis.x + control.y * axis.y;
		live.elbow.value = { ...elbow, bend };
	}
	measureLiveElbow(live);
}

/** Puts what's dragged back where the drag began. */
export function undoDrag(live: LiveTransform) {
	"worklet";
	const start = live.dragFrom.value;
	live.elbow.value = start.elbow;
	live.controlMode.value = start.controlMode;
	live.dragHoldOffset.value = null;
	writeDragPose(live, start);
	live.controlActive.value = false;
	live.duplicating.value = false;
	live.guideX.value = null;
	live.guideY.value = null;
	live.spacingGuides.value = NO_SPACING_GUIDES;
	live.connectorPort.value = null;
}

// Puts what's dragged where an undo or redo left it, moved by as much as so far.
function restartDrag(live: LiveTransform, frame: SelectionFrame) {
	"worklet";
	const from = live.dragFrom.value;
	const to = readDragPose(live);
	const controlActive = live.controlActive.value;
	writeFrame(live, frame);
	const start = readDragStart(live);
	live.dragFrom.value = start;
	live.dragRestarts.value += 1;
	const carried = carryDrag(
		start,
		from,
		to,
		live.dragKind.value,
		live.connectorPort.value !== null,
	);
	const holdSpotOffset = live.dragHoldOffset.value;
	writeDragPose(
		live,
		holdSpotOffset !== null && start.controlMode === "point"
			? {
					...carried,
					control: computeHeldControl(
						start.controlMode,
						start.control,
						start.transform,
						carried.transform,
						holdSpotOffset,
					),
				}
			: carried,
	);
	live.controlActive.value = controlActive;
	live.guideX.value = null;
	live.guideY.value = null;
	live.spacingGuides.value = NO_SPACING_GUIDES;
}

function applySync(
	live: LiveTransform,
	frame: SelectionFrame,
	sent: SharedValue<number>,
	landed: number,
	undos: number,
	selectDragged: (id: number, ids: readonly string[], undos: number) => void,
	reselected: number,
) {
	"worklet";
	if (landed < sent.value) return;
	const { id, groupIds } = frame;
	const active = live.activeId.value;
	const dragging = active !== null && active === live.heldId.value;
	const undone = live.undos.value !== undos;
	if (dragging && undone) {
		const grouped = active === SELECTION_GROUP_ID;
		const ids = grouped ? live.groupIds.value : [active];
		if (
			id === active &&
			(!grouped ||
				(groupIds.every((one) => ids.includes(one)) &&
					(reselected === undos || groupIds.length === ids.length)))
		) {
			restartDrag(live, frame);
			live.undos.value = undos;
			return;
		}
		// An undo brings back its own selection. The drag goes on with the layers it
		// has, if they're still there: the render that selects them syncs again.
		if (reselected !== undos) {
			sent.value += 1;
			scheduleOnRN(selectDragged, sent.value, ids, undos);
			return;
		}
	}
	live.undos.value = undos;
	if (!dragging || id !== active) {
		live.duplicating.value = false;
		live.connectorPort.value = null;
		live.dragHoldOffset.value = null;
		writeFrame(live, frame);
	}
	live.activeId.value = id;
}

// Goes inside `<Canvas>`, whose own React tree commits some frames after the app's.
// The tree still on screen draws from `live` too, so a write from outside would move
// the selection ahead of every other layer. Skia queues the new tree's first draw on
// the UI thread before this layout effect runs, so queueing the write behind it
// shows both in one frame.
//
// A frame can come late, with more drags since. `sent` numbers what drags have sent the
// document and `landed` is the last of it in `frame`, so one that's behind is skipped:
// the render that brings `landed` level always syncs again, even if nothing changed.
//
// While a layer is dragged, only an undo or redo moves it: `undos` counts those.
export function SyncSelection({
	live,
	frame,
	sent,
	landed,
	undos,
	selectDragged,
	reselected,
}: {
	live: LiveTransform;
	frame: SelectionFrame;
	sent: SharedValue<number>;
	landed: number;
	undos: number;
	// Must be stable between renders.
	selectDragged: (id: number, ids: readonly string[], undos: number) => void;
	// The undo that `selectDragged` last answered.
	reselected: number;
}) {
	useLayoutEffect(() => {
		scheduleOnUI(
			applySync,
			live,
			frame,
			sent,
			landed,
			undos,
			selectDragged,
			reselected,
		);
		showQueuedWrites();
	}, [live, frame, sent, landed, undos, selectDragged, reselected]);
	return null;
}

function groupChangeAt(
	live: LiveTransform,
	{ x, y, scaleX, rotation }: Transform,
): GroupTransformChange {
	"worklet";
	const startX = live.groupStartX.value;
	const startY = live.groupStartY.value;
	return {
		pivot: { x: startX, y: startY },
		dx: x - startX,
		dy: y - startY,
		scale: scaleX,
		rotation: rotation - live.groupStartRotation.value,
	};
}

export function liveGroupChange(live: LiveTransform): GroupTransformChange {
	"worklet";
	return groupChangeAt(live, readLiveTransform(live));
}

/** What the drag has changed, and what had changed `groupMembers` as it began. */
export function liveDragChange(live: LiveTransform): {
	change: GroupTransformChange;
	before: GroupTransformChange;
} {
	"worklet";
	const from = live.dragFrom.value.transform;
	return {
		change: changeBetween(from, readLiveTransform(live)),
		before: groupChangeAt(live, from),
	};
}

function liveGroupGrowth(live: LiveTransform): number {
	"worklet";
	const { scale, growth } = live.groupCommitted.value;
	return enlargedEffectSize(growth, live.scaleX.value / scale);
}

// Where dragged layer `index` is with the selection posed at `selection`.
function coveredPose(
	live: LiveTransform,
	index: number,
	selection: Pose,
): Pose {
	"worklet";
	return live.activeId.value === SELECTION_GROUP_ID
		? groupMemberPose(
				live.groupMembers.value[index],
				groupChangeAt(live, selection.transform),
			)
		: selection;
}

// Matches `strengthenRedactions` for a commit of the selection as it is now.
function coveredSize(live: LiveTransform, cover: LiveCover): number {
	"worklet";
	const now = { transform: readLiveTransform(live), box: readLiveBox(live) };
	let growth = 1;
	for (const index of cover.under) {
		const from = coveredPose(live, index, live.coversFrom.value);
		if (!liesOver(cover.corners, from.transform, from.box)) continue;
		const to = coveredPose(live, index, now);
		growth = Math.max(growth, scaleGrowth(from.transform, to.transform));
	}
	const size = effectSize(cover.effect);
	return strengthenedEffectSize(size, size, growth);
}

function liveActiveFeatureSize(
	live: LiveTransform,
	floor: LiveEffectFloor,
): number {
	"worklet";
	if (floor.strokeWidth > 0) {
		return (
			floor.strokeWidth *
			Math.min(Math.abs(live.scaleX.value), Math.abs(live.scaleY.value))
		);
	}
	return (
		2 *
		Math.min(
			Math.abs(live.halfWidth.value * live.scaleX.value),
			Math.abs(live.halfHeight.value * live.scaleY.value),
		)
	);
}

/** Call it as a drag commits. */
export function noteCommitted(live: LiveTransform) {
	"worklet";
	live.covers.value = live.covers.value.map((cover) => ({
		...cover,
		effect: withEffectSize(cover.effect, coveredSize(live, cover)),
	}));
	live.coversFrom.value = {
		transform: readLiveTransform(live),
		box: readLiveBox(live),
	};
	const activeFloor = live.effectFloor.value;
	if (
		activeFloor &&
		live.activeId.value !== null &&
		live.activeId.value !== SELECTION_GROUP_ID
	) {
		const nowSize = liveActiveFeatureSize(live, activeFloor);
		const committedSize = resizedEffectSize(
			activeFloor.type,
			activeFloor.committedSize,
			activeFloor.beforeSize,
			nowSize,
			activeFloor.strength,
		);
		live.effectFloor.value = {
			...activeFloor,
			beforeSize: nowSize,
			committedSize,
			strength: effectStrengthForSize(
				activeFloor.type,
				committedSize,
				activeFloor.canvasSize,
				nowSize,
			),
		};
	}
	const prevGroupScale = live.groupCommitted.value.scale;
	const growth = liveGroupGrowth(live);
	if (
		live.activeId.value === SELECTION_GROUP_ID &&
		live.groupMembers.value.some((member) => member.effectFloor !== undefined)
	) {
		const groupScale = live.scaleX.value;
		const dragScale = groupScale / prevGroupScale;
		live.groupMembers.value = live.groupMembers.value.map((member) => {
			if (
				!member.effectFloor ||
				!member.effect ||
				member.effect.type !== member.effectFloor.type
			) {
				return member;
			}
			const beforeSize = member.effectFloor.beforeSize * prevGroupScale;
			const nowSize = member.effectFloor.beforeSize * groupScale;
			const scaled = enlargedEffectSize(
				member.effectFloor.committedSize,
				dragScale,
			);
			const committedSize = resizedEffectSize(
				member.effectFloor.type,
				scaled,
				beforeSize,
				nowSize,
				member.effectFloor.strength,
			);
			return {
				...member,
				effectFloor: {
					...member.effectFloor,
					committedSize,
					strength: effectStrengthForSize(
						member.effectFloor.type,
						committedSize,
						member.effectFloor.canvasSize,
						nowSize,
					),
				},
			};
		});
	}
	live.groupCommitted.value = {
		scale: live.scaleX.value,
		growth,
	};
}

/**
 * The size of redaction `id`'s effect as a commit of the drag will save it: it
 * grows with a group it's dragged in, with what it covers, or as a filtered
 * redaction's own size enlarges past its floor.
 */
export function liveEffectSizeOf(
	live: LiveTransform,
	id: string,
	resting: RedactionEffect,
): number {
	"worklet";
	const cover = live.covers.value.find((one) => one.id === id);
	if (cover?.effect.type === resting.type) {
		// Never below the document's, should a drag have been claimed before it
		// had the last one's result.
		return Math.max(effectSize(resting), coveredSize(live, cover));
	}
	if (live.activeId.value === id && resting.type !== "solid") {
		const floor = live.effectFloor.value;
		if (floor && floor.type === resting.type) {
			const base = Math.max(effectSize(resting), floor.committedSize);
			return resizedEffectSize(
				floor.type,
				base,
				floor.beforeSize,
				liveActiveFeatureSize(live, floor),
				floor.strength,
			);
		}
		return effectSize(resting);
	}
	const member = liveMemberOf(live, id);
	if (member?.effect?.type === resting.type) {
		if (resting.type !== "solid" && member.effectFloor?.type === resting.type) {
			const prevScale = live.groupCommitted.value.scale;
			const dragScale = live.scaleX.value / prevScale;
			const scaled = enlargedEffectSize(
				member.effectFloor.committedSize,
				dragScale,
			);
			return resizedEffectSize(
				resting.type,
				scaled,
				member.effectFloor.beforeSize * prevScale,
				member.effectFloor.beforeSize * live.scaleX.value,
				member.effectFloor.strength,
			);
		}
		return effectSize(member.effect) * liveGroupGrowth(live);
	}
	return effectSize(resting);
}

function livePoseOf(
	live: LiveTransform,
	id: string,
): { transform: Transform; box: Box } | null {
	"worklet";
	const member = liveMemberOf(live, id);
	return member ? groupMemberPose(member, liveGroupChange(live)) : null;
}

// Group members derive from `groupMembers` rather than their closure's
// `transform`, which lags behind a layout-effect sync by one passive effect.
export function liveTransformOf(
	live: LiveTransform,
	id: string,
	transform: Transform,
): Transform {
	"worklet";
	if (live.activeId.value === id) return readLiveTransform(live);
	return livePoseOf(live, id)?.transform ?? transform;
}

export function liveBoxOf(live: LiveTransform, id: string, box: Box): Box {
	"worklet";
	if (live.activeId.value === id) return readLiveBox(live);
	return livePoseOf(live, id)?.box ?? box;
}

function isTargetMoving(live: LiveTransform, targetId: string): boolean {
	"worklet";
	const active = live.activeId.value;
	if (active === targetId) return true;
	return (
		active === SELECTION_GROUP_ID && live.groupIds.value.includes(targetId)
	);
}

/**
 * Computes a bound line's live transform & half-length on the UI thread when
 * one or both of its attached targets is currently being transformed.
 */
export function liveBoundLinePose(
	live: LiveTransform,
	lineId: string,
	restingTransform: Transform,
	restingLength: number,
	sources: BoundLineSources | null | undefined,
): { transform: Transform; halfLength: number } | null {
	"worklet";
	if (!sources || live.duplicating.value) return null;
	if (live.activeId.value === lineId) return null;
	const startMoving =
		sources.start !== null && isTargetMoving(live, sources.start.id);
	const endMoving =
		sources.end !== null && isTargetMoving(live, sources.end.id);
	if (!startMoving && !endMoving) return null;

	const restingEnds = lineEndpoints({
		transform: restingTransform,
		length: restingLength,
	});
	const start = sources.start
		? toDocumentSpace(
				liveTransformOf(live, sources.start.id, sources.start.transform),
				connectorPortLocalPoint(
					sources.start.anchor,
					liveBoxOf(live, sources.start.id, sources.start.box),
				),
			)
		: restingEnds.start;
	const end = sources.end
		? toDocumentSpace(
				liveTransformOf(live, sources.end.id, sources.end.transform),
				connectorPortLocalPoint(
					sources.end.anchor,
					liveBoxOf(live, sources.end.id, sources.end.box),
				),
			)
		: restingEnds.end;
	const dx = end.x - start.x;
	const dy = end.y - start.y;
	const dist = Math.hypot(dx, dy);
	const scale = Math.max(1e-4, Math.abs(restingTransform.scaleX));
	const length = Math.max(1, dist / scale);
	const rotation =
		dist >= 1e-6
			? normalizeAngle(Math.atan2(dy, dx))
			: restingTransform.rotation;
	return {
		transform: {
			...restingTransform,
			x: (start.x + end.x) / 2,
			y: (start.y + end.y) / 2,
			rotation,
		},
		halfLength: length / 2,
	};
}

/**
 * How an elbow sits on the canvas right now. `boundRotation` is its angle while
 * a shape it's attached to moves. Returns `resting` itself for a line at rest,
 * so nothing built from it is built again.
 */
export function liveElbowFrameOf(
	live: LiveTransform,
	id: string,
	resting: LineFrame,
	boundRotation: number | null,
): LineFrame {
	"worklet";
	const elbow = live.elbow.value;
	if (live.activeId.value === id && elbow !== null) {
		return { rotation: live.rotation.value, ...liveElbowSides(live, elbow) };
	}
	if (boundRotation !== null) return { ...resting, rotation: boundRotation };
	const member = liveMemberOf(live, id);
	if (!member) return resting;
	const change = liveGroupChange(live);
	return member.elbow && !isUnchanged(change)
		? groupElbowFrame(member.transform, member.elbow, change)
		: resting;
}

// A group's frame is measured from its members, as the commit will measure it.
export function liveFrame(live: LiveTransform): {
	transform: Transform;
	box: Box;
} {
	"worklet";
	const frame =
		live.activeId.value === SELECTION_GROUP_ID
			? liveGroupFrame(
					live.groupMembers.value,
					liveGroupChange(live),
					live.rotation.value,
				)
			: null;
	return (
		frame ?? { transform: readLiveTransform(live), box: readLiveBox(live) }
	);
}
