import { useRef } from "react";
import type { LayoutChangeEvent } from "react-native";
import { usePanGesture } from "react-native-gesture-handler";

// Reports clamped (0..1) and unclamped pointer coordinates across a view; unclamped values let relative drags track past the edges.
export function useNormalizedDrag(
	onMove: (x: number, y: number, rawX: number, rawY: number) => void,
	onEnd?: () => void,
) {
	const size = useRef({ width: 1, height: 1 });
	const handlers = useRef({ onMove, onEnd });
	handlers.current = { onMove, onEnd };
	const move = (x: number, y: number) => {
		const { width, height } = size.current;
		handlers.current.onMove(
			Math.min(1, Math.max(0, x / width)),
			Math.min(1, Math.max(0, y / height)),
			x / width,
			y / height,
		);
	};
	// On iOS a pan only activates once the finger moves, so taps commit via onFinalize.
	const gesture = usePanGesture({
		runOnJS: true,
		minDistance: 0,
		onBegin: (event) => move(event.x, event.y),
		onUpdate: (event) => move(event.x, event.y),
		onFinalize: () => handlers.current.onEnd?.(),
	});
	const onLayout = (event: LayoutChangeEvent) => {
		const { width, height } = event.nativeEvent.layout;
		size.current = { width: Math.max(1, width), height: Math.max(1, height) };
	};
	return { gesture, onLayout, size };
}
