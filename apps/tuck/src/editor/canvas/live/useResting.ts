import { useLayoutEffect } from "react";
import { Platform } from "react-native";
import { type SharedValue, useSharedValue } from "react-native-reanimated";
import { scheduleOnUI } from "react-native-worklets";

function rest<T>(resting: SharedValue<T>, value: T) {
	"worklet";
	resting.value = value;
}

declare global {
	// Reanimated's, which runs whatever mappers are due.
	var __mapperRun: (() => void) | undefined;
}

function runMappers() {
	"worklet";
	queueMicrotask(() => globalThis.__mapperRun?.());
}

// Call after queueing a write that must show in the frame of a new tree. Web Skia draws
// that tree in an earlier job of the same animation frame, and the mappers the write
// wakes normally run before the frame is painted. But after a mapper has written during
// a run, Reanimated holds the next run for the following frame.
export function showQueuedWrites() {
	if (Platform.OS === "web") scheduleOnUI(runMappers);
}

// What a layer goes back to once `live` moves on. A derived value that closed over it
// instead would draw a frame with the old one, as its closure is replaced only in a
// passive effect. Queued like `SyncSelection`, since the tree still on screen reads it.
// `value` must be stable between renders.
export function useResting<T>(value: T): SharedValue<T> {
	const resting = useSharedValue(value);
	useLayoutEffect(() => {
		scheduleOnUI(rest, resting, value);
		showQueuedWrites();
	}, [resting, value]);
	return resting;
}
