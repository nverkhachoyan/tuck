import { useEffect, useEffectEvent } from "react";
import { Platform } from "react-native";
import type { ZoomTarget } from "./canvas/viewport/viewport";
import { assertNever } from "./document/assertNever";
import {
	type EditorModeAction,
	type EditorModeState,
	type ShortcutCommand,
	type ShortcutSelection,
	shortcutCommand,
} from "./editorMode";
import type { ArrangeMove } from "./layers/layerEdits";
import type { ToolStarters } from "./shell/toolList";
import { type Shortcut, shortcutFor } from "./shortcuts";
import type { ToolSpecs } from "./tools/toolSpec";

// A mouse or trackpad suggests a keyboard. Native apps don't listen for keys,
// and ? opens the help on web either way.
export const offersShortcutsHelp =
	Platform.OS === "web" &&
	typeof matchMedia === "function" &&
	matchMedia("(any-pointer: fine)").matches;

// A key the editor doesn't use keeps its browser default, except with ⌘/Ctrl
// held, which would bookmark the page or go back in history.
export function useEditorShortcuts({
	specs,
	toolsByKey,
	enabled,
	modeState,
	layersToggle,
	selection,
	dispatchMode,
	undo,
	redo,
	openExport,
	zoom,
	toggleRulers,
	done,
	putDown,
	startTool,
	selectAll,
	editSelected,
	deleteSelected,
	deselect,
	duplicate,
	copy,
	cut,
	paste,
	group,
	ungroup,
	arrange,
	nudge,
	stepBrush,
	nextVariant,
}: {
	specs: ToolSpecs;
	toolsByKey: ReadonlyMap<string, string>;
	enabled: boolean;
	modeState: EditorModeState;
	layersToggle: boolean;
	selection: ShortcutSelection;
	dispatchMode: (action: EditorModeAction) => void;
	undo: () => void;
	redo: () => void;
	openExport: () => void;
	zoom: (to: ZoomTarget) => void;
	toggleRulers: () => void;
	done: () => void;
	putDown: () => void;
	startTool: ToolStarters;
	selectAll: () => void;
	editSelected: () => void;
	deleteSelected: () => void;
	deselect: () => void;
	duplicate: () => void;
	copy: () => void;
	cut: () => void;
	paste: () => void;
	group: () => void;
	ungroup: () => void;
	arrange: (move: ArrangeMove) => void;
	nudge: (dx: number, dy: number) => void;
	stepBrush: (step: 1 | -1) => void;
	nextVariant: () => void;
}) {
	const handleShortcut = (shortcut: Shortcut): boolean => {
		const command = shortcutCommand(
			modeState,
			selection,
			shortcut,
			specs,
			layersToggle,
		);
		if (command === null) return false;
		if (command !== "held") runShortcut(command);
		return true;
	};
	const runShortcut = (command: ShortcutCommand) => {
		switch (command.type) {
			case "openShortcuts":
			case "closeShortcuts":
			case "stopEyedropper":
			case "closeTools":
				dispatchMode({ type: command.type });
				break;
			case "undo":
				undo();
				break;
			case "redo":
				redo();
				break;
			case "export":
				openExport();
				break;
			case "zoom":
				zoom(command.to);
				break;
			case "rulers":
				toggleRulers();
				break;
			case "putDownTool":
				putDown();
				break;
			case "putDownAndSelectAll":
				putDown();
				selectAll();
				break;
			case "doneWithTool":
				done();
				break;
			case "selectAll":
				selectAll();
				break;
			case "tool":
				startTool[command.tool]();
				break;
			case "layers":
				dispatchMode({ type: "toggleLayers" });
				break;
			case "edit":
				editSelected();
				break;
			case "delete":
				deleteSelected();
				break;
			case "deselect":
				deselect();
				break;
			case "duplicate":
				duplicate();
				break;
			case "copy":
				copy();
				break;
			case "cut":
				cut();
				break;
			case "paste":
				paste();
				break;
			case "group":
				group();
				break;
			case "ungroup":
				ungroup();
				break;
			case "reorder":
				arrange(command.step === 1 ? "forward" : "backward");
				break;
			case "nudge":
				nudge(command.dx, command.dy);
				break;
			case "brushSize":
				stepBrush(command.step);
				break;
			case "nextVariant":
				nextVariant();
				break;
			default:
				assertNever(command);
		}
	};
	const onShortcut = useEffectEvent(handleShortcut);
	useEffect(() => {
		if (Platform.OS !== "web" || !enabled) return;
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.isComposing || isEditable(event.target)) return;
			const shortcut = shortcutFor(event, toolsByKey);
			// Pasted from the paste event, which an image on the system
			// clipboard takes instead (`useAddImage`).
			if (!shortcut || shortcut.type === "paste") return;
			// Enter on a focused button presses it.
			if (shortcut.type === "edit" && event.target !== window.document.body) {
				return;
			}
			if (onShortcut(shortcut) || event.metaKey || event.ctrlKey) {
				event.preventDefault();
			}
		};
		const handlePaste = (event: ClipboardEvent) => {
			if (isEditable(event.target) || carriesImage(event.clipboardData)) {
				return;
			}
			if (onShortcut({ type: "paste" })) event.preventDefault();
		};
		window.addEventListener("keydown", handleKeyDown);
		window.addEventListener("paste", handlePaste);
		return () => {
			window.removeEventListener("keydown", handleKeyDown);
			window.removeEventListener("paste", handlePaste);
		};
	}, [enabled, toolsByKey]);
}

function carriesImage(data: DataTransfer | null) {
	return Array.from(data?.files ?? []).some((file) =>
		file.type.startsWith("image/"),
	);
}

function isEditable(target: EventTarget | null) {
	return (
		target instanceof HTMLElement &&
		(target.isContentEditable ||
			target.tagName === "INPUT" ||
			target.tagName === "TEXTAREA" ||
			target.tagName === "SELECT")
	);
}

// Keys on web for an open tool that takes them (`takesKeys`). While `typing`,
// Enter needs ⌘/Ctrl, as it does in the input.
export function useToolKeys({
	enabled,
	typing,
	done,
	cancel,
}: {
	enabled: boolean;
	typing: boolean;
	done: () => void;
	cancel?: () => void;
}) {
	const onDone = useEffectEvent(done);
	const onCancel = useEffectEvent(cancel ?? done);
	useEffect(() => {
		if (Platform.OS !== "web" || !enabled) return;
		const handleKeyDown = (event: KeyboardEvent) => {
			// A popover takes Escape first, in the capture phase, and marks it
			// handled.
			if (event.defaultPrevented) return;
			const enter =
				event.key === "Enter" &&
				(!typing || event.metaKey || event.ctrlKey) &&
				!isInteractiveElement(event.target);
			if (enter) {
				onDone();
				event.preventDefault();
			} else if (event.key === "Escape") {
				onCancel();
				event.preventDefault();
			}
		};
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [enabled, typing]);
}

function isInteractiveElement(target: EventTarget | null): boolean {
	return (
		target instanceof Element &&
		target.closest(
			'button, a, input, select, textarea, [role="button"], [role="slider"], [role="switch"], [contenteditable="true"]',
		) !== null
	);
}
