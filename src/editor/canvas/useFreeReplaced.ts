import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import {
	type DerivedValue,
	useAnimatedReaction,
} from "react-native-reanimated";
import type { SkPath } from "react-native-skia";

const web = Platform.OS === "web";

// Waits two frames because web Skia can replay the prior recording for a frame.
function afterTwoFrames(then: () => void) {
	"worklet";
	requestAnimationFrame(() => requestAnimationFrame(then));
}

export function noted<T extends SkPath | null>(built: SkPath[], path: T): T {
	"worklet";
	if (web && path) built.push(path);
	return path;
}

export function usePathsBuilt(): SkPath[] {
	const [built] = useState<SkPath[]>(() => []);
	return built;
}

// CanvasKit never frees an SkPath on web. Every path is `noted` as it's built, since
// a reaction never sees the first, or one replaced between two of its runs.
export function useFreeReplaced(
	built: SkPath[],
	path: DerivedValue<SkPath>,
	secondPath: DerivedValue<SkPath> = path,
) {
	useAnimatedReaction(
		() => (web ? [path.value, secondPath.value] : null),
		(now) => {
			if (!now) return;
			const stale = built.filter((each) => !now.includes(each));
			if (stale.length === 0) return;
			built.length = 0;
			built.push(...new Set(now));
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
