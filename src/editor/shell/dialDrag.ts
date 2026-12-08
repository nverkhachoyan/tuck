import type { DerivedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { hapticTick } from "@/platform/haptics";

// `step` is one unit of the readout, drawn `pxPerStep` apart. `tickEvery`,
// `majorEvery`, and `snap` (how near 0 the value settles on it) count steps.
export type DialScale = {
	step: number;
	pxPerStep: number;
	tickEvery: number;
	majorEvery: number;
	snap: number;
	wholeSteps?: boolean;
};

// For a drag outside the dial too, as dragging over the photo does in Adjust.
export type DialDrag = {
	value: DerivedValue<number>;
	scale: DialScale;
	max: number;
	onBegin: () => void;
	onChange: (value: number) => void;
	onEnd: () => void;
};

// Where `travel` pixels from `start` take the value. `current`, where it is now,
// only decides whether landing on 0 ticks.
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
