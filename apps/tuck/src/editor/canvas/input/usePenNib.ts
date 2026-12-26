import { useMemo } from "react";
import { type SharedValue, useSharedValue } from "react-native-reanimated";
import { pressureShare, speedShare } from "../../layers/drawing/penWidths";

type PenEvent = { x: number; y: number; stylusData?: { pressure: number } };

// How long a change in speed or pressure takes to show, in milliseconds.
const SPEED_LAG = 45;
const PRESSURE_LAG = 15;
// Two events can arrive together, which would read as a jump in speed.
const MIN_STEP_MS = 4;

// All worklets. `shares` has one share of the pen's width for each point kept,
// or none for a line that's even.
export type PenNib = {
	shares: SharedValue<number[]>;
	press: (event: PenEvent) => void;
	move: (event: PenEvent) => void;
	mark: () => void;
	clear: () => void;
};

// Below 0, the speed or pressure isn't known yet. Only a stylus sends a pressure,
// and one that can't sense it sends 0.
export function usePenNib(): PenNib {
	const shares = useSharedValue<number[]>([]);
	const speed = useSharedValue(-1);
	const pressure = useSharedValue(-1);
	const lastX = useSharedValue(0);
	const lastY = useSharedValue(0);
	const lastAt = useSharedValue(0);

	return useMemo(() => {
		const feel = (event: PenEvent, elapsed: number) => {
			"worklet";
			const now = event.stylusData?.pressure ?? 0;
			if (now <= 0) return;
			const before = pressure.value;
			pressure.value =
				before < 0
					? now
					: before + (now - before) * (1 - Math.exp(-elapsed / PRESSURE_LAG));
		};
		const share = () => {
			"worklet";
			if (pressure.value > 0) return pressureShare(pressure.value);
			return speed.value < 0 ? 1 : speedShare(speed.value);
		};
		return {
			shares,
			press: (event) => {
				"worklet";
				speed.value = -1;
				pressure.value = -1;
				lastX.value = event.x;
				lastY.value = event.y;
				lastAt.value = Date.now();
				feel(event, 0);
				shares.value = [];
			},
			move: (event) => {
				"worklet";
				const now = Date.now();
				const elapsed = now - lastAt.value;
				if (elapsed < MIN_STEP_MS) return;
				const distance = Math.hypot(
					event.x - lastX.value,
					event.y - lastY.value,
				);
				const before = speed.value;
				const latest = distance / elapsed;
				speed.value =
					before < 0
						? latest
						: before + (latest - before) * (1 - Math.exp(-elapsed / SPEED_LAG));
				feel(event, elapsed);
				lastX.value = event.x;
				lastY.value = event.y;
				lastAt.value = now;
			},
			mark: () => {
				"worklet";
				const now = share();
				shares.modify((value) => {
					"worklet";
					value.push(now);
					// The speed isn't known at the first point.
					if (value.length === 2) value[0] = now;
					return value;
				});
			},
			clear: () => {
				"worklet";
				shares.value = [];
			},
		};
	}, [shares, speed, pressure, lastX, lastY, lastAt]);
}
