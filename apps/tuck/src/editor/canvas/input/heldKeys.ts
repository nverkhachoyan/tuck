import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { PointerType } from "react-native-gesture-handler";
import { useSharedValue } from "react-native-reanimated";
import { isMac } from "@/ui/interaction";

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

function typingInto(target: EventTarget | null): boolean {
	if (!(target instanceof HTMLElement)) return false;
	const tag = target.tagName;
	return tag === "INPUT" || tag === "TEXTAREA" || target.isContentEditable;
}

/**
 * Whether Space is held on web, for a drag to pan the view. Space typed into a
 * field is left alone; anywhere else it's kept from pressing a focused button
 * or scrolling the page.
 */
export function useSpacePan(enabled: boolean): boolean {
	const [held, setHeld] = useState(false);
	useEffect(() => {
		if (!onWeb || !enabled) return;
		const down = (event: KeyboardEvent) => {
			if (event.code !== "Space" || typingInto(event.target)) return;
			if (event.metaKey || event.ctrlKey || event.altKey) return;
			event.preventDefault();
			if (!event.repeat) setHeld(true);
		};
		const up = (event: KeyboardEvent) => {
			if (event.code !== "Space") return;
			if (!typingInto(event.target)) event.preventDefault();
			setHeld(false);
		};
		const release = () => setHeld(false);
		window.addEventListener("keydown", down);
		window.addEventListener("keyup", up);
		window.addEventListener("blur", release);
		return () => {
			window.removeEventListener("keydown", down);
			window.removeEventListener("keyup", up);
			window.removeEventListener("blur", release);
			setHeld(false);
		};
	}, [enabled]);
	return held;
}
