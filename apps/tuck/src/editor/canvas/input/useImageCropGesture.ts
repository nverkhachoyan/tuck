import {
	type PanGestureActiveEvent,
	useHoverGesture,
	usePanGesture,
	usePinchGesture,
	useSimultaneousGestures,
} from "react-native-gesture-handler";
import { useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import {
	isUnseenDrag,
	type Press,
	pressAfterUpdate,
	pressAt,
} from "@/ui/lateDrag";
import { hasFinePointer } from "../selection/handleMetrics";
import {
	readShownViewport,
	type ShownViewport,
} from "../viewport/shownViewport";
import { viewPointToDocument } from "../viewport/viewport";
import type { CanvasCursor } from "./canvasCursor";
import type { ImageCropInput } from "./canvasInput";

/**
 * UI-thread gestures for in-place image cropping: single-finger handle drag /
 * content pan, two-finger pinch zoom, and desktop hover cursors.
 */
export function useImageCropGesture({
	input,
	shown,
	onCursor,
}: {
	input: ImageCropInput | null;
	shown: ShownViewport;
	onCursor: (cursor: CanvasCursor) => void;
}) {
	const enabled = input !== null;
	const activeHandle = useSharedValue<string | null>(null);
	const startX = useSharedValue(0);
	const startY = useSharedValue(0);
	const press = useSharedValue<Press | null>(null);
	const multiTouch = useSharedValue(false);
	const lastScale = useSharedValue(1);
	const pinching = useSharedValue(false);
	const active = useSharedValue(false);

	const follow = (event: PanGestureActiveEvent) => {
		"worklet";
		if (!input || activeHandle.value === null) return;
		const vp = readShownViewport(shown);
		if (vp.scale <= 0) return;
		input.onDragUpdate(
			(event.x - startX.value) / vp.scale,
			(event.y - startY.value) / vp.scale,
			vp.scale,
		);
	};

	const pan = usePanGesture({
		enabled,
		minDistance: 0,
		onTouchesDown: (event) => {
			if (event.numberOfTouches > 1) {
				multiTouch.value = true;
				if (activeHandle.value !== null) {
					activeHandle.value = null;
					active.value = pinching.value;
					input?.onDragEnd();
				}
			}
		},
		onBegin: (event) => {
			if (!input || multiTouch.value) return;
			const vp = readShownViewport(shown);
			if (vp.scale <= 0) return;
			const docPoint = viewPointToDocument(vp, { x: event.x, y: event.y });
			const handle = input.hitTest(docPoint, vp.scale);
			if (handle === null) return;
			activeHandle.value = handle;
			startX.value = event.x;
			startY.value = event.y;
			press.value = pressAt(event);
			active.value = true;
			input.onDragBegin(handle, docPoint);
		},
		onUpdate: (event) => {
			press.value = pressAfterUpdate(press.value);
			if (!input || activeHandle.value === null) return;
			if (event.numberOfPointers > 1) {
				activeHandle.value = null;
				active.value = pinching.value;
				input.onDragEnd();
				return;
			}
			follow(event);
		},
		onDeactivate: (event) => {
			if (isUnseenDrag(press.value, event)) follow(event);
		},
		onFinalize: () => {
			multiTouch.value = false;
			if (activeHandle.value === null) return;
			activeHandle.value = null;
			active.value = pinching.value;
			input?.onDragEnd();
		},
	});

	const pinch = usePinchGesture({
		enabled,
		onActivate: (event) => {
			if (!input) return;
			lastScale.value = event.scale;
			pinching.value = true;
			active.value = true;
			input.onZoomBegin();
		},
		onUpdate: (event) => {
			if (!input || !pinching.value) return;
			const factor = event.scale / lastScale.value;
			lastScale.value = event.scale;
			const vp = readShownViewport(shown);
			if (vp.scale <= 0) return;
			const docFocal = viewPointToDocument(vp, {
				x: event.focalX,
				y: event.focalY,
			});
			input.onZoomUpdate(factor, docFocal);
		},
		onFinalize: () => {
			if (!pinching.value) return;
			pinching.value = false;
			active.value = activeHandle.value !== null;
			input?.onZoomEnd();
		},
	});

	const updateHover = (screenX: number, screenY: number) => {
		"worklet";
		if (!input) return;
		const vp = readShownViewport(shown);
		if (vp.scale <= 0) return;
		const docPoint = viewPointToDocument(vp, { x: screenX, y: screenY });
		const handle = input.hitTest(docPoint, vp.scale);
		scheduleOnRN(
			onCursor,
			handle === null ? "default" : input.cursorFor(handle),
		);
	};

	const hover = useHoverGesture({
		enabled: hasFinePointer && enabled,
		onBegin: (event) => updateHover(event.x, event.y),
		onUpdate: (event) => updateHover(event.x, event.y),
		onDeactivate: () => {
			scheduleOnRN(onCursor, "default");
		},
	});

	return {
		gesture: useSimultaneousGestures(hover, pan, pinch),
		active,
	};
}
