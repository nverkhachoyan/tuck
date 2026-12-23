// Plain TypeScript so the mode rules are tested directly. `Editor` holds the
// state for the screen.

import type { Shortcut } from "./shortcuts";
import { BUILT_IN_SPECS, type ToolId } from "./tools/toolSpecs";

// While set, the canvas's next tap picks a color from what it shows, for
// `apply` to give to whatever asked for it.
export type Eyedropper = { apply: (color: string) => void };

export type InitialTextEdit = {
	layerId: string;
	cursorIndex?: number;
};

export type ToolMode = {
	type: "tool";
	tool: ToolId;
	// Incremented each time a tool starts or reopens, keying the mounted session.
	sessionId: number;
	// The image it started on when the spec's target is "image", or null.
	layerId: string | null;
	// The layer whose actions opened it, or null when the toolbar did.
	openedFromLayerId: string | null;
	// Whether its tray is open, always false for a tool without one.
	optionsOpen: boolean;
	// Whether its undo session takes over the step before it (Cut -> Adjust on phone).
	absorbsLastStep: boolean;
	// Whether it's the editor's default tool, armed whenever nothing else is.
	// It keeps no undo session, so Undo reaches the steps before it.
	isDefaultTool: boolean;
	initialTextEdit?: InitialTextEdit;
};

export type EditorMode = { type: "idle" } | ToolMode;

type ToolStart = {
	tool: ToolId;
	layerId: string | null;
	openedFromLayerId?: string | null;
	absorbsLastStep?: boolean;
	initialTextEdit?: InitialTextEdit;
};

export type EditorModeState = {
	mode: EditorMode;
	nextSessionId: number;
	// Armed in place of idle when set; a wide window defaults to Select.
	defaultTool: ToolId | null;
	// Waits over any mode and can be open alongside a tool's tray.
	eyedropper: Eyedropper | null;
	// "tools" is the phone's All Tools sheet (used when > 4 tool sections exist).
	sheet: "layers" | "tools" | null;
	shortcutsOpen: boolean;
};

export const initialEditorMode: EditorModeState = {
	mode: { type: "idle" },
	nextSessionId: 1,
	defaultTool: null,
	eyedropper: null,
	sheet: null,
	shortcutsOpen: false,
};

export type ModeTargets = {
	// Whether an image can still be worked on: it's there, and shown.
	isAdjustable: (layerId: string) => boolean;
	// Whether an image can still be cropped: present, shown, and croppable.
	isCroppable?: (layerId: string) => boolean;
	hasPhoto: boolean;
};

export type EditorModeAction =
	| { type: "startTool"; start: ToolStart }
	| { type: "endTool" }
	| { type: "setDefaultTool"; tool: ToolId | null }
	| { type: "toggleToolOptions" }
	| { type: "closeToolOptions" }
	| { type: "startEyedropper"; eyedropper: Eyedropper }
	| { type: "stopEyedropper"; eyedropper?: Eyedropper }
	| { type: "toggleLayers" }
	| { type: "closeLayers" }
	| { type: "openTools" }
	| { type: "closeTools" }
	| { type: "openShortcuts" }
	| { type: "closeShortcuts" }
	| { type: "settle"; targets: ModeTargets };

const idle = { type: "idle" } as const;

// Starting or ending a tool stops the eyedropper because what it was picking
// for has moved on.
export function editorModeReducer(
	state: EditorModeState,
	action: EditorModeAction,
): EditorModeState {
	const { mode } = state;
	switch (action.type) {
		case "startTool": {
			// Remove BG is a one-shot action, never an open tool mode.
			if (action.start.tool === "removeBg") return state;
			return {
				...state,
				mode: toolMode(action.start, state.nextSessionId, state.defaultTool),
				nextSessionId: state.nextSessionId + 1,
				eyedropper: null,
				sheet: null,
			};
		}
		case "endTool": {
			if (mode.type !== "tool") {
				return state.eyedropper ? { ...state, eyedropper: null } : state;
			}
			const fallback = defaultMode(state.defaultTool, state.nextSessionId);
			return {
				...state,
				mode: fallback.mode,
				nextSessionId: fallback.nextSessionId,
				eyedropper: null,
			};
		}
		case "setDefaultTool":
			return setDefaultTool(state, action.tool);
		case "toggleToolOptions":
			return mode.type === "tool" && BUILT_IN_SPECS[mode.tool].tray
				? { ...state, mode: { ...mode, optionsOpen: !mode.optionsOpen } }
				: state;
		case "closeToolOptions":
			return mode.type === "tool" && mode.optionsOpen
				? { ...state, mode: { ...mode, optionsOpen: false } }
				: state;
		// The tray it came from closes meanwhile, so the canvas is in view.
		case "startEyedropper":
			return {
				...state,
				mode:
					mode.type === "tool" && mode.optionsOpen
						? { ...mode, optionsOpen: false }
						: mode,
				eyedropper: action.eyedropper,
			};
		// A pick that lands after another eyedropper started leaves that one
		// waiting.
		case "stopEyedropper":
			return state.eyedropper &&
				(!action.eyedropper || action.eyedropper === state.eyedropper)
				? { ...state, eyedropper: null }
				: state;
		case "toggleLayers": {
			if (takesKeys(mode)) return state;
			const opening = state.sheet !== "layers";
			return {
				...state,
				mode:
					opening && mode.type === "tool" && mode.optionsOpen
						? { ...mode, optionsOpen: false }
						: mode,
				sheet: opening ? "layers" : null,
			};
		}
		case "closeLayers":
			return state.sheet === "layers" ? { ...state, sheet: null } : state;
		case "openTools":
			return { ...state, sheet: "tools" };
		case "closeTools":
			return state.sheet === "tools" ? { ...state, sheet: null } : state;
		case "openShortcuts":
			return { ...state, shortcutsOpen: true };
		case "closeShortcuts":
			return state.shortcutsOpen ? { ...state, shortcutsOpen: false } : state;
		case "settle":
			return settle(state, action.targets);
	}
}

// Puts away a tool whose image is gone or hidden, or that needs a photo when
// none is left. It's the same `state` when nothing changes.
export function settle(
	state: EditorModeState,
	targets: ModeTargets,
): EditorModeState {
	const { mode } = state;
	if (mode.type !== "tool" || !targetGone(mode, targets)) return state;
	const fallback = defaultMode(state.defaultTool, state.nextSessionId);
	return {
		...state,
		mode: fallback.mode,
		nextSessionId: fallback.nextSessionId,
	};
}

// Arms `tool` when nothing else is open, and puts the old default tool down
// when it was armed. A tool already open as `tool` becomes the default one. The
// window widened when there's a `tool` to arm, so a phone-only tool gives way.
function setDefaultTool(
	state: EditorModeState,
	tool: ToolId | null,
): EditorModeState {
	if (state.defaultTool === tool) return state;
	const { mode } = state;
	const next = { ...state, defaultTool: tool };
	if (
		mode.type === "tool" &&
		tool !== null &&
		BUILT_IN_SPECS[mode.tool].phoneOnly
	) {
		const fallback = defaultMode(tool, state.nextSessionId);
		return {
			...next,
			mode: fallback.mode,
			nextSessionId: fallback.nextSessionId,
			eyedropper: null,
		};
	}
	if (mode.type === "idle" || mode.isDefaultTool) {
		const fallback = defaultMode(tool, state.nextSessionId);
		return {
			...next,
			mode: fallback.mode,
			nextSessionId: fallback.nextSessionId,
		};
	}
	return mode.tool === tool
		? { ...next, mode: { ...mode, isDefaultTool: true } }
		: next;
}

function defaultMode(
	defaultTool: ToolId | null,
	nextSessionId: number,
): { mode: EditorMode; nextSessionId: number } {
	return defaultTool === null
		? { mode: idle, nextSessionId }
		: {
				mode: toolMode(
					{ tool: defaultTool, layerId: null },
					nextSessionId,
					defaultTool,
				),
				nextSessionId: nextSessionId + 1,
			};
}

// Crop and Text hold an uncommitted draft and take keyboard input / dropped photos.
export function takesKeys(mode: EditorMode): boolean {
	return mode.type === "tool" && (mode.tool === "crop" || mode.tool === "text");
}

export type ShortcutCommand =
	| Exclude<Shortcut, { type: "help" }>
	| { type: "openShortcuts" }
	| { type: "closeShortcuts" }
	| { type: "stopEyedropper" }
	| { type: "closeTools" }
	| { type: "closeLayers" }
	| { type: "closeInspector" }
	| { type: "putDownTool" }
	| { type: "putDownAndSelectAll" }
	| { type: "doneWithTool" }
	| { type: "nextVariant" };

// "editable" is a layer a tool edits in place, "drawn" one the open tool draws (a
// shape in Shape, a mark in Pen), "layer" any other one, and "many" several.
export type ShortcutSelection = "editable" | "drawn" | "layer" | "many" | null;

export type ShortcutLayout = {
	// Whether the layers sheet can be toggled with L (phone layout).
	layersToggle?: boolean;
	// Whether wide view shortcuts (Zen mode, Inspector) are available.
	wide?: boolean;
	// Whether the 744–1023 pt floating inspector is open and closes on Escape.
	floatingInspectorOpen?: boolean;
	// Whether a dialog is up over the editor. It closes itself on Escape's
	// keyup, so the keydown mustn't close what it sits on.
	dialogOpen?: boolean;
};

// "held" is a key used up doing nothing, and null is one left to the browser.
// The screen doesn't ask while Crop or Text is open (`takesKeys`).
export function shortcutCommand(
	state: EditorModeState,
	selection: ShortcutSelection,
	shortcut: Shortcut,
	layout: ShortcutLayout = {},
): ShortcutCommand | "held" | null {
	const {
		layersToggle = true,
		wide = false,
		floatingInspectorOpen = false,
		dialogOpen = false,
	} = layout;
	if (state.shortcutsOpen) {
		return shortcut.type === "help" || shortcut.type === "deselect"
			? { type: "closeShortcuts" }
			: "held";
	}
	if (shortcut.type === "help") return { type: "openShortcuts" };
	if (shortcut.type === "undo" || shortcut.type === "redo") return shortcut;
	if (
		shortcut.type === "zoom" ||
		shortcut.type === "rulers" ||
		shortcut.type === "export" ||
		shortcut.type === "copyPng"
	) {
		return shortcut;
	}
	if (
		shortcut.type === "zen" ||
		shortcut.type === "inspector" ||
		(wide && shortcut.type === "layers")
	) {
		return wide ? shortcut : null;
	}
	if (state.sheet === "tools" && shortcut.type === "deselect") {
		return { type: "closeTools" };
	}
	// A window widened with the sheet open keeps `sheet`, but shows the panel.
	if (state.sheet === "layers" && !wide && shortcut.type === "deselect") {
		return dialogOpen ? null : { type: "closeLayers" };
	}
	// Escape stops picking, or puts the tool down, keeping its work as Back does.
	// The selection holds still while a tool is in use, but for what it draws.
	if (state.eyedropper) {
		return shortcut.type === "deselect" ? { type: "stopEyedropper" } : null;
	}
	// The default tool answers as idle does, but its own key and an Escape with
	// nothing to let go of are used up rather than putting it down.
	if (state.mode.type === "tool" && state.mode.isDefaultTool) {
		if (shortcut.type === "deselect" && selection === null) {
			return floatingInspectorOpen ? { type: "closeInspector" } : "held";
		}
		if (shortcut.type === "tool" && shortcut.tool === state.mode.tool) {
			return "held";
		}
	}
	if (state.mode.type === "tool" && !state.mode.isDefaultTool) {
		const spec = BUILT_IN_SPECS[state.mode.tool];
		const keepsSelectionKeys = state.mode.tool === "select";
		if (shortcut.type === "deselect") {
			return keepsSelectionKeys && selection !== null
				? shortcut
				: { type: "putDownTool" };
		}
		if (shortcut.type === "edit") return { type: "doneWithTool" };
		// Sub-tools without a size (e.g. box) ignore brush-size steps.
		if (shortcut.type === "brushSize" && spec.sized) {
			return shortcut;
		}
		if (shortcut.type === "selectAll") {
			if (keepsSelectionKeys) return shortcut;
			return spec.cancels ? null : { type: "putDownAndSelectAll" };
		}
		if (
			keepsSelectionKeys &&
			selection !== null &&
			(shortcut.type === "delete" ||
				shortcut.type === "duplicate" ||
				shortcut.type === "copy" ||
				shortcut.type === "cut" ||
				(shortcut.type === "copyStyle" && selection !== "many") ||
				shortcut.type === "pasteStyle" ||
				shortcut.type === "group" ||
				shortcut.type === "ungroup" ||
				shortcut.type === "flip" ||
				shortcut.type === "reorder" ||
				shortcut.type === "nudge")
		) {
			return shortcut;
		}
		if (shortcut.type === "paste" && keepsSelectionKeys) return shortcut;
		if (shortcut.type === "delete" && selection === "drawn") return shortcut;
		// A tool holding a draft or picks (see `cancels`) keeps the keys. Any other
		// gives way to another tool's key, and its own steps to its next kind.
		if (shortcut.type === "tool" && !spec.cancels) {
			return shortcut.tool === state.mode.tool
				? { type: "nextVariant" }
				: shortcut;
		}
		return null;
	}
	if (shortcut.type === "brushSize") return null;
	if (shortcut.type === "layers" && !layersToggle) return null;
	if (
		shortcut.type === "tool" ||
		shortcut.type === "layers" ||
		shortcut.type === "selectAll" ||
		shortcut.type === "paste"
	) {
		return shortcut;
	}
	if (selection === null) return null;
	if (shortcut.type === "copyStyle" && selection === "many") return null;
	if (shortcut.type === "edit" && selection !== "editable") return null;
	return shortcut;
}

function toolMode(
	start: ToolStart,
	sessionId: number,
	defaultTool: ToolId | null,
): ToolMode {
	const isImageTool = BUILT_IN_SPECS[start.tool].target === "image";
	return {
		type: "tool",
		tool: start.tool,
		sessionId,
		layerId: isImageTool ? start.layerId : null,
		openedFromLayerId: start.openedFromLayerId ?? null,
		optionsOpen: false,
		absorbsLastStep: start.absorbsLastStep ?? false,
		isDefaultTool: start.tool === defaultTool,
		...(start.initialTextEdit
			? { initialTextEdit: start.initialTextEdit }
			: {}),
	};
}

function targetGone(mode: ToolMode, targets: ModeTargets): boolean {
	if (mode.tool === "crop" && mode.openedFromLayerId !== null) {
		const check = targets.isCroppable ?? targets.isAdjustable;
		return !check(mode.openedFromLayerId);
	}
	switch (BUILT_IN_SPECS[mode.tool].target) {
		case "image":
			return mode.layerId !== null && !targets.isAdjustable(mode.layerId);
		case "photo":
			return !targets.hasPhoto;
		default:
			return false;
	}
}

export function toolIn(mode: EditorMode): ToolId | null {
	return mode.type === "tool" ? mode.tool : null;
}

export function openTray(mode: EditorMode): ToolId | null {
	return mode.type === "tool" && mode.optionsOpen ? mode.tool : null;
}
