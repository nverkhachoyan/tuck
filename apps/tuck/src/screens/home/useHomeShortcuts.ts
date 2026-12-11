import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import { isMac } from "@/ui/isMac";

/**
 * Home's keys on the web. Browsers hand ⌘O to the page, and the keypress
 * counts as the user action the file picker needs.
 */
export function useHomeShortcuts({
	enabled,
	onChoosePhoto,
}: {
	enabled: boolean;
	onChoosePhoto: () => void;
}) {
	const latest = useRef({ onChoosePhoto });
	latest.current = { onChoosePhoto };
	useEffect(() => {
		if (Platform.OS !== "web" || !enabled) return;
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.defaultPrevented || typingIn(event.target)) return;
			const mod = isMac ? event.metaKey : event.ctrlKey;
			if (mod && !event.shiftKey && !event.altKey && keyIs(event, "o")) {
				event.preventDefault();
				latest.current.onChoosePhoto();
			}
		};
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [enabled]);
}

// `code`, so a non-Latin layout's O key still counts.
function keyIs(event: KeyboardEvent, letter: string) {
	return (
		event.key.toLowerCase() === letter ||
		event.code === `Key${letter.toUpperCase()}`
	);
}

function typingIn(target: EventTarget | null) {
	return (
		target instanceof HTMLElement &&
		(target.isContentEditable ||
			target.tagName === "INPUT" ||
			target.tagName === "TEXTAREA")
	);
}
