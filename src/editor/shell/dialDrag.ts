import type { DerivedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { hapticTick } from "@/platform/haptics";

// `step` is one readout unit drawn `pxPerStep` apart; values within `snap`
// steps of 0 settle on 0.
export type DialScale = {
	step: number;
	pxPerStep: number;
	tickEvery: number;
	majorEvery: number;
	snap: number;
	wholeSteps?: boolean;
};

export type DialDrag = {
	value: DerivedValue<number>;
	scale: DialScale;
	max: number;
	onBegin: () => void;
	onChange: (value: number) => void;
	onEnd: () => void;
};

// Maps `travel` pixels from `start` into [-max, max], snapping to 0 with a
// haptic tick when crossing into the snap zone.
export function draggedDialValue(
	start: number,
	travel: number,
	current: number,
	scale: DialScale,
	max: number,
): number {
	"worklet";
	const { step, pxPerStep, snap, wholeSteps } = scale;
	let next = Math.min(max, Math.max(-max, start + (travel / pxPerStep) * step));
	if (wholeSteps) next = Math.round(next / step) * step;
	if (Math.abs(next / step) < snap) {
		if (current !== 0) scheduleOnRN(hapticTick);
		next = 0;
	}
	return next;
}
