import { useRef } from "react";
import type { LayoutChangeEvent } from "react-native";
import { usePanGesture } from "react-native-gesture-handler";

/**
 * Reports finger location across a view from (0, 0) to (1, 1), then the
 * same unclamped, for a drag measured from where it began.
 * Runs on the JS thread and commits on pan finalize.
 */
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
	// On iOS a pan only activates once the finger moves, but a tap still
	// begins and finalizes it.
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
