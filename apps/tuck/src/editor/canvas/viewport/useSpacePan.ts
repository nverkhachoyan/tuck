import { useEffect, useState } from "react";
import { Platform } from "react-native";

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
		if (Platform.OS !== "web" || !enabled) return;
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
