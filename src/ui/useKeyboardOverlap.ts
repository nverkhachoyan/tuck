import { type RefObject, useEffect, useState } from "react";
import {
	Keyboard,
	type KeyboardMetrics,
	Platform,
	type ViewInstance,
} from "react-native";

// Pixels of `ref` covered by the software keyboard while `enabled`; returns 0 when the window already resized, on web, or with a hardware keyboard.
export function useKeyboardOverlap(
	ref: RefObject<ViewInstance | null>,
	enabled: boolean,
): number {
	const [overlap, setOverlap] = useState(0);
	useEffect(() => {
		if (!enabled || Platform.OS === "web") return;
		const measure = (keyboard: KeyboardMetrics | null | undefined) => {
			if (!keyboard) {
				setOverlap(0);
				return;
			}
			ref.current?.measureInWindow((_x, y, _width, height) => {
				setOverlap(Math.max(0, y + height - keyboard.screenY));
			});
		};
		// iOS fires before the animation; Android only fires once shown.
		const ios = Platform.OS === "ios";
		const shown = Keyboard.addListener(
			ios ? "keyboardWillShow" : "keyboardDidShow",
			(event) => measure(event.endCoordinates),
		);
		const hidden = Keyboard.addListener(
			ios ? "keyboardWillHide" : "keyboardDidHide",
			() => setOverlap(0),
		);
		measure(Keyboard.isVisible() ? Keyboard.metrics() : undefined);
		return () => {
			shown.remove();
			hidden.remove();
			setOverlap(0);
		};
	}, [ref, enabled]);
	return overlap;
}
