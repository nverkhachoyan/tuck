import { useEffect, useState } from "react";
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
import { type GroupFrame, groupAt } from "./groupSelection";
import {
	type ControlMode,
	type Handle,
	type ResizeHandle,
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
import type { LineSides, LiveElbow } from "./liveElbow";
import {
	holdGroup,
	holdLayer,
	type LiveTransform,
	liveElbowHandle,
	liveElbowSides,
	liveGroupChange,
	measureLiveElbow,
	NO_SPACING_GUIDES,
	noteCommitted,
	readLiveBox,
	readLiveHandleExtras,
	readLiveTransform,
	SELECTION_GROUP_ID,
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
	computeLineEndDrag,
	computeResizedControl,
	computeResizedFrame,
	computeScaledPair,
	computeSnappedMove,
	computeSnappedRotation,
	type GroupMember,
} from "./transformGestureMath";

const NO_LINES: AxisLines = { edges: [], centers: [] };
const NO_SIBLINGS: readonly SnapRect[] = [];
const ACROSS: Point = { x: 0, y: 1 };

type PanStart = {
	transform: Transform;
	box: Box;
	endpointHalfLength: number;
	controlMode: ControlMode;
	controlX: number;
	controlY: number;
	elbow: LiveElbow | null;
	elbowSides: LineSides | null;
};

function resetLiveToStart(live: LiveTransform, start: PanStart) {
	"worklet";
	live.x.value = start.transform.x;
	live.y.value = start.transform.y;
	live.scaleX.value = start.transform.scaleX;
	live.scaleY.value = start.transform.scaleY;
	live.rotation.value = start.transform.rotation;
	live.halfWidth.value = start.box.halfWidth;
	live.halfHeight.value = start.box.halfHeight;
	live.endpointHalfLength.value = start.endpointHalfLength;
	live.elbow.value = start.elbow;
	live.controlMode.value = start.controlMode;
	live.controlX.value = start.controlX;
	live.controlY.value = start.controlY;
	live.controlActive.value = false;
	live.duplicating.value = false;
	live.guideX.value = null;
	live.guideY.value = null;
	live.spacingGuides.value = NO_SPACING_GUIDES;
	live.connectorPort.value = null;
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
	onCommit: (id: string, transform: Transform) => void;
	// `from` is the group the change is measured from.
	onCommitGroup?: (
		change: GroupTransformChange,
		from: readonly GroupMember[],
	) => void;
	onDuplicateCommit?: (
		ids: readonly string[],
		change: GroupTransformChange,
		from: readonly GroupMember[],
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
	const landCommit = landing(onCommit);
	const landCommitGroup = landing(onCommitGroup);
	const landDuplicate = landing(onDuplicateCommit);
	const landResize = landing(onResize);
	const landLineEndpoints = landing(onCommitLineEndpoints);
	const landControl = landing(onCommitControl);
	const landNothing = landing();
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
		controlMode: "none",
		controlX: 0,
		controlY: 0,
		elbow: null,
		elbowSides: null,
	});
	// How many of pan, pinch, and rotate are running; the last to end commits.
	const activeCount = useSharedValue(0);
	const moved = useSharedValue(false);
	const resizedBox = useSharedValue(false);
	const controlMoved = useSharedValue(false);
	const snapLines = useSharedValue({ x: NO_LINES, y: NO_LINES });
	const snapLinesAll = useSharedValue({ x: NO_LINES, y: NO_LINES });
	const snapSiblings = useSharedValue<readonly SnapRect[]>(NO_SIBLINGS);
	const snapSiblingsAll = useSharedValue<readonly SnapRect[]>(NO_SIBLINGS);
	const ownsDrag = useSharedValue(false);
	const pinned = useSharedValue(false);
	const canceled = useSharedValue(false);
	const endpointDrag = useSharedValue<{
		side: "start" | "end";
		binding: ConnectorBinding | null;
	} | null>(null);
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
			resetLiveToStart(live, panStart.value);
			live.heldId.value = null;
		};
		window.addEventListener("keydown", onKeyDown, true);
		return () => window.removeEventListener("keydown", onKeyDown, true);
	}, [enabled, ownsDrag, live, canceled, panStart]);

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
	};

	const rotateTo = (angle: number) => {
		"worklet";
		settle(live.rotation, angle, computeSnappedRotation(angle));
		measureLiveElbow(live);
	};

	const resizeTo = (handle: ResizeHandle, from: Point, to: Point) => {
		"worklet";
		const {
			transform: start,
			box,
			controlMode,
			controlX,
			controlY,
		} = panStart.value;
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
			const control = computeResizedControl(
				controlMode,
				{ x: controlX, y: controlY },
				start,
				{ transform: nextTransform, box: next.box },
			);
			live.controlX.value = control.x;
			live.controlY.value = control.y;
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
		const { transform: start, box, controlY } = panStart.value;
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
			const basePad = Math.max(4, box.halfHeight - Math.abs(controlY));
			live.halfHeight.value = Math.max(
				basePad,
				Math.abs(next.y) + Math.min(basePad, 16),
			);
		} else if (mode !== "none") {
			live.controlX.value = next.x;
			live.controlY.value = next.y;
		}
		controlMoved.value = true;
	};

	const dragHandleBy = (handle: Handle, dx: number, dy: number) => {
		"worklet";
		const start = panStart.value.transform;
		const center = { x: start.x, y: start.y };
		const from = toDocument(downX.value, downY.value);
		const to = toDocument(downX.value + dx, downY.value + dy);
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

	const gestureStarted = () => {
		"worklet";
		if (activeCount.value === 0) {
			moved.value = false;
			resizedBox.value = false;
			controlMoved.value = false;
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
		live.controlActive.value = false;
		if (wasCanceled || canceled.value) {
			if (id !== null && holding()) {
				resetLiveToStart(live, panStart.value);
			} else {
				live.duplicating.value = false;
			}
			live.heldId.value = null;
			// Draws what the document changed while the layer was held.
			send(landNothing);
			return;
		}
		if (moved.value && id !== null && holding()) {
			noteCommitted(live);
			if (duplicating && onDuplicateCommit) {
				const start = panStart.value.transform;
				const current = readLiveTransform(live);
				const ids = id === SELECTION_GROUP_ID ? live.groupIds.value : [id];
				const change: GroupTransformChange =
					id === SELECTION_GROUP_ID
						? liveGroupChange(live)
						: {
								pivot: { x: start.x, y: start.y },
								dx: current.x - start.x,
								dy: current.y - start.y,
								scale: 1,
								rotation: 0,
							};
				const unchanged =
					change.dx === 0 &&
					change.dy === 0 &&
					change.scale === 1 &&
					change.rotation === 0;
				if (unchanged) {
					live.duplicating.value = false;
					send(landNothing);
				} else {
					send(landDuplicate, ids, change, live.groupMembers.value);
				}
			} else if (id === SELECTION_GROUP_ID) {
				live.duplicating.value = false;
				send(landCommitGroup, liveGroupChange(live), live.groupMembers.value);
			} else if (controlMoved.value) {
				live.duplicating.value = false;
				// An elbow's run can stop short of its bend.
				const elbow = live.elbow.value;
				const axis = elbow && liveElbowHandle(live, elbow).bendAxis;
				send(
					landControl,
					id,
					elbow && axis
						? { x: axis.x * elbow.bend, y: axis.y * elbow.bend }
						: { x: live.controlX.value, y: live.controlY.value },
				);
			} else if (resizedBox.value) {
				live.duplicating.value = false;
				live.connectorPort.value = null;
				snappedPortKey.value = "";
				const drag = endpointDrag.value;
				endpointDrag.value = null;
				if (
					live.resizeMode.value === "endpoints" &&
					drag !== null &&
					onCommitLineEndpoints
				) {
					const ends = lineEndpoints({
						transform: readLiveTransform(live),
						length: live.endpointHalfLength.value * 2,
					});
					const bindings: LineBindingPatch =
						drag.side === "start"
							? { startBinding: drag.binding }
							: { endBinding: drag.binding };
					send(landLineEndpoints, id, ends.start, ends.end, bindings);
				} else {
					const commitBox =
						live.resizeMode.value === "endpoints"
							? {
									halfWidth: live.endpointHalfLength.value,
									halfHeight: live.halfHeight.value,
								}
							: readLiveBox(live);
					send(landResize, id, readLiveTransform(live), commitBox);
				}
			} else {
				live.duplicating.value = false;
				send(landCommit, id, readLiveTransform(live));
			}
		} else {
			live.duplicating.value = false;
			if (id !== null) send(landNothing);
		}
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
			const group =
				onSelectGroup && !singleHeld.value
					? groupAt(groups.value, target.id, selected)
					: null;
			if (group && onSelectGroup) {
				holdGroup(live, group);
				send(landSelectGroup, group.ids);
			} else {
				holdLayer(live, target.id, target);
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
				resetLiveToStart(live, panStart.value);
				live.heldId.value = null;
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
			const elbow = live.elbow.value;
			panStart.value = {
				transform: readLiveTransform(live),
				box: readLiveBox(live),
				endpointHalfLength: live.endpointHalfLength.value,
				controlMode: live.controlMode.value,
				elbow,
				elbowSides: elbow && liveElbowSides(live, elbow),
				controlX: live.controlX.value,
				controlY: live.controlY.value,
			};
			const canDupBody =
				canDuplicate &&
				dragHandle.value === null &&
				!pinned.value &&
				activeCount.value === 1 &&
				oneFinger &&
				holding();
			live.duplicating.value = canDupBody && (altHeld?.value ?? false);
			const held = live.heldId.value;
			const heldGroup =
				held === SELECTION_GROUP_ID ? live.groupIds.value : null;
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
		},
		onUpdate: (event) => {
			panUpdated.value = true;
			travel.value = continueTravel(travel.value, event);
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
			startScaleX.value = live.scaleX.value;
			startScaleY.value = live.scaleY.value;
		},
		onUpdate: (event) => {
			if (!holding() || dragHandle.value !== null) return;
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
			startRotation.value = live.rotation.value;
		},
		onUpdate: (event) => {
			if (!holding() || dragHandle.value !== null) return;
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
	return { transformGesture, sent, landed };
}
