import { type RefObject, useEffect, useEffectEvent, useRef } from "react";
import { Platform } from "react-native";
import { isComposingKey } from "@/ui/interaction";
import type { EditorCanvasHandle } from "./canvas/EditorCanvas";
import { assertNever } from "./document/values";
import {
	type EditorModeAction,
	type EditorModeState,
	type ShortcutCommand,
	type ShortcutSelection,
	shortcutCommand,
} from "./editorMode";
import type { useLayerClipboard } from "./layerClipboard";
import type { FlipAxis } from "./layers/strokes";
import { isCompareKeyPress, type Shortcut, shortcutFor } from "./shortcuts";
import { useStore } from "./store";
import type { StyleClipboard } from "./styleClipboard";
import type { EditorTools } from "./tools/useEditorTools";

// A mouse or trackpad suggests a keyboard. Native apps don't listen for keys,
// and ? opens the help on web either way.
export const offersShortcutsHelp =
	Platform.OS === "web" &&
	typeof matchMedia === "function" &&
	matchMedia("(any-pointer: fine)").matches;

// A key the editor doesn't use keeps its browser default, except with ⌘/Ctrl
// held, which would bookmark the page or go back in history.
export function useEditorShortcuts({
	toolsByKey,
	enabled,
	modeState,
	wide,
	floatingInspectorOpen,
	selection,
	dispatchMode,
	tools,
	canvasRef,
	clipboard,
	styleClipboard,
	openExport,
	copyPng,
	toggleRulers,
	toggleInspector,
	toggleWideLayers,
	closeInspector,
	toggleZen,
	editSelected,
	deleteSelected,
	duplicateSelected,
	flipSelected,
}: {
	toolsByKey: ReadonlyMap<string, string>;
	enabled: boolean;
	modeState: EditorModeState;
	wide: boolean;
	floatingInspectorOpen: boolean;
	selection: ShortcutSelection;
	dispatchMode: (action: EditorModeAction) => void;
	tools: EditorTools;
	canvasRef: RefObject<EditorCanvasHandle | null>;
	clipboard: ReturnType<typeof useLayerClipboard>;
	styleClipboard: StyleClipboard;
	openExport: () => void;
	copyPng: () => void;
	toggleRulers: () => void;
	toggleInspector: () => void;
	toggleWideLayers: () => void;
	closeInspector: () => void;
	toggleZen: () => void;
	editSelected: () => void;
	deleteSelected: () => void;
	duplicateSelected?: () => void;
	flipSelected: (axis: FlipAxis) => void;
}) {
	const {
		undo,
		redo,
		selectAll,
		selectLayer,
		duplicateSelectedLayers,
		groupSelectedLayers,
		ungroupSelection,
		arrangeSelectedLayers,
	} = useStore((state) => state.actions);
	const handleShortcut = (shortcut: Shortcut): boolean => {
		const command = shortcutCommand(modeState, selection, shortcut, {
			layersToggle: !wide,
			wide,
			floatingInspectorOpen,
			dialogOpen: window.document.querySelector('[aria-modal="true"]') !== null,
		});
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
			case "closeLayers":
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
			case "copyPng":
				copyPng();
				break;
			case "zoom":
				canvasRef.current?.zoom(command.to);
				break;
			case "rulers":
				toggleRulers();
				break;
			case "inspector":
				toggleInspector();
				break;
			case "closeInspector":
				closeInspector();
				break;
			case "zen":
				toggleZen();
				break;
			case "putDownTool":
				tools.putDownTool();
				break;
			case "putDownAndSelectAll":
				tools.putDownTool();
				selectAll();
				break;
			case "doneWithTool":
				tools.done();
				break;
			case "selectAll":
				selectAll();
				break;
			case "tool":
				tools.startTool[command.tool]();
				break;
			case "layers":
				if (wide) toggleWideLayers();
				else dispatchMode({ type: "toggleLayers" });
				break;
			case "edit":
				editSelected();
				break;
			case "delete":
				deleteSelected();
				break;
			case "deselect":
				selectLayer(null);
				break;
			case "duplicate":
				(duplicateSelected ?? duplicateSelectedLayers)();
				break;
			case "copy":
				clipboard.copy();
				break;
			case "cut":
				clipboard.cut();
				break;
			case "paste":
				void clipboard.paste?.();
				break;
			case "copyStyle":
				styleClipboard.copyStyle();
				break;
			case "pasteStyle":
				styleClipboard.pasteStyle();
				break;
			case "group":
				groupSelectedLayers();
				break;
			case "ungroup":
				ungroupSelection();
				break;
			case "flip":
				flipSelected(command.axis);
				break;
			case "reorder":
				arrangeSelectedLayers(command.step === 1 ? "forward" : "backward");
				break;
			case "nudge":
				canvasRef.current?.nudgeSelection(command.dx, command.dy);
				break;
			case "brushSize":
				tools.stepToolSize(command.step);
				break;
			case "nextVariant":
				tools.stepToolVariant();
				break;
			default:
				assertNever(command);
		}
	};
	const onShortcut = useEffectEvent(handleShortcut);
	useEffect(() => {
		if (Platform.OS !== "web" || !enabled) return;
		const handleKeyDown = (event: KeyboardEvent) => {
			if (
				event.defaultPrevented ||
				isComposingKey(event) ||
				isEditable(event.target)
			) {
				return;
			}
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

/**
 * Holds bare `\` on web to compare with the original photo, releasing on keyup,
 * window blur, or when `enabled` turns false (entering a draft, opening
 * shortcuts, or losing focus).
 */
export function useOriginalCompareKey(
	enabled: boolean,
	onChange: (active: boolean) => void,
) {
	const setComparing = useEffectEvent(onChange);
	const held = useRef(false);
	useEffect(() => {
		if (Platform.OS !== "web" || !enabled) {
			if (held.current) {
				held.current = false;
				setComparing(false);
			}
			return;
		}
		const release = () => {
			if (!held.current) return;
			held.current = false;
			setComparing(false);
		};
		const handleKeyDown = (event: KeyboardEvent) => {
			if (
				event.defaultPrevented ||
				isComposingKey(event) ||
				isEditable(event.target)
			) {
				return;
			}
			if (!isCompareKeyPress(event)) return;
			event.preventDefault();
			if (!held.current) {
				held.current = true;
				setComparing(true);
			}
		};
		const handleKeyUp = (event: KeyboardEvent) => {
			if (event.key !== "\\" && event.code !== "Backslash") return;
			release();
		};
		window.addEventListener("keydown", handleKeyDown);
		window.addEventListener("keyup", handleKeyUp);
		window.addEventListener("blur", release);
		return () => {
			window.removeEventListener("keydown", handleKeyDown);
			window.removeEventListener("keyup", handleKeyUp);
			window.removeEventListener("blur", release);
			release();
		};
	}, [enabled]);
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
			// A popover stops Escape on `document` before it reaches `window`
			// and marks it handled.
			if (event.defaultPrevented || isComposingKey(event)) return;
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
