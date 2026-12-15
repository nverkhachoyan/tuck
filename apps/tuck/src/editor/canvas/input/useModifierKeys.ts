import { useEffect } from "react";
import { Platform } from "react-native";
import { PointerType } from "react-native-gesture-handler";
import { useSharedValue } from "react-native-reanimated";
import { isMac } from "@/ui/isMac";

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
	// ⌘ on a Mac, where Ctrl-click opens a menu, and Ctrl elsewhere.
	const mod = useSharedValue(false);
	useEffect(() => {
		// Native has a `window`, but no events on it.
		if (!onWeb) return;
		const setKeys = (event: KeyboardEvent | PointerEvent) => {
			shift.value = event.shiftKey;
			alt.value = event.altKey;
			mod.value = isMac ? event.metaKey : event.ctrlKey;
		};
		window.addEventListener("keydown", setKeys);
		window.addEventListener("keyup", setKeys);
		// A system shortcut can take the key's release.
		window.addEventListener("pointerdown", setKeys, true);
		const clearKeys = () => {
			shift.value = false;
			alt.value = false;
			mod.value = false;
		};
		window.addEventListener("blur", clearKeys);
		return () => {
			window.removeEventListener("keydown", setKeys);
			window.removeEventListener("keyup", setKeys);
			window.removeEventListener("pointerdown", setKeys, true);
			window.removeEventListener("blur", clearKeys);
		};
	}, [shift, alt, mod]);
	return { shift, alt, mod };
}
