import { type RefObject, useEffect } from "react";
import { Platform, type ViewInstance } from "react-native";

type InputModality = "pointer" | "keyboard";

const MODIFIER_KEYS = new Set([
	"Shift",
	"Control",
	"Alt",
	"Meta",
	"CapsLock",
	"AltGraph",
]);

let subscribers = 0;
let modality: InputModality = "pointer";
let pointerTargetEditable = false;

/** Whether a DOM node is a text-entry or select control that owns its own focus. */
export function isEditableElement(target: EventTarget | null): boolean {
	if (!target || typeof target !== "object") return false;
	const el = target as {
		tagName?: string;
		isContentEditable?: boolean;
		closest?: (selector: string) => unknown;
	};
	if (el.isContentEditable) return true;
	const tag = el.tagName?.toUpperCase();
	if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
	return Boolean(
		el.closest?.('input, textarea, select, [contenteditable="true"]'),
	);
}

function handleKeyDown(event: KeyboardEvent) {
	if (MODIFIER_KEYS.has(event.key)) return;
	modality = "keyboard";
	pointerTargetEditable = false;
}

function handlePointerDown(event: Event) {
	modality = "pointer";
	pointerTargetEditable = isEditableElement(event.target);
}

/**
 * Tracks whether the latest web user input came from a pointer (mouse/touch) or
 * the keyboard so text-editing controls return focus to `HiddenTextInput` after
 * pointer interactions without stealing focus during keyboard operation.
 */
export function useTrackWebInputModality() {
	useEffect(() => {
		if (Platform.OS !== "web" || typeof window === "undefined") return;
		if (subscribers === 0) {
			modality = "pointer";
			pointerTargetEditable = false;
			window.addEventListener("keydown", handleKeyDown, true);
			window.addEventListener("pointerdown", handlePointerDown, true);
			window.addEventListener("mousedown", handlePointerDown, true);
			window.addEventListener("touchstart", handlePointerDown, true);
		}
		subscribers++;
		return () => {
			subscribers = Math.max(0, subscribers - 1);
			if (subscribers === 0) {
				window.removeEventListener("keydown", handleKeyDown, true);
				window.removeEventListener("pointerdown", handlePointerDown, true);
				window.removeEventListener("mousedown", handlePointerDown, true);
				window.removeEventListener("touchstart", handlePointerDown, true);
				modality = "pointer";
				pointerTargetEditable = false;
			}
		};
	}, []);
}

/** Whether the most recent web input was a non-modifier keyboard interaction. */
export function isKeyboardModality(): boolean {
	return Platform.OS === "web" && modality === "keyboard";
}

/**
 * Whether a text-editing style update on web should return focus to
 * `HiddenTextInput`. Only pointer interactions outside editable fields refocus;
 * keyboard operation and clicks into inputs (such as number/hex fields) keep
 * focus on the control.
 */
export function shouldRefocusTextInput(): boolean {
	return (
		Platform.OS === "web" && modality === "pointer" && !pointerTargetEditable
	);
}

/**
 * Prevents mouse presses inside `containerRef` from blurring `HiddenTextInput`
 * on web while editing text, while still letting editable fields inside the
 * container receive and release focus normally.
 */
export function useKeepTextFocus(
	containerRef: RefObject<ViewInstance | null>,
	keepFocus: boolean,
) {
	useEffect(() => {
		if (Platform.OS !== "web" || !keepFocus) return;
		const node = containerRef.current as unknown as HTMLElement | null;
		if (!node) return;
		const holdFocus = (event: MouseEvent) => {
			if (isEditableElement(event.target)) return;
			const active = document.activeElement;
			if (node.contains(active) && isEditableElement(active)) return;
			event.preventDefault();
		};
		node.addEventListener("mousedown", holdFocus, true);
		return () => node.removeEventListener("mousedown", holdFocus, true);
	}, [containerRef, keepFocus]);
}
