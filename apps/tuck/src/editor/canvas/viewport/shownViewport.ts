import { useLayoutEffect, useMemo } from "react";
import {
	Easing,
	type SharedValue,
	useReducedMotion,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import { scheduleOnUI } from "react-native-worklets";
import type { DocumentViewport } from "./viewport";

const EASE = { duration: 250, easing: Easing.bezier(0.2, 0, 0, 1) };

// What the canvas draws with: it eases to a new viewport that gestures use at once.
export type ShownViewport = {
	scale: SharedValue<number>;
	offsetX: SharedValue<number>;
	offsetY: SharedValue<number>;
};

export function showViewport(
	shown: ShownViewport,
	viewport: DocumentViewport,
): void {
	"worklet";
	shown.scale.value = viewport.scale;
	shown.offsetX.value = viewport.offsetX;
	shown.offsetY.value = viewport.offsetY;
}

function easeViewport(
	shown: ShownViewport,
	target: DocumentViewport,
	reduceMotion: boolean,
) {
	"worklet";
	// Not to or from the unmeasured view's zero scale.
	if (reduceMotion || shown.scale.value === 0 || target.scale === 0) {
		showViewport(shown, target);
		return;
	}
	shown.scale.value = withTiming(target.scale, EASE);
	shown.offsetX.value = withTiming(target.offsetX, EASE);
	shown.offsetY.value = withTiming(target.offsetY, EASE);
}

export function useShownViewport(target: DocumentViewport): ShownViewport {
	const scale = useSharedValue(target.scale);
	const offsetX = useSharedValue(target.offsetX);
	const offsetY = useSharedValue(target.offsetY);
	const shown = useMemo(
		() => ({ scale, offsetX, offsetY }),
		[scale, offsetX, offsetY],
	);
	// Once measured, before the canvas draws: its scene can't mount at a zero scale.
	useLayoutEffect(() => {
		if (shown.scale.value === 0) showViewport(shown, target);
	}, [shown, target]);
	return shown;
}

// Inside `<Canvas>` like `SyncSelection`, so a new document isn't drawn after the
// viewport that fits it.
export function SyncViewport({
	shown,
	target,
}: {
	shown: ShownViewport;
	target: DocumentViewport;
}) {
	const { scale, offsetX, offsetY } = target;
	const reduceMotion = useReducedMotion();
	useLayoutEffect(() => {
		scheduleOnUI(
			easeViewport,
			shown,
			{ scale, offsetX, offsetY },
			reduceMotion,
		);
	}, [shown, scale, offsetX, offsetY, reduceMotion]);
	return null;
}

export function readShownViewport(shown: ShownViewport): DocumentViewport {
	"worklet";
	return {
		scale: shown.scale.value,
		offsetX: shown.offsetX.value,
		offsetY: shown.offsetY.value,
	};
}
