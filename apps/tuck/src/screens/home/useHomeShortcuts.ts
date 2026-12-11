import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import { isMac } from "@/ui/isMac";
import { type HomeShortcut, homeShortcut } from "./homeShortcut";

/**
 * Home's keys on the web. Browsers hand ⌘O to the page, and the keypress
 * counts as the user action the file picker needs.
 */
export function useHomeShortcuts(
	enabled: boolean,
	handlers: Partial<Record<HomeShortcut, () => void>>,
) {
	const latest = useRef(handlers);
	latest.current = handlers;
	useEffect(() => {
		if (Platform.OS !== "web" || !enabled) return;
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.defaultPrevented || typingIn(event.target)) return;
			const shortcut = homeShortcut(event, isMac);
			const handler = shortcut && latest.current[shortcut];
			if (!handler) return;
			event.preventDefault();
			handler();
		};
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [enabled]);
}

function typingIn(target: EventTarget | null) {
	return (
		target instanceof HTMLElement &&
		(target.isContentEditable ||
			target.tagName === "INPUT" ||
			target.tagName === "TEXTAREA")
	);
}
