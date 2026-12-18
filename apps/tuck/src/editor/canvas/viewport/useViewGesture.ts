import {
	usePanGesture,
	usePinchGesture,
	useSimultaneousGestures,
} from "react-native-gesture-handler";
import { useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import {
	continueTravel,
	type PointerTravel,
	startTravel,
} from "../input/pointerTravel";
import type { LiveTransform } from "../selection/liveTransform";
import {
	readShownViewport,
	type ShownViewport,
	showViewport,
} from "./shownViewport";
import {
	type DocumentViewport,
	panViewport,
	type ViewFrame,
	zoomViewportAbout,
} from "./viewport";

// Applies per-frame deltas so hitting a clamp limit gives way immediately when
// reversing; stands aside while a gesture holds a layer in `live`.
export function useViewGesture({
	shown,
	frame,
	live,
	twoFingers,
	shouldTakeOneFingerDrag,
	onCommit,
}: {
	shown: ShownViewport;
	frame: ViewFrame;
	live: LiveTransform;
	twoFingers: boolean;
	// Worklet; when non-null, one finger pans where this returns true.
	shouldTakeOneFingerDrag:
		| ((screenX: number, screenY: number) => boolean)
		| null;
	onCommit: (viewport: DocumentViewport) => void;
}) {
	const lastScale = useSharedValue(1);
	const travel = useSharedValue<PointerTravel>(
		startTravel({ x: 0, y: 0, numberOfPointers: 0 }),
	);
	const ownsOneFingerDrag = useSharedValue(false);
	const activeCount = useSharedValue(0);
	const moved = useSharedValue(false);
	const active = useSharedValue(false);

	const started = () => {
		"worklet";
		if (activeCount.value === 0) moved.value = false;
		activeCount.value += 1;
	};
	const ended = () => {
		"worklet";
		activeCount.value = Math.max(0, activeCount.value - 1);
		if (activeCount.value === 0) {
			active.value = false;
			if (moved.value) {
				scheduleOnRN(onCommit, readShownViewport(shown));
			}
		}
	};
	const show = (viewport: DocumentViewport) => {
		"worklet";
		showViewport(shown, viewport);
		moved.value = true;
		active.value = true;
	};

	const pinch = usePinchGesture({
		enabled: twoFingers,
		onActivate: (event) => {
			lastScale.value = event.scale;
			started();
		},
		onUpdate: (event) => {
			const factor = event.scale / lastScale.value;
			lastScale.value = event.scale;
			if (live.heldId.value !== null) return;
			show(
				zoomViewportAbout(frame, readShownViewport(shown), factor, {
					x: event.focalX,
					y: event.focalY,
				}),
			);
		},
		onDeactivate: ended,
	});

	// The fingers' midpoint jumps as one lands or lifts, which `travel`
	// leaves out.
	const pan = usePanGesture({
		enabled: twoFingers || shouldTakeOneFingerDrag !== null,
		minPointers: shouldTakeOneFingerDrag ? 1 : 2,
		onBegin: (event) => {
			ownsOneFingerDrag.value =
				shouldTakeOneFingerDrag?.(event.x, event.y) ?? false;
		},
		onActivate: (event) => {
			travel.value = startTravel(event);
			started();
		},
		onUpdate: (event) => {
			const before = travel.value;
			const after = continueTravel(before, event);
			travel.value = after;
			const allowed =
				event.numberOfPointers < 2 ? ownsOneFingerDrag.value : twoFingers;
			if (!allowed || live.heldId.value !== null) return;
			show(
				panViewport(
					frame,
					readShownViewport(shown),
					after.dx - before.dx,
					after.dy - before.dy,
				),
			);
		},
		onDeactivate: ended,
	});

	return { gesture: useSimultaneousGestures(pinch, pan), active };
}
