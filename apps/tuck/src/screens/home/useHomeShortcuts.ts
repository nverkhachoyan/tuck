import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import { isMac } from "@/ui/interaction";

type HomeShortcut =
	| "openPhoto"
	| "focusSearch"
	| "selectAll"
	| "clearSelection"
	| "rename"
	| "duplicate"
	| "delete";

type KeyPress = Pick<
	KeyboardEvent,
	"key" | "code" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey"
>;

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

export function homeShortcut(
	event: KeyPress,
	mac: boolean,
): HomeShortcut | null {
	const mod = mac ? event.metaKey : event.ctrlKey;
	const other = mac ? event.ctrlKey : event.metaKey;
	if (event.shiftKey || event.altKey || other) return null;
	if (mod) {
		if (keyIs(event, "o")) return "openPhoto";
		if (keyIs(event, "k")) return "focusSearch";
		if (keyIs(event, "a")) return "selectAll";
		if (keyIs(event, "d")) return "duplicate";
		return null;
	}
	if (event.key === "/") return "focusSearch";
	if (event.key === "Escape") return "clearSelection";
	if (event.key === "F2") return "rename";
	if (event.key === "Backspace" || event.key === "Delete") return "delete";
	return null;
}

// `code`, so a non-Latin layout's letter keys still count.
function keyIs(event: KeyPress, letter: string) {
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
