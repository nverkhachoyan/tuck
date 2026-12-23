import { useLayoutEffect } from "react";
import { type SharedValue, useSharedValue } from "react-native-reanimated";
import { scheduleOnUI } from "react-native-worklets";

function rest<T>(resting: SharedValue<T>, value: T) {
	"worklet";
	resting.value = value;
}

// What a layer goes back to once `live` moves on. A derived value that closed over it
// instead would draw a frame with the old one, as its closure is replaced only in a
// passive effect. Queued like `SyncSelection`, since the tree still on screen reads it.
// `value` must be stable between renders.
export function useResting<T>(value: T): SharedValue<T> {
	const resting = useSharedValue(value);
	useLayoutEffect(() => {
		scheduleOnUI(rest, resting, value);
	}, [resting, value]);
	return resting;
}
