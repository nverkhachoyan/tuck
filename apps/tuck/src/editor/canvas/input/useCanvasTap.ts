import { usePanGesture, useTapGesture } from "react-native-gesture-handler";
import { type SharedValue, useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { anyFingerMoved, type Finger, landFingers } from "./pointerTravel";
import { TAP_SLOP_PX } from "./strokeIntent";
import { isMouseWithKeys } from "./useModifierKeys";

// Cap duration so a slow two-finger pinch is not treated as an undo tap.
const TWO_FINGER_TAP_MS = 300;

// A tap that fails is reset while its finger is still down, so on web a second
// finger begins it afresh. This pan never activates, so it sees every finger.
export function useLoneFinger() {
	const alone = useSharedValue(true);
	const gesture = usePanGesture({
		minDistance: Number.MAX_SAFE_INTEGER,
		onTouchesDown: (event) => {
			alone.value = event.numberOfTouches === 1;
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
