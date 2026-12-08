import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import type { CutTapMode } from "./cutSettings";

// Web-only modifier state: Shift adds, Alt subtracts, null otherwise or on blur.
export function useHeldTapMode() {
	const held = useRef<CutTapMode | null>(null);
	useEffect(() => {
		// Native has a `window`, but no events on it.
		if (Platform.OS !== "web") return;
		const read = (event: KeyboardEvent) => {
			held.current = event.altKey ? "subtract" : event.shiftKey ? "add" : null;
		};
		const forget = () => {
			held.current = null;
		};
		window.addEventListener("keydown", read);
		window.addEventListener("keyup", read);
		window.addEventListener("blur", forget);
		return () => {
			window.removeEventListener("keydown", read);
			window.removeEventListener("keyup", read);
			window.removeEventListener("blur", forget);
		};
	}, []);
	return held;
}
