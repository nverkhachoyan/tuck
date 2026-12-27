import { useCallback } from "react";
import {
	useCompetingGestures,
	usePanGesture,
	useTapGesture,
} from "react-native-gesture-handler";
import { type SharedValue, useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import {
	isUnseenDrag,
	lateTravel,
	type Press,
	pressAfterUpdate,
	pressAt,
} from "@/ui/lateDrag";
import { draggedDialValue } from "../../controls/dialDrag";
import type { EditorDocument } from "../../document/document";
import { hitTestBox, type Point } from "../../document/geometry";
import { findLayerAt, type LayerTarget, regionAt } from "../selection/hitTest";
import { layerBounds } from "../selection/layerBounds";
import { insideDocument } from "../strokes/strokeBehaviors";
import type { CanvasInput } from "./canvasInput";
import type { CanvasLookups } from "./canvasTool";
import { isMouseWithKeys } from "./heldKeys";
import {
	anyFingerMoved,
	type Finger,
	landFingers,
	TAP_SLOP_PX,
} from "./pointerTravel";

// Cap duration so a slow two-finger pinch is not treated as an undo tap.
const TWO_FINGER_TAP_MS = 300;

const DIAL_ACTIVE_PX = 8;
const DIAL_FAIL_PX = 16;

// A tap that fails is reset while its finger is still down, so on web a second
// finger begins it afresh. This pan never activates, so it sees every finger.
export function useLoneFinger(touched: SharedValue<boolean>) {
	const alone = useSharedValue(true);
	const gesture = usePanGesture({
		minDistance: Number.MAX_SAFE_INTEGER,
		onTouchesDown: (event) => {
			alone.value = event.numberOfTouches === 1;
			touched.value = true;
		},
		// iOS finalizes late, once a press elsewhere may have begun.
		onTouchesUp: (event) => {
			if (event.numberOfTouches === 0) touched.value = false;
		},
		onFinalize: () => {
			touched.value = false;
		},
	});
	return { gesture, alone };
}

export function useCanvasTap(
	onTap: (screenX: number, screenY: number, byMouse: boolean) => void,
	alone: SharedValue<boolean>,
	{ maxDistance = TAP_SLOP_PX, enabled = true } = {},
) {
	return useTapGesture({
		enabled,
		maxDistance,
		onDeactivate: (event) => {
			if (event.canceled || !alone.value) return;
			scheduleOnRN(onTap, event.x, event.y, isMouseWithKeys(event.pointerType));
		},
	});
}

export function useTwoFingerTap(onTap: () => void, enabled: boolean) {
	// `maxDistance` follows the fingers' midpoint, which a quick pinch or twist
	// leaves in place.
	const landed = useSharedValue<Finger[]>([]);
	const moved = useSharedValue(false);
	return useTapGesture({
		enabled,
		minPointers: 2,
		maxDistance: TAP_SLOP_PX,
		maxDuration: TWO_FINGER_TAP_MS,
		onTouchesDown: ({ changedTouches, allTouches }) => {
			const kept = landFingers(landed.value, changedTouches, allTouches);
			if (kept.length === changedTouches.length) moved.value = false;
			landed.value = kept;
		},
		onTouchesMove: ({ allTouches }) => {
			if (anyFingerMoved(landed.value, allTouches, TAP_SLOP_PX)) {
				moved.value = true;
			}
		},
		onDeactivate: (event) => {
			if (!event.canceled && !moved.value) scheduleOnRN(onTap);
		},
	});
}

/**
 * Taps while the canvas shows regions: on one, or on the image they're in. With
 * only a view to pan, every tap is away from the tool.
 */
export function useRegionTap({
	input,
	scale,
	lookups,
	targets,
	document,
	tapOnNothing,
	alone,
}: {
	input: Extract<CanvasInput, { type: "regions" | "view" }> | null;
	scale: number;
	lookups: CanvasLookups;
	targets: readonly LayerTarget[];
	document: EditorDocument;
	tapOnNothing: (point: Point | null) => void;
	alone: SharedValue<boolean>;
}) {
	const handleTap = useCallback(
		(screenX: number, screenY: number) => {
			if (!input || scale === 0) return;
			const point = lookups.toDocument(screenX, screenY);
			if (input.type === "view") {
				lookups.tapAway(point);
				return;
			}
			const hit = regionAt(input.regions, point, 10 / scale);
			if (hit) {
				tapOnNothing(null);
				input.onTap(hit, point);
				return;
			}
			const under = findLayerAt(targets, point)?.id ?? null;
			const image = document.layers.find((layer) => layer.id === input.imageId);
			// A locked image can't be hit, and shows only inside the document.
			const onImage =
				under === null
					? image !== undefined &&
						insideDocument(document, point) &&
						hitTestBox(image.transform, layerBounds(image), point)
					: under === input.imageId;
			if (onImage) tapOnNothing({ x: screenX, y: screenY });
			else lookups.tapAway(point);
		},
		[input, scale, lookups, targets, document, tapOnNothing],
	);
	return useCanvasTap(handleTap, alone, { enabled: input !== null });
}

/** A phone's dial: dragging anywhere on the canvas turns it, and a tap puts it away. */
export function useDialGesture({
	input,
	scale,
	lookups,
	alone,
}: {
	input: Extract<CanvasInput, { type: "dial" }> | null;
	scale: number;
	lookups: CanvasLookups;
	alone: SharedValue<boolean>;
}) {
	const drag = input?.drag;
	const start = useSharedValue(0);
	const dragging = useSharedValue(false);
	const press = useSharedValue<Press | null>(null);
	const late = useSharedValue(0);
	const handleTap = useCallback(
		(screenX: number, screenY: number) => {
			if (scale === 0) return;
			lookups.tapAway(lookups.toDocument(screenX, screenY));
		},
		[lookups, scale],
	);
	const tap = useCanvasTap(handleTap, alone, { enabled: input !== null });
	const turn = (translationX: number) => {
		"worklet";
		if (!drag) return;
		drag.onChange(
			draggedDialValue(
				start.value,
				translationX + late.value,
				drag.value.value,
				drag.scale,
				drag.max,
			),
		);
	};
	const pan = usePanGesture({
		enabled: input !== null,
		activeOffsetX: [-DIAL_ACTIVE_PX, DIAL_ACTIVE_PX],
		failOffsetY: [-DIAL_FAIL_PX, DIAL_FAIL_PX],
		onTouchesDown: (event) => {
			if (event.numberOfTouches > 1) press.value = null;
		},
		onBegin: (event) => {
			press.value = pressAt(event);
		},
		onActivate: (event) => {
			if (!drag) return;
			late.value = lateTravel(press.value, event, DIAL_ACTIVE_PX).x;
			dragging.value = true;
			start.value = drag.value.value;
			drag.onBegin();
		},
		onUpdate: (event) => {
			press.value = pressAfterUpdate(press.value);
			if (event.numberOfPointers <= 1) turn(event.translationX);
		},
		onDeactivate: (event) => {
			if (isUnseenDrag(press.value, event)) turn(event.translationX);
		},
		onFinalize: () => {
			if (!dragging.value) return;
			dragging.value = false;
			drag?.onEnd();
		},
	});
	return useCompetingGestures(pan, tap);
}
