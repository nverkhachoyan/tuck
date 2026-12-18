import {
	useCompetingGestures,
	useHoverGesture,
	usePanGesture,
	usePinchGesture,
	useRotationGesture,
	useSimultaneousGestures,
} from "react-native-gesture-handler";
import { type SharedValue, useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { hapticTick } from "@/platform/haptics";
import type {
	Box,
	GroupTransformChange,
	Point,
	Size,
	Transform,
} from "../../document/geometry";
import { minTextWidth } from "../../layers/text/text";
import { measureLiveTextHalfHeight } from "../../render/liveText";
import {
	continueTravel,
	type PointerTravel,
	startTravel,
} from "../input/pointerTravel";
import { useCanvasTap } from "../input/useCanvasTap";
import {
	type DocumentViewport,
	viewPointToDocument,
} from "../viewport/viewport";
import { type GroupFrame, groupAt } from "./groupSelection";
import {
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
import {
	holdGroup,
	holdLayer,
	type LiveTransform,
	liveGroupChange,
	readLiveBox,
	readLiveHandleExtras,
	readLiveTransform,
	SELECTION_GROUP_ID,
} from "./liveTransform";
import { type AxisLines, snapLinesFor } from "./snapping";
import {
	anchorTopEdge,
	computeControlDrag,
	computeLineEndDrag,
	computeResizedFrame,
	computeScaledPair,
	computeSnappedMove,
	computeSnappedRotation,
} from "./transformGestureMath";

const NO_LINES: AxisLines = { edges: [], centers: [] };

export function useLayerTransformGesture({
	live,
	aspectLocked,
	layers,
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
	onResize,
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
	layers: SharedValue<readonly LayerTarget[]>;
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
	onCommitGroup?: (change: GroupTransformChange) => void;
	// `box` is in layer-space units.
	onResize: (id: string, transform: Transform, box: Box) => void;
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
	const dragHandle = useSharedValue<Handle | null>(null);
	// Assign `panStart` whole: Reanimated does not track nested field writes.
	const panStart = useSharedValue<{
		transform: Transform;
		box: Box;
		endpointHalfLength: number;
		controlX: number;
		controlY: number;
	}>({
		transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
		box: { halfWidth: 0, halfHeight: 0 },
		endpointHalfLength: 0,
		controlX: 0,
		controlY: 0,
	});
	// How many of pan, pinch, and rotate are running; the last to end commits.
	const activeCount = useSharedValue(0);
	const moved = useSharedValue(false);
	const resizedBox = useSharedValue(false);
	const controlMoved = useSharedValue(false);
	const snapLines = useSharedValue({ x: NO_LINES, y: NO_LINES });
	const ownsDrag = useSharedValue(false);
	const pinned = useSharedValue(false);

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
			snapLines.value,
			viewport.scale,
		);
		settle(live.x, x, movedTo.snappedX);
		settle(live.y, y, movedTo.snappedY);
		live.guideX.value = movedTo.guideX;
		live.guideY.value = movedTo.guideY;
	};

	const scaleTo = (scale: number, fromScaleX: number, fromScaleY: number) => {
		"worklet";
		const { scaleX, scaleY } = computeScaledPair(scale, fromScaleX, fromScaleY);
		live.scaleX.value = scaleX;
		live.scaleY.value = scaleY;
	};

	const rotateTo = (angle: number) => {
		"worklet";
		settle(live.rotation, angle, computeSnappedRotation(angle));
	};

	const resizeTo = (handle: ResizeHandle, from: Point, to: Point) => {
		"worklet";
		const { transform: start, box } = panStart.value;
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
		}
		resizedBox.value = next.resizedBox;
	};

	const dragEndTo = (handle: ResizeHandle, from: Point, to: Point) => {
		"worklet";
		const { transform: start, box, endpointHalfLength } = panStart.value;
		const line = computeLineEndDrag(
			start,
			endpointHalfLength,
			handle,
			from,
			to,
			viewport.scale,
		);
		const extraX = Math.max(0, box.halfWidth - endpointHalfLength);
		settle(live.rotation, line.rotation, line.snappedRotation);
		live.x.value = line.x;
		live.y.value = line.y;
		live.endpointHalfLength.value = line.halfWidth;
		live.halfWidth.value = line.halfWidth + extraX;
		resizedBox.value = true;
	};

	const dragControlTo = (to: Point) => {
		"worklet";
		const { transform: start, box, controlY } = panStart.value;
		const mode = live.controlMode.value;
		const next = computeControlDrag(start, mode, to, viewport.scale);
		if (mode === "bend") {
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
		} else if (mode === "point") {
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

	const gestureEnded = () => {
		"worklet";
		activeCount.value = Math.max(0, activeCount.value - 1);
		if (activeCount.value > 0) return;
		const id = live.heldId.value;
		live.controlActive.value = false;
		if (moved.value && id !== null && holding()) {
			if (id === SELECTION_GROUP_ID) {
				if (onCommitGroup) {
					scheduleOnRN(onCommitGroup, liveGroupChange(live));
				}
			} else if (controlMoved.value) {
				if (onCommitControl) {
					scheduleOnRN(onCommitControl, id, {
						x: live.controlX.value,
						y: live.controlY.value,
					});
				}
			} else if (resizedBox.value) {
				const commitBox =
					live.resizeMode.value === "endpoints"
						? {
								halfWidth: live.endpointHalfLength.value,
								halfHeight: live.halfHeight.value,
							}
						: readLiveBox(live);
				scheduleOnRN(onResize, id, readLiveTransform(live), commitBox);
			} else {
				scheduleOnRN(onCommit, id, readLiveTransform(live));
			}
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
				scheduleOnRN(onSelectGroup, group.ids);
			} else {
				holdLayer(live, target.id, target);
				scheduleOnRN(onSelect, target.id);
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

	// Starts on activation (not touch-down) so a tap on an unselected layer stays
	// a plain select; in `dragOnly`, a second finger belongs to the view.
	const pan = usePanGesture({
		enabled,
		maxPointers: dragOnly ? 1 : 10,
		onBegin: (event) => {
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
			if (!ownsDrag.value) return;
			gestureStarted();
			pinned.value = false;
			if (dragHandle.value === "control") {
				live.controlActive.value = true;
			}
			// Unless it grabbed a handle or more than one finger is at work.
			if (
				dragHandle.value === null &&
				activeCount.value === 1 &&
				event.numberOfPointers === 1
			) {
				pickUp();
			}
			panStart.value = {
				transform: readLiveTransform(live),
				box: readLiveBox(live),
				endpointHalfLength: live.endpointHalfLength.value,
				controlX: live.controlX.value,
				controlY: live.controlY.value,
			};
			const held = live.heldId.value;
			const heldGroup =
				held === SELECTION_GROUP_ID ? live.groupIds.value : null;
			snapLines.value = snapLinesFor(
				documentSize,
				layers.value.filter((target) =>
					heldGroup ? !heldGroup.includes(target.id) : target.id !== held,
				),
			);
		},
		onUpdate: (event) => {
			travel.value = continueTravel(travel.value, event);
			const { dx, dy } = travel.value;
			if (!ownsDrag.value || !holding()) return;

			const handle = dragHandle.value;
			if (handle !== null) {
				dragHandleBy(handle, dx, dy);
			} else if (pinned.value) {
				return;
			} else {
				const start = panStart.value.transform;
				moveTo(start.x + dx / viewport.scale, start.y + dy / viewport.scale);
			}
			moved.value = true;
		},
		onDeactivate: () => {
			if (ownsDrag.value) gestureEnded();
		},
		onFinalize: () => {
			ownsDrag.value = false;
			dragHandle.value = null;
			live.controlActive.value = false;
			live.guideX.value = null;
			live.guideY.value = null;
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
		onDeactivate: gestureEnded,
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
		onDeactivate: gestureEnded,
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
	return useSimultaneousGestures(hover, raceTap);
}
