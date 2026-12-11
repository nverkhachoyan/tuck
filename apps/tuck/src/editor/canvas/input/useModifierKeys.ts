import { useEffect } from "react";
import { Platform } from "react-native";
import { PointerType } from "react-native-gesture-handler";
import { useSharedValue } from "react-native-reanimated";

const onWeb = Platform.OS === "web";

// Web only: with no Shift key tracked on native, a mouse there couldn't add to
// the selection.
export function isMouseWithKeys(pointerType: PointerType): boolean {
	"worklet";
	return onWeb && pointerType === PointerType.MOUSE;
}

// RNGH pan events do not expose keyboard modifiers, so gestures read these on
// the UI thread.
export function useModifierKeys() {
	const shift = useSharedValue(false);
	const alt = useSharedValue(false);
	useEffect(() => {
		// Native has a `window`, but no events on it.
		if (!onWeb) return;
		const setKeys = (event: KeyboardEvent) => {
			shift.value = event.shiftKey;
			alt.value = event.altKey;
		};
		window.addEventListener("keydown", setKeys);
		window.addEventListener("keyup", setKeys);
		const clearKeys = () => {
			shift.value = false;
			alt.value = false;
		};
		window.addEventListener("blur", clearKeys);
		return () => {
			window.removeEventListener("keydown", setKeys);
			window.removeEventListener("keyup", setKeys);
			window.removeEventListener("blur", clearKeys);
		};
	}, [shift, alt]);
	return { shift, alt };
}
