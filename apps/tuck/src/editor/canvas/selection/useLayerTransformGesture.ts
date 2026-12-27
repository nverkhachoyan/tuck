import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { Platform } from "react-native";
import {
	useCompetingGestures,
	useHoverGesture,
	usePanGesture,
	usePinchGesture,
	useRotationGesture,
	useSimultaneousGestures,
} from "react-native-gesture-handler";
import {
	type SharedValue,
	useAnimatedReaction,
	useSharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { hapticTick } from "@/platform/haptics";
import type {
	Box,
	GroupTransformChange,
	Point,
	Size,
	Transform,
} from "../../document/geometry";
import { normalizeAngle, toDocumentSpace } from "../../document/geometry";
import {
	CONNECTOR_SNAP_PX,
	type ConnectorPortTarget,
	lineEndpoints,
	nearestConnectorPort,
} from "../../layers/shape/connectorBindings";
import { lineSide } from "../../layers/shape/elbowRoute";
import type {
	ConnectorAnchor,
	ConnectorBinding,
} from "../../layers/shape/shape";
import { minTextWidth } from "../../layers/text/text";
import { measureLiveTextHalfHeight } from "../../render/liveText";
import {
	continueTravel,
	type PointerTravel,
	startTravel,
	TAP_SLOP_PX,
} from "../input/pointerTravel";
import { useCanvasTap } from "../input/useCanvasTap";
import {
	type DocumentViewport,
	viewPointToDocument,
} from "../viewport/viewport";
import { carryDrag, type DragKind, type DragPose } from "./carryDrag";
import { type GroupFrame, groupAt, groupSelectedIds } from "./groupSelection";
import {
	type Handle,
	type ResizeHandle,
	type ResizeMode,
	rotateByDrag,
	scaleByDrag,
} from "./handleGeometry";
import { handleUnder, hasFinePointer } from "./handleMetrics";
import {
	findLayerAbove,
	findLayerAt,
	insidePaddedBox,
	type LayerTarget,
} from "./hitTest";
import type { LineSides } from "./liveElbow";
import {
	type DragStart,
	holdGroup,
	holdLayer,
	type LiveTransform,
	liveDragChange,
	liveElbowHandle,
	liveElbowSides,
	measureLiveElbow,
	NO_SPACING_GUIDES,
	noteCommitted,
	readDragPose,
	readDragStart,
	readLiveBox,
	readLiveHandleExtras,
	readLiveTransform,
	SELECTION_GROUP_ID,
	undoDrag,
} from "./liveTransform";
import {
	type AxisLines,
	type SnapRect,
	snapLinesFor,
	snapRectsFor,
} from "./snapping";
import {
	anchorTopEdge,
	computeControlDrag,
	computeHeldControl,
	computeLineEndDrag,
	computeResizedControl,
	computeResizedFrame,
	computeScaledPair,
	computeSnappedMove,
	computeSnappedRotation,
	type GroupMember,
	isUnchanged,
} from "./transformGestureMath";

const NO_LINES: AxisLines = { edges: [], centers: [] };
const NO_SIBLINGS: readonly SnapRect[] = [];
const ACROSS: Point = { x: 0, y: 1 };

type PanStart = DragStart & { elbowSides: LineSides | null };

type LineEndDrag = {
	side: "start" | "end";
	binding: ConnectorBinding | null;
};

type DragResult = {
	kind: DragKind;
	from: DragPose;
	to: DragPose;
	// The layer's own size changed, not its scale.
	resized: boolean;
	end: LineEndDrag | null;
	holdSpotOffset: Point | null;
};

function kindOfDrag(handle: Handle | null, mode: ResizeMode): DragKind {
	"worklet";
	if (handle === "control") return "control";
	if (handle === null || handle === "rotate" || mode === "none") return "whole";
	if (mode === "endpoints") return handle === "left" ? "start" : "end";
	const corner = handle !== "left" && handle !== "right";
	return mode === "textWidth" && corner ? "whole" : "sides";
}

export type LineBindingPatch = {
	startBinding?: ConnectorBinding | null;
	endBinding?: ConnectorBinding | null;
};

export function useLayerTransformGesture({
	live,
	aspectLocked,
	altHeld,
	layers,
	connectorTargets,
	groups,
	singleHeld,
	viewport,
	documentSize,
	alone,
	onTap,
	onSelect,
	onSelectGroup,
	onCommit,
	onCommitGroup,
	onDuplicateCommit,
	onResize,
	onCommitLineEndpoints,
	onCommitControl,
	poseInDocument,
	undos,
	onReselect,
	onHover,
	onHoverEnd,
	shouldTakeDrag,
	dragOnly = false,
	tapWhileDragging = false,
	enabled = true,
}: {
	live: LiveTransform;
	aspectLocked: SharedValue<boolean>;
	altHeld?: SharedValue<boolean>;
	layers: SharedValue<readonly LayerTarget[]>;
	connectorTargets?: SharedValue<readonly ConnectorPortTarget[]>;
	// Picked up whole by any of their layers, unless `singleHeld`.
	groups: SharedValue<readonly GroupFrame[]>;
	singleHeld: SharedValue<boolean>;
	viewport: DocumentViewport;
	documentSize: Size;
	alone: SharedValue<boolean>;
	onTap: (screenX: number, screenY: number, byMouse: boolean) => void;
	// Without `onSelect`, a drag only moves the current selection.
	onSelect?: (id: string) => void;
	onSelectGroup?: (ids: readonly string[]) => void;
	onCommit: (id: string, transform: Transform, holdSpotOffset?: Point) => void;
	// The drag began with `members` moved by `before`.
	onCommitGroup?: (
		ids: readonly string[],
		change: GroupTransformChange,
		members: readonly GroupMember[],
		before: GroupTransformChange,
	) => void;
	onDuplicateCommit?: (
		ids: readonly string[],
		change: GroupTransformChange,
	) => void;
	// `box` is in layer-space units.
	onResize: (id: string, transform: Transform, box: Box) => void;
	onCommitLineEndpoints?: (
		id: string,
		start: Point,
		end: Point,
		bindings: LineBindingPatch,
	) => void;
	// `point` is in layer-space units.
	onCommitControl?: (id: string, point: Point) => void;
	// Where the newest document has a layer. A drag that began before an undo
	// reached the canvas counts from there.
	poseInDocument: (id: string) => DragPose | null;
	// Undos and redos so far, in the same render as what they changed.
	undos: number;
	// Selects what's dragged again after an undo that brought back another
	// selection. Must be stable between renders.
	onReselect: (ids: readonly string[]) => void;
	onHover: (screenX: number, screenY: number) => void;
	onHoverEnd: () => void;
	// Worklet; returns true when this gesture owns the touch-down point.
	shouldTakeDrag?: (screenX: number, screenY: number) => boolean;
	// One finger only: no tap, pinch, or rotate, and no picking up another layer.
	dragOnly?: boolean;
	// Keeps tap active during `dragOnly` so double-taps on the selected shape work.
	tapWhileDragging?: boolean;
	enabled?: boolean;
}) {
	// Numbers what drags send the document. `landed` advances in the same render as
	// the document, so a drag's result never loses to a document from before it.
	const sent = useSharedValue(0);
	const [landed, setLanded] = useState(0);
	const landing =
		<Args extends unknown[]>(edit?: (...args: Args) => void) =>
		(id: number, ...args: Args) => {
			setLanded(id);
			edit?.(...args);
		};
	const landSelect = landing(onSelect);
	const landSelectGroup = landing(onSelectGroup);
	// A drag's result can land with handlers from before the last undo.
	const undosNow = useRef(undos);
	useLayoutEffect(() => {
		undosNow.current = undos;
	}, [undos]);
	const landDrag = landing(
		(
			undosAtEnd: number,
			id: string,
			{ kind, from, to, resized, end, holdSpotOffset }: DragResult,
		) => {
			if (undosAtEnd !== undosNow.current) onReselect([id]);
			const start = poseInDocument(id);
			if (!start) return;
			const snapped = end !== null && end.binding !== null;
			const pose = carryDrag(start, from, to, kind, snapped);
			const { transform, box, endpointHalfLength } = pose;
			if (kind === "control") {
				onCommitControl?.(id, pose.control);
			} else if (end && onCommitLineEndpoints) {
				const length = endpointHalfLength * 2;
				const ends = lineEndpoints({ transform, length });
				onCommitLineEndpoints(
					id,
					ends.start,
					ends.end,
					end.side === "start"
						? { startBinding: end.binding }
						: { endBinding: end.binding },
				);
			} else if (resized) {
				onResize(
					id,
					transform,
					end ? { ...box, halfWidth: endpointHalfLength } : box,
				);
			} else {
				onCommit(id, transform, holdSpotOffset ?? undefined);
			}
		},
	);
	const landGroup = landing(
		(
			undosAtEnd: number,
			ids: readonly string[],
			change: GroupTransformChange,
			members: readonly GroupMember[],
			before: GroupTransformChange,
		) => {
			if (undosAtEnd !== undosNow.current) onReselect(ids);
			onCommitGroup?.(ids, change, members, before);
		},
	);
	const landDuplicate = landing(
		(
			undosAtEnd: number,
			ids: readonly string[],
			change: GroupTransformChange,
		) => {
			if (undosAtEnd !== undosNow.current) onReselect(ids);
			onDuplicateCommit?.(ids, change);
		},
	);
	const landNothing = landing();
	const [reselected, setReselected] = useState(0);
	const selectDragged = useCallback(
		(id: number, ids: readonly string[], undos: number) => {
			setLanded(id);
			setReselected(undos);
			onReselect(ids);
		},
		[onReselect],
	);
	const send = <Args extends unknown[]>(
		land: (id: number, ...args: Args) => void,
		...args: Args
	) => {
		"worklet";
		sent.value += 1;
		scheduleOnRN(land, sent.value, ...args);
	};

	const canDuplicate =
		!dragOnly && altHeld !== undefined && onDuplicateCommit !== undefined;
	// Gesture-start state must be shared values: a worklet copies the `let`s it
	// captures, so writes to them are lost.
	const startScaleX = useSharedValue(1);
	const startScaleY = useSharedValue(1);
	const startRotation = useSharedValue(0);
	// Tracks pointer travel directly because RNGH pan translation skips activation
	// distance on iOS and jumps when a second finger lands.
	const downX = useSharedValue(0);
	const downY = useSharedValue(0);
	const travel = useSharedValue<PointerTravel>(
		startTravel({ x: 0, y: 0, numberOfPointers: 0 }),
	);
	const panUpdated = useSharedValue(false);
	const dragHandle = useSharedValue<Handle | null>(null);
	// Assign `panStart` whole: Reanimated does not track nested field writes.
	const panStart = useSharedValue<PanStart>({
		transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
		box: { halfWidth: 0, halfHeight: 0 },
		endpointHalfLength: 0,
		control: { x: 0, y: 0 },
		controlMode: "none",
		elbow: null,
		elbowSides: null,
	});
	// How many of pan, pinch, and rotate are running; the last to end commits.
	const activeCount = useSharedValue(0);
	const moved = useSharedValue(false);
	const resizedBox = useSharedValue(false);
	// How far the undos since the touch moved what was grabbed.
	const grabShift = useSharedValue<Point>({ x: 0, y: 0 });
	const dragFrom = useSharedValue<DragPose | null>(null);
	const restartsSeen = useSharedValue(0);
	const snapLines = useSharedValue({ x: NO_LINES, y: NO_LINES });
	const snapLinesAll = useSharedValue({ x: NO_LINES, y: NO_LINES });
	const snapSiblings = useSharedValue<readonly SnapRect[]>(NO_SIBLINGS);
	const snapSiblingsAll = useSharedValue<readonly SnapRect[]>(NO_SIBLINGS);
	const ownsDrag = useSharedValue(false);
	const pinned = useSharedValue(false);
	const canceled = useSharedValue(false);
	const endpointDrag = useSharedValue<LineEndDrag | null>(null);
	const snappedPortKey = useSharedValue("");

	// Pressing Escape on web mid-drag cancels the drag without mutating the document.
	useEffect(() => {
		if (Platform.OS !== "web" || !enabled) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			if (!ownsDrag.value || live.heldId.value === null) return;
			event.preventDefault();
			event.stopPropagation();
			canceled.value = true;
			undoDrag(live);
			live.heldId.value = null;
		};
		window.addEventListener("keydown", onKeyDown, true);
		return () => window.removeEventListener("keydown", onKeyDown, true);
	}, [enabled, ownsDrag, live, canceled]);

	// Toggling Alt mid-drag updates the clone preview immediately, even while stationary.
	useAnimatedReaction(
		() => (canDuplicate && altHeld ? altHeld.value : false),
		(alt) => {
			if (
				canDuplicate &&
				ownsDrag.value &&
				!canceled.value &&
				dragHandle.value === null &&
				!pinned.value &&
				activeCount.value === 1 &&
				live.heldId.value !== null &&
				live.heldId.value === live.activeId.value
			) {
				live.duplicating.value = alt;
			}
		},
		[canDuplicate, altHeld],
	);

	const toDocument = (screenX: number, screenY: number) => {
		"worklet";
		return viewPointToDocument(viewport, { x: screenX, y: screenY });
	};

	// Compare before writing so haptics fire only on a new snap.
	const settle = (
		value: SharedValue<number>,
		raw: number,
		snapped: number | null,
	) => {
		"worklet";
		if (snapped !== null && snapped !== value.value) scheduleOnRN(hapticTick);
		value.value = snapped ?? raw;
	};

	// Locks an aimed loupe source or callout tail at its current document spot
	// for the rest of the gesture (recording any prior 1-finger drag shift).
	const beginHoldingControl = () => {
		"worklet";
		if (live.dragHoldOffset.value !== null) return;
		if (live.controlMode.value !== "point") return;
		const from = live.dragFrom.value.transform;
		live.dragHoldOffset.value = {
			x: live.x.value - from.x,
			y: live.y.value - from.y,
		};
	};

	const syncHeldControl = () => {
		"worklet";
		const offset = live.dragHoldOffset.value;
		if (offset === null) return;
		const start = live.dragFrom.value;
		if (start.controlMode !== "point") return;
		const next = computeHeldControl(
			start.controlMode,
			start.control,
			start.transform,
			readLiveTransform(live),
			offset,
		);
		live.controlX.value = next.x;
		live.controlY.value = next.y;
	};

	const moveTo = (x: number, y: number) => {
		"worklet";
		const movedTo = computeSnappedMove(
			readLiveTransform(live),
			readLiveBox(live),
			x,
			y,
			live.duplicating.value ? snapLinesAll.value : snapLines.value,
			viewport.scale,
			live.duplicating.value ? snapSiblingsAll.value : snapSiblings.value,
		);
		settle(live.x, x, movedTo.snappedX);
		settle(live.y, y, movedTo.snappedY);
		measureLiveElbow(live);
		syncHeldControl();
		live.guideX.value = movedTo.guideX;
		live.guideY.value = movedTo.guideY;
		live.spacingGuides.value =
			movedTo.spacingGuides.length > 0
				? movedTo.spacingGuides
				: NO_SPACING_GUIDES;
	};

	const scaleTo = (scale: number, fromScaleX: number, fromScaleY: number) => {
		"worklet";
		const { scaleX, scaleY } = computeScaledPair(scale, fromScaleX, fromScaleY);
		live.scaleX.value = scaleX;
		live.scaleY.value = scaleY;
		measureLiveElbow(live);
		syncHeldControl();
	};

	const rotateTo = (angle: number) => {
		"worklet";
		settle(live.rotation, angle, computeSnappedRotation(angle));
		measureLiveElbow(live);
		syncHeldControl();
	};

	const resizeTo = (handle: ResizeHandle, from: Point, to: Point) => {
		"worklet";
		const { transform: start, box, controlMode, control } = panStart.value;
		const mode = live.resizeMode.value;
		const textMetrics = mode === "textWidth" ? live.textMetrics.value : null;
		const minBoxWidth = textMetrics
			? minTextWidth(textMetrics.fontSize) + textMetrics.padX * 2
			: undefined;
		const next = computeResizedFrame(
			start,
			box,
			handle,
			from,
			to,
			snapLines.value,
			viewport.scale,
			aspectLocked.value,
			mode,
			minBoxWidth,
		);
		let nextTransform = next.transform;
		let nextHalfHeight = next.box.halfHeight;
		if (textMetrics) {
			const maxWidth = Math.max(
				minTextWidth(textMetrics.fontSize),
				(next.box.halfWidth - textMetrics.padX) * 2,
			);
			nextHalfHeight = measureLiveTextHalfHeight(textMetrics, maxWidth);
			nextTransform = anchorTopEdge(
				next.transform,
				box.halfHeight,
				nextHalfHeight,
			);
		}
		if (
			(next.guideX !== null && next.guideX !== live.guideX.value) ||
			(next.guideY !== null && next.guideY !== live.guideY.value)
		) {
			scheduleOnRN(hapticTick);
		}
		live.guideX.value = next.guideX;
		live.guideY.value = next.guideY;
		live.x.value = nextTransform.x;
		live.y.value = nextTransform.y;
		if (mode === "stretch") {
			live.scaleX.value = nextTransform.scaleX;
			live.scaleY.value = nextTransform.scaleY;
		} else {
			live.halfWidth.value = next.box.halfWidth;
			live.halfHeight.value = nextHalfHeight;
			const nextControl = computeResizedControl(controlMode, control, start, {
				transform: nextTransform,
				box: next.box,
			});
			live.controlX.value = nextControl.x;
			live.controlY.value = nextControl.y;
		}
		resizedBox.value = next.resizedBox;
	};

	// The end being dragged leaves from the port it's snapped to right now.
	const reattachElbow = (
		side: "start" | "end",
		anchor: ConnectorAnchor | undefined,
	) => {
		"worklet";
		const { elbow, elbowSides } = panStart.value;
		if (elbow === null || elbowSides === null) return;
		const dragged = lineSide(anchor);
		live.elbow.value = {
			...elbow,
			sides:
				side === "start"
					? { startSide: dragged, endSide: elbowSides.endSide }
					: { startSide: elbowSides.startSide, endSide: dragged },
			attachedAt: readLiveTransform(live),
		};
		measureLiveElbow(live);
	};

	const dragEndTo = (handle: ResizeHandle, from: Point, to: Point) => {
		"worklet";
		const { transform: start, box, endpointHalfLength } = panStart.value;
		const side: "start" | "end" = handle === "left" ? "start" : "end";
		const extraX = Math.max(0, box.halfWidth - endpointHalfLength);
		const dir = handle === "left" ? -1 : 1;
		const fixed = toDocumentSpace(start, {
			x: -dir * endpointHalfLength,
			y: 0,
		});
		const initialMoving = toDocumentSpace(start, {
			x: dir * endpointHalfLength,
			y: 0,
		});
		const rawMoving = {
			x: initialMoving.x + (to.x - from.x),
			y: initialMoving.y + (to.y - from.y),
		};
		const canSnapPort =
			connectorTargets !== undefined && !singleHeld.value && viewport.scale > 0;
		const hit = canSnapPort
			? nearestConnectorPort(
					rawMoving,
					connectorTargets.value,
					CONNECTOR_SNAP_PX / viewport.scale,
					live.activeId.value ?? undefined,
				)
			: null;
		if (hit !== null && connectorTargets !== undefined) {
			const matchedTarget =
				connectorTargets.value.find((target) => target.id === hit.layerId) ??
				null;
			const nextKey = `${hit.layerId}:${hit.anchor}`;
			if (snappedPortKey.value !== nextKey) {
				snappedPortKey.value = nextKey;
				scheduleOnRN(hapticTick);
			}
			live.connectorPort.value = matchedTarget
				? { target: matchedTarget, activeAnchor: hit.anchor }
				: null;
			endpointDrag.value = {
				side,
				binding: { layerId: hit.layerId, anchor: hit.anchor },
			};
			const startPt = side === "start" ? hit.point : fixed;
			const endPt = side === "end" ? hit.point : fixed;
			const dx = endPt.x - startPt.x;
			const dy = endPt.y - startPt.y;
			const dist = Math.hypot(dx, dy);
			const scale = Math.max(1e-4, Math.abs(start.scaleX));
			const halfLength = Math.max(0.5, dist / (2 * scale));
			live.x.value = (startPt.x + endPt.x) / 2;
			live.y.value = (startPt.y + endPt.y) / 2;
			live.rotation.value =
				dist >= 1e-6 ? normalizeAngle(Math.atan2(dy, dx)) : start.rotation;
			live.endpointHalfLength.value = halfLength;
			live.halfWidth.value = halfLength + extraX;
			reattachElbow(side, hit.anchor);
			resizedBox.value = true;
			return;
		}
		snappedPortKey.value = "";
		live.connectorPort.value = null;
		endpointDrag.value = { side, binding: null };
		const line = computeLineEndDrag(
			start,
			endpointHalfLength,
			handle,
			from,
			to,
			viewport.scale,
		);
		settle(live.rotation, line.rotation, line.snappedRotation);
		live.x.value = line.x;
		live.y.value = line.y;
		live.endpointHalfLength.value = line.halfWidth;
		live.halfWidth.value = line.halfWidth + extraX;
		reattachElbow(side, undefined);
		resizedBox.value = true;
	};

	const dragControlTo = (to: Point) => {
		"worklet";
		const { transform: start, box, control } = panStart.value;
		const mode = live.controlMode.value;
		const elbow = live.elbow.value;
		const bendAxis = elbow ? liveElbowHandle(live, elbow).bendAxis : ACROSS;
		if (bendAxis === null) return;
		const next = computeControlDrag(start, mode, to, viewport.scale, bendAxis);
		if (elbow) {
			if (next.snapped && elbow.bend !== 0) scheduleOnRN(hapticTick);
			live.elbow.value = {
				...elbow,
				bend: next.x * bendAxis.x + next.y * bendAxis.y,
			};
			measureLiveElbow(live);
		} else if (mode === "bend") {
			if (next.snapped && live.controlY.value !== 0) {
				scheduleOnRN(hapticTick);
			}
			live.controlX.value = 0;
			live.controlY.value = next.y;
			const basePad = Math.max(4, box.halfHeight - Math.abs(control.y));
			live.halfHeight.value = Math.max(
				basePad,
				Math.abs(next.y) + Math.min(basePad, 16),
			);
		} else if (mode !== "none") {
			live.controlX.value = next.x;
			live.controlY.value = next.y;
		}
	};

	const dragHandleBy = (handle: Handle, dx: number, dy: number) => {
		"worklet";
		const start = panStart.value.transform;
		const center = { x: start.x, y: start.y };
		const shift = grabShift.value;
		const from = toDocument(downX.value, downY.value);
		const to = toDocument(downX.value + dx, downY.value + dy);
		from.x += shift.x;
		from.y += shift.y;
		to.x += shift.x;
		to.y += shift.y;
		if (handle === "control") {
			dragControlTo(to);
		} else if (handle === "rotate") {
			rotateTo(rotateByDrag(center, from, to, start.rotation));
		} else if (live.resizeMode.value === "endpoints") {
			dragEndTo(handle, from, to);
		} else if (
			live.resizeMode.value === "textWidth" &&
			handle !== "left" &&
			handle !== "right"
		) {
			scaleTo(
				scaleByDrag(center, from, to, start.scaleX),
				start.scaleX,
				start.scaleY,
			);
		} else if (live.resizeMode.value !== "none") {
			resizeTo(handle, from, to);
		} else {
			scaleTo(
				scaleByDrag(center, from, to, start.scaleX),
				start.scaleX,
				start.scaleY,
			);
		}
	};

	const measureSnaps = () => {
		"worklet";
		const held = live.heldId.value;
		const heldGroup = held === SELECTION_GROUP_ID ? live.groupIds.value : null;
		const otherTargets = layers.value.filter((target) =>
			heldGroup ? !heldGroup.includes(target.id) : target.id !== held,
		);
		snapLines.value = snapLinesFor(documentSize, otherTargets);
		snapLinesAll.value = snapLinesFor(documentSize, layers.value);
		// Exclude locked full-bleed base photos from sibling equal-spacing so
		// floating layers space against each other, not the background print.
		snapSiblings.value = snapRectsFor(
			documentSize,
			otherTargets.filter((target) => !target.clipped),
		);
		snapSiblingsAll.value = snapRectsFor(
			documentSize,
			layers.value.filter((target) => !target.clipped),
		);
	};

	const beginAs = (kind: DragKind) => {
		"worklet";
		live.dragKind.value = kind;
		live.dragFrom.value = readDragStart(live);
		dragFrom.value = live.dragFrom.value;
		restartsSeen.value = live.dragRestarts.value;
		grabShift.value = { x: 0, y: 0 };
	};

	// Counts the drag from where an undo or redo has put the layer since.
	const followUndo = () => {
		"worklet";
		const from = dragFrom.value;
		if (restartsSeen.value === live.dragRestarts.value || !from) return;
		const start = live.dragFrom.value;
		restartsSeen.value = live.dragRestarts.value;
		dragFrom.value = start;
		const grabbed = (pose: DragPose) =>
			live.dragKind.value === "control"
				? toDocumentSpace(pose.transform, pose.control)
				: pose.transform;
		grabShift.value = {
			x: grabShift.value.x + grabbed(start).x - grabbed(from).x,
			y: grabShift.value.y + grabbed(start).y - grabbed(from).y,
		};
		startScaleX.value *= start.transform.scaleX / from.transform.scaleX;
		startScaleY.value *= start.transform.scaleY / from.transform.scaleY;
		startRotation.value += start.transform.rotation - from.transform.rotation;
		panStart.value = {
			...start,
			...carryDrag(start, from, panStart.value, "whole"),
			elbowSides: start.elbow?.sides ?? null,
		};
		measureSnaps();
	};

	const gestureStarted = () => {
		"worklet";
		if (activeCount.value === 0) {
			moved.value = false;
			resizedBox.value = false;
			live.dragHoldOffset.value = null;
			beginAs("whole");
			live.heldId.value = live.activeId.value;
		}
		activeCount.value += 1;
	};

	const holding = () => {
		"worklet";
		const id = live.heldId.value;
		return id !== null && id === live.activeId.value;
	};

	const gestureEnded = (wasCanceled = false) => {
		"worklet";
		activeCount.value = Math.max(0, activeCount.value - 1);
		if (activeCount.value > 0) return;
		const id = live.heldId.value;
		const duplicating = live.duplicating.value;
		const holdSpotOffset = live.dragHoldOffset.value;
		live.controlActive.value = false;
		if (wasCanceled || canceled.value) {
			if (id !== null && holding()) {
				undoDrag(live);
			} else {
				live.duplicating.value = false;
				live.dragHoldOffset.value = null;
			}
			live.heldId.value = null;
			// Draws what the document changed while the layer was held.
			send(landNothing);
			return;
		}
		if (moved.value && id !== null && holding()) {
			noteCommitted(live);
			const grouped = id === SELECTION_GROUP_ID;
			const { change, before } = liveDragChange(live);
			if (duplicating && onDuplicateCommit) {
				if (isUnchanged(change)) {
					live.duplicating.value = false;
					send(landNothing);
				} else {
					send(
						landDuplicate,
						live.undos.value,
						grouped ? live.groupIds.value : [id],
						change,
					);
				}
			} else if (grouped) {
				live.duplicating.value = false;
				send(
					landGroup,
					live.undos.value,
					live.groupIds.value,
					change,
					live.groupMembers.value,
					before,
				);
			} else {
				live.duplicating.value = false;
				const end = resizedBox.value ? endpointDrag.value : null;
				if (resizedBox.value) {
					live.connectorPort.value = null;
					snappedPortKey.value = "";
					endpointDrag.value = null;
				}
				send(landDrag, live.undos.value, id, {
					kind: live.dragKind.value,
					from: live.dragFrom.value,
					to: readDragPose(live),
					resized: resizedBox.value,
					end,
					holdSpotOffset,
				});
			}
		} else {
			live.duplicating.value = false;
			if (id !== null) send(landNothing);
		}
		live.dragHoldOffset.value = null;
		live.heldId.value = null;
	};

	// Inside the selection box only a layer above it is picked up; outside it,
	// an anchored selection (redaction) stays pinned instead of moving.
	const pickUp = () => {
		"worklet";
		const point = toDocument(downX.value, downY.value);
		const activeId = live.activeId.value;
		const selected =
			activeId === SELECTION_GROUP_ID
				? live.groupIds.value
				: activeId === null
					? []
					: [activeId];
		const inBox =
			activeId !== null &&
			insidePaddedBox(
				readLiveTransform(live),
				readLiveBox(live),
				point,
				viewport.scale,
			);
		const target = inBox
			? findLayerAbove(layers.value, selected, point)
			: findLayerAt(layers.value, point);
		if (target && selected.includes(target.id)) return;
		if (onSelect && !dragOnly && target) {
			const group = onSelectGroup
				? groupAt(groups.value, target.id, selected)
				: null;
			const pickedGroup =
				group && (!singleHeld.value || groupSelectedIds(group).length === 1)
					? group
					: null;
			if (pickedGroup && onSelectGroup) {
				holdGroup(live, pickedGroup);
				send(landSelectGroup, groupSelectedIds(pickedGroup));
			} else {
				holdLayer(live, target.id, {
					...target,
					covers: target.covers?.value,
				});
				send(landSelect, target.id);
			}
		} else if (inBox) {
			return;
		} else {
			pinned.value = layers.value.some(
				(layer) => layer.anchored && selected.includes(layer.id),
			);
		}
	};

	const tap = useCanvasTap(onTap, alone, {
		maxDistance: 10,
		enabled: enabled && (!dragOnly || tapWhileDragging),
	});

	const dragBy = (dx: number, dy: number) => {
		"worklet";
		if (!ownsDrag.value || canceled.value || !holding()) return;
		followUndo();
		const handle = dragHandle.value;
		if (handle !== null) {
			dragHandleBy(handle, dx, dy);
		} else if (pinned.value) {
			return;
		} else {
			if (canDuplicate && activeCount.value === 1 && altHeld) {
				live.duplicating.value = altHeld.value;
			}
			const start = panStart.value.transform;
			moveTo(start.x + dx / viewport.scale, start.y + dy / viewport.scale);
		}
		moved.value = true;
	};

	// Starts on activation (not touch-down) so a tap on an unselected layer stays
	// a plain select; in `dragOnly`, a second finger belongs to the view.
	const pan = usePanGesture({
		enabled,
		maxPointers: dragOnly ? 1 : 10,
		onTouchesDown: (event) => {
			if (event.numberOfTouches > 1 && live.duplicating.value) {
				canceled.value = true;
				undoDrag(live);
				live.heldId.value = null;
				return;
			}
			if (
				event.numberOfTouches > 1 &&
				activeCount.value > 0 &&
				dragHandle.value === null &&
				holding()
			) {
				beginHoldingControl();
			}
		},
		onBegin: (event) => {
			canceled.value = false;
			ownsDrag.value = shouldTakeDrag?.(event.x, event.y) ?? true;
			downX.value = event.x;
			downY.value = event.y;
			travel.value = startTravel(event);
			dragHandle.value =
				live.activeId.value === null
					? null
					: handleUnder(
							readLiveTransform(live),
							readLiveBox(live),
							live.resizeMode.value,
							toDocument(event.x, event.y),
							viewport.scale,
							readLiveHandleExtras(live),
						);
		},
		onActivate: (event) => {
			travel.value = continueTravel(travel.value, event);
			if (!ownsDrag.value || canceled.value) return;
			gestureStarted();
			pinned.value = false;
			panUpdated.value = false;
			// iOS counts no pointers when a drag activates as its finger lifts.
			const oneFinger =
				event.numberOfPointers === 1 ||
				(event.numberOfPointers === 0 && alone.value);
			if (dragHandle.value === "control") {
				live.controlActive.value = true;
			}
			// Unless it grabbed a handle or more than one finger is at work.
			if (dragHandle.value === null && activeCount.value === 1 && oneFinger) {
				pickUp();
			}
			const kind = kindOfDrag(dragHandle.value, live.resizeMode.value);
			if (activeCount.value === 1) beginAs(kind);
			else if (dragHandle.value !== null) live.dragKind.value = kind;
			if (
				holding() &&
				(dragHandle.value === "rotate" ||
					(dragHandle.value === null && !oneFinger))
			) {
				beginHoldingControl();
			}
			const elbow = live.elbow.value;
			panStart.value = {
				...readDragStart(live),
				elbowSides: elbow && liveElbowSides(live, elbow),
			};
			const canDupBody =
				canDuplicate &&
				dragHandle.value === null &&
				!pinned.value &&
				activeCount.value === 1 &&
				oneFinger &&
				holding();
			live.duplicating.value = canDupBody && (altHeld?.value ?? false);
			measureSnaps();
		},
		onUpdate: (event) => {
			panUpdated.value = true;
			travel.value = continueTravel(travel.value, event);
			if (
				event.numberOfPointers > 1 &&
				dragHandle.value === null &&
				holding()
			) {
				beginHoldingControl();
			}
			dragBy(travel.value.dx, travel.value.dy);
		},
		onDeactivate: (event) => {
			if (!ownsDrag.value) return;
			// iOS sends no update when a drag's last moves and its lift wait together
			// behind a slow frame. `travel` misses them, as the lift counts no pointers.
			if (!panUpdated.value && !event.canceled && alone.value) {
				const dx = event.x - downX.value;
				const dy = event.y - downY.value;
				if (Math.hypot(dx, dy) > TAP_SLOP_PX) dragBy(dx, dy);
			}
			gestureEnded(event.canceled);
		},
		onFinalize: () => {
			ownsDrag.value = false;
			dragHandle.value = null;
			live.controlActive.value = false;
			if (!moved.value || canceled.value) {
				live.duplicating.value = false;
			}
			canceled.value = false;
			live.guideX.value = null;
			live.guideY.value = null;
			live.spacingGuides.value = NO_SPACING_GUIDES;
			live.connectorPort.value = null;
			endpointDrag.value = null;
			snappedPortKey.value = "";
		},
	});

	// Pinch and rotate stand aside while a handle is being dragged, so a
	// second finger can't fight the handle over the same values.
	const pinch = usePinchGesture({
		enabled: enabled && !dragOnly,
		onActivate: () => {
			gestureStarted();
			if (dragHandle.value === null && holding()) beginHoldingControl();
			startScaleX.value = live.scaleX.value;
			startScaleY.value = live.scaleY.value;
		},
		onUpdate: (event) => {
			if (!holding() || dragHandle.value !== null) return;
			followUndo();
			scaleTo(
				startScaleX.value * event.scale,
				startScaleX.value,
				startScaleY.value,
			);
			moved.value = true;
		},
		onDeactivate: (event) => {
			gestureEnded(event.canceled);
		},
	});

	const rotate = useRotationGesture({
		enabled: enabled && !dragOnly,
		onActivate: () => {
			gestureStarted();
			if (dragHandle.value === null && holding()) beginHoldingControl();
			startRotation.value = live.rotation.value;
		},
		onUpdate: (event) => {
			if (!holding() || dragHandle.value !== null) return;
			followUndo();
			rotateTo(startRotation.value + event.rotation);
			moved.value = true;
		},
		onDeactivate: (event) => {
			gestureEnded(event.canceled);
		},
	});

	const hover = useHoverGesture({
		enabled: enabled && hasFinePointer,
		onBegin: (event) => {
			scheduleOnRN(onHover, event.x, event.y);
		},
		onUpdate: (event) => {
			scheduleOnRN(onHover, event.x, event.y);
		},
		onDeactivate: () => {
			scheduleOnRN(onHoverEnd);
		},
	});

	const panPinchRotate = useSimultaneousGestures(pan, pinch, rotate);
	const raceTap = useCompetingGestures(tap, panPinchRotate);
	const transformGesture = useSimultaneousGestures(hover, raceTap);
	return { transformGesture, sent, landed, selectDragged, reselected };
}
