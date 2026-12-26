import { useRef } from "react";
import type { LayoutChangeEvent } from "react-native";
import { usePanGesture } from "react-native-gesture-handler";
import {
	isUnseenDrag,
	type Press,
	pressAfterUpdate,
	pressAt,
} from "./lateDrag";

// Reports where the finger is across the view, from 0 to 1, then the same
// unclamped for a drag measured from where it began.
export function useNormalizedDrag(
	onMove: (x: number, y: number, rawX: number, rawY: number) => void,
	onEnd?: () => void,
) {
	const size = useRef({ width: 1, height: 1 });
	const handlers = useRef({ onMove, onEnd });
	handlers.current = { onMove, onEnd };
	const press = useRef<Press | null>(null);
	const move = (x: number, y: number) => {
		const { width, height } = size.current;
		handlers.current.onMove(
			Math.min(1, Math.max(0, x / width)),
			Math.min(1, Math.max(0, y / height)),
			x / width,
			y / height,
		);
	};
	// On iOS a pan activates only once the finger moves, so a tap ends in `onFinalize`.
	const gesture = usePanGesture({
		runOnJS: true,
		minDistance: 0,
		onTouchesDown: (event) => {
			if (event.numberOfTouches > 1) press.current = null;
		},
		onBegin: (event) => {
			press.current = pressAt(event);
			move(event.x, event.y);
		},
		onUpdate: (event) => {
			press.current = pressAfterUpdate(press.current);
			move(event.x, event.y);
		},
		onDeactivate: (event) => {
			if (isUnseenDrag(press.current, event)) move(event.x, event.y);
		},
		onFinalize: () => handlers.current.onEnd?.(),
	});
	const onLayout = (event: LayoutChangeEvent) => {
		const { width, height } = event.nativeEvent.layout;
		size.current = { width: Math.max(1, width), height: Math.max(1, height) };
	};
	return { gesture, onLayout, size };
}
