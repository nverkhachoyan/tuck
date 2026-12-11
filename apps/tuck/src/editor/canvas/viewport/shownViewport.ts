import { useLayoutEffect, useMemo } from "react";
import {
	Easing,
	type SharedValue,
	useReducedMotion,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import type { DocumentViewport } from "./viewport";

const EASE = { duration: 250, easing: Easing.bezier(0.2, 0, 0, 1) };

// What the canvas draws with: it eases to a new viewport that gestures use at once.
export type ShownViewport = {
	scale: SharedValue<number>;
	offsetX: SharedValue<number>;
	offsetY: SharedValue<number>;
};

export function useShownViewport(target: DocumentViewport): ShownViewport {
	const scale = useSharedValue(target.scale);
	const offsetX = useSharedValue(target.offsetX);
	const offsetY = useSharedValue(target.offsetY);
	const { scale: toScale, offsetX: toX, offsetY: toY } = target;
	const reduceMotion = useReducedMotion();
	useLayoutEffect(() => {
		// Not from the unmeasured view's zero scale.
		const ease = !reduceMotion && scale.value > 0 && toScale > 0;
		const to = (value: number) => (ease ? withTiming(value, EASE) : value);
		scale.value = to(toScale);
		offsetX.value = to(toX);
		offsetY.value = to(toY);
	}, [toScale, toX, toY, reduceMotion, scale, offsetX, offsetY]);
	return useMemo(
		() => ({ scale, offsetX, offsetY }),
		[scale, offsetX, offsetY],
	);
}

export function readShownViewport(shown: ShownViewport): DocumentViewport {
	"worklet";
	return {
		scale: shown.scale.value,
		offsetX: shown.offsetX.value,
		offsetY: shown.offsetY.value,
	};
}

export function showViewport(
	shown: ShownViewport,
	viewport: DocumentViewport,
): void {
	"worklet";
	shown.scale.value = viewport.scale;
	shown.offsetX.value = viewport.offsetX;
	shown.offsetY.value = viewport.offsetY;
}
