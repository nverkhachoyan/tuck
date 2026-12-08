import { useTapGesture } from "react-native-gesture-handler";
import { scheduleOnRN } from "react-native-worklets";
import { TAP_SLOP_PX } from "./strokeIntent";

// Cap duration so a slow two-finger pinch is not treated as an undo tap.
const TWO_FINGER_TAP_MS = 300;

export function useCanvasTap(
	onTap: (screenX: number, screenY: number) => void,
	enabled: boolean = true,
) {
	return useTapGesture({
		enabled,
		maxDistance: TAP_SLOP_PX,
		onDeactivate: (event) => {
			if (!event.canceled) scheduleOnRN(onTap, event.x, event.y);
		},
	});
}

export function useTwoFingerTap(onTap: () => void, enabled: boolean) {
	return useTapGesture({
		enabled,
		minPointers: 2,
		maxDistance: TAP_SLOP_PX,
		maxDuration: TWO_FINGER_TAP_MS,
		onDeactivate: (event) => {
			if (!event.canceled) scheduleOnRN(onTap);
		},
	});
}
