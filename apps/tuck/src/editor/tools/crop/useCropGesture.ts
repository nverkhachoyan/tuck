import {
	type PanGestureActiveEvent,
	useHoverGesture,
	usePanGesture,
	useSimultaneousGestures,
} from "react-native-gesture-handler";
import {
	type DerivedValue,
	type SharedValue,
	useSharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { hapticTick } from "@/platform/haptics";
import {
	isUnseenDrag,
	type Press,
	pressAfterUpdate,
	pressAt,
} from "@/ui/lateDrag";
import {
	handleMetrics,
	hasFinePointer,
} from "../../canvas/selection/handleMetrics";
import {
	type DocumentViewport,
	viewRectToDocument,
} from "../../canvas/viewport/viewport";
import type { Rect, Size } from "../../document/geometry";
import { type CropHandle, cropHandleAt, dragCrop } from "./cropDrag";
import { type CropState, cropAngle } from "./cropGeometry";

// In screen pixels: the smallest the box gets, and how close its edges come
// to the photo's before snapping.
const MIN_BOX_PX = 48;
const SNAP_PX = 10;

/**
 * Dragging the crop box's corners and sides resizes it, and dragging inside
 * it moves it, in crop space (see `cropGeometry.ts`). The box stays in
 * `area`, on screen; `onEnd` runs after each drag, so the view can refit to it. With a
 * mouse, hovering reports the handle under the pointer, for cursors.
 */
export function useCropGesture({
	crop,
	viewport,
	area,
	photo,
	ratio,
	dragging,
	onEnd,
	onHover,
}: {
	crop: SharedValue<CropState>;
	viewport: DerivedValue<DocumentViewport>;
	area: Rect;
	photo: Size;
	ratio: SharedValue<number | null>;
	dragging: SharedValue<boolean>;
	onEnd: () => void;
	onHover: (handle: CropHandle | null) => void;
}) {
	const handle = useSharedValue<CropHandle | null>(null);
	const startBox = useSharedValue<Rect>({ x: 0, y: 0, width: 0, height: 0 });
	const startX = useSharedValue(0);
	const startY = useSharedValue(0);
	const press = useSharedValue<Press | null>(null);
	const snapped = useSharedValue(0);

	// The box's handle under a point on screen.
	const handleAt = (x: number, y: number) => {
		"worklet";
		const { scale, offsetX, offsetY } = viewport.value;
		const { box } = crop.value;
		return cropHandleAt(
			{
				left: box.x * scale + offsetX,
				top: box.y * scale + offsetY,
				right: (box.x + box.width) * scale + offsetX,
				bottom: (box.y + box.height) * scale + offsetY,
			},
			{ x, y },
			handleMetrics.hitRadius,
		);
	};

	const follow = (event: PanGestureActiveEvent) => {
		"worklet";
		const grabbed = handle.value;
		if (grabbed === null) return;
		const { scale, offsetX, offsetY } = viewport.value;
		const state = crop.value;
		const result = dragCrop(
			startBox.value,
			grabbed,
			(event.x - startX.value) / scale,
			(event.y - startY.value) / scale,
			{
				photo,
				angle: cropAngle(state),
				ratio: ratio.value,
				minSize: MIN_BOX_PX / scale,
				// The crop tool fits the content with an inset around it.
				// Using the whole area here leaves that inset as room to drag
				// an edge outward before the view refits after the gesture.
				bounds: viewRectToDocument(
					{
						scale,
						offsetX: offsetX - area.x,
						offsetY: offsetY - area.y,
					},
					area,
				),
				tolerance: SNAP_PX / scale,
			},
		);
		// Ticks as a snap lands, not while it holds.
		if (result.snapped & ~snapped.value) scheduleOnRN(hapticTick);
		snapped.value = result.snapped;
		crop.value = { ...state, box: result.box };
	};

	// One finger: a second would move the reported point to between them.
	const pan = usePanGesture({
		minDistance: 0,
		maxPointers: 1,
		onBegin: (event) => {
			handle.value = handleAt(event.x, event.y);
			startBox.value = crop.value.box;
			startX.value = event.x;
			startY.value = event.y;
			snapped.value = 0;
			press.value = pressAt(event);
		},
		onActivate: () => {
			if (handle.value !== null) dragging.value = true;
		},
		onUpdate: (event) => {
			press.value = pressAfterUpdate(press.value);
			follow(event);
		},
		onDeactivate: (event) => {
			if (isUnseenDrag(press.value, event)) follow(event);
		},
		onFinalize: () => {
			if (handle.value === null) return;
			handle.value = null;
			dragging.value = false;
			scheduleOnRN(onEnd);
		},
	});

	const hover = useHoverGesture({
		enabled: hasFinePointer,
		onBegin: (event) => {
			scheduleOnRN(onHover, handleAt(event.x, event.y));
		},
		onUpdate: (event) => {
			scheduleOnRN(onHover, handleAt(event.x, event.y));
		},
		onDeactivate: () => {
			scheduleOnRN(onHover, null);
		},
	});

	return useSimultaneousGestures(hover, pan);
}
