import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import {
	type DerivedValue,
	useAnimatedReaction,
} from "react-native-reanimated";
import { Skia, type SkPicture } from "react-native-skia";

type Freeable = { dispose: () => void };

const web = Platform.OS === "web";

export function emptyPicture(): SkPicture {
	"worklet";
	const recorder = Skia.PictureRecorder();
	recorder.beginRecording(Skia.XYWHRect(0, 0, 1, 1));
	const picture = recorder.finishRecordingAsPicture();
	recorder.dispose();
	return picture;
}

// Waits two frames because web Skia can replay the prior recording for a frame.
function afterTwoFrames(then: () => void) {
	"worklet";
	requestAnimationFrame(() => requestAnimationFrame(then));
}

export function noted<T extends Freeable | null>(
	built: Freeable[],
	object: T,
): T {
	"worklet";
	if (web && object) built.push(object);
	return object;
}

export function useBuilt(): Freeable[] {
	const [built] = useState<Freeable[]>(() => []);
	return built;
}

// On web garbage collection is late or never. Each is `noted` as it's built, since a
// reaction misses the first, and only those are freed: a value may also be cached.
export function useFreeReplaced(
	built: Freeable[],
	value: Pick<DerivedValue<Freeable | null>, "value">,
	secondValue: Pick<DerivedValue<Freeable | null>, "value"> = value,
	thirdValue: Pick<DerivedValue<Freeable | null>, "value"> = value,
	fourthValue: Pick<DerivedValue<Freeable | null>, "value"> = value,
) {
	useAnimatedReaction(
		() =>
			web
				? [value.value, secondValue.value, thirdValue.value, fourthValue.value]
				: null,
		(now) => {
			if (!now) return;
			const stale = built.filter((each) => !now.includes(each));
			if (stale.length === 0) return;
			built.splice(
				0,
				built.length,
				...built.filter((each) => now.includes(each)),
			);
			afterTwoFrames(() => {
				for (const each of new Set(stale)) each.dispose();
			});
		},
	);
	// Kept across a remount, as development's strict mode does.
	const mounted = useRef(false);
	useEffect(() => {
		if (!web) return;
		mounted.current = true;
		return () => {
			mounted.current = false;
			afterTwoFrames(() => {
				if (mounted.current) return;
				for (const each of new Set(built.splice(0))) each.dispose();
			});
		};
	}, [built]);
}
