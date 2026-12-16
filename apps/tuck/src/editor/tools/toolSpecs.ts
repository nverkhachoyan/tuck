// Plain TypeScript, so Node tests read the same table the editor does.

import type { Layer } from "../layers/layer.ts";
import type { OwnTool, ToolIcon } from "../shell/toolList.ts";

export type ToolId =
	| "select"
	| "text"
	| "pen"
	| "shape"
	| "eraser"
	| "redact"
	| "find"
	| "sticker"
	| "fill"
	| "cut"
	| "removeBg"
	| "crop"
	| "adjust";

export type ToolSpec = {
	label: string;
	icon: ToolIcon;
	// The letter that picks it up; `shortcut` is its line in the shortcuts list.
	key: string;
	shortcut: string;
	// "photo" requires any photo; "image" binds to the started image and closes if hidden/removed.
	target: "none" | "photo" | "image";
	// Whether a selected layer's actions offer it.
	actsOn: (layer: Layer) => boolean;
	// The on-device model it can't work without (`isToolAvailable`).
	model?: "cutOut" | "fill";

	// Has a tray of options over the phone's dock.
	tray: boolean;
	// Steps brush size with [ and ].
	sized: boolean;
	// Takes the top of the wide inspector, in place of Properties.
	rightPanel?: true;

	// Overrides single-step commit: "each" keeps every edit, "marks" groups consecutive edits per layer.
	undoSteps?: "each" | "marks";
	// Opened from the toolbar, it lets go of the selection.
	startsUnselected?: true;
	// Done lets go of the selection, unless a layer's actions opened the tool.
	deselectsOnDone?: true;

	// Shows Cancel in the panel (for drafts, previews, or tentative settings).
	cancels?: true;
	// Escape cancels it. Any other tool keeps its work on Escape.
	escapeCancels?: true;
	// Its work isn't an edit until Done, so any other close drops it.
	dropsWork?: true;
};

const never = () => false;

// A hidden photo can't be worked on, and a sticker is already cut out.
const isShownPhoto = (layer: Layer) =>
	layer.type === "image" && !layer.hidden && !layer.sticker;

/** Every tool's fixed behavior, in one table. */
export const BUILT_IN_SPECS: Readonly<Record<ToolId, ToolSpec>> = {
	select: {
		label: "Select",
		icon: "entypo:mouse-pointer",
		key: "V",
		shortcut: "Select layers",
		target: "none",
		actsOn: never,
		tray: false,
		sized: false,
		undoSteps: "each",
	},
	text: {
		label: "Text",
		icon: "format-text",
		key: "T",
		shortcut: "Add text",
		target: "none",
		actsOn: never,
		tray: false,
		sized: false,
	},
	pen: {
		label: "Pen",
		icon: "draw",
		key: "D",
		shortcut: "Pen",
		target: "none",
		actsOn: (layer) => layer.type === "drawing" && !layer.locked,
		tray: true,
		sized: true,
		undoSteps: "marks",
		startsUnselected: true,
		deselectsOnDone: true,
	},
	shape: {
		label: "Shape",
		icon: "shape-outline",
		key: "S",
		shortcut: "Shape",
		target: "none",
		actsOn: never,
		tray: true,
		sized: true,
		undoSteps: "marks",
		deselectsOnDone: true,
	},
	eraser: {
		label: "Eraser",
		icon: "eraser",
		key: "X",
		shortcut: "Eraser",
		target: "none",
		// From a drawing's actions it erases that drawing alone; from the
		// toolbar, every drawing it reaches.
		actsOn: (layer) => layer.type === "drawing" && !layer.locked,
		tray: true,
		sized: true,
		undoSteps: "each",
		startsUnselected: true,
		deselectsOnDone: true,
	},
	redact: {
		label: "Redact",
		icon: "blur",
		key: "R",
		shortcut: "Redact",
		target: "none",
		actsOn: isShownPhoto,
		tray: true,
		sized: true,
		undoSteps: "marks",
		deselectsOnDone: true,
	},
	find: {
		label: "Find",
		icon: "image-search-outline",
		key: "F",
		shortcut: "Find faces or text to redact",
		target: "photo",
		actsOn: isShownPhoto,
		tray: true,
		sized: false,
		rightPanel: true,
		deselectsOnDone: true,
		cancels: true,
		escapeCancels: true,
		// The picks stay in the tool.
		dropsWork: true,
	},
	sticker: {
		label: "Sticker",
		icon: "sticker-emoji",
		key: "A",
		shortcut: "Add a sticker",
		target: "none",
		actsOn: never,
		tray: false,
		sized: false,
	},
	fill: {
		label: "Fill",
		icon: "bandage",
		key: "J",
		shortcut: "Brush something away",
		target: "image",
		// What's behind a transparent image is the canvas, so it has nothing to fill.
		actsOn: (layer) =>
			layer.type === "image" && layer.opaque && isShownPhoto(layer),
		model: "fill",
		tray: false,
		sized: true,
		undoSteps: "each",
	},
	cut: {
		label: "Cut",
		icon: "scissors-cutting",
		key: "B",
		shortcut: "Cut",
		target: "image",
		actsOn: isShownPhoto,
		tray: true,
		sized: true,
		rightPanel: true,
		cancels: true,
		escapeCancels: true,
		// The mask in the document is only a preview.
		dropsWork: true,
	},
	// Done in one step, opening nothing.
	removeBg: {
		label: "Remove BG",
		icon: "auto-fix",
		key: "G",
		shortcut: "Remove the background",
		target: "image",
		actsOn: isShownPhoto,
		model: "cutOut",
		tray: false,
		sized: false,
	},
	// Works on the canvas whether or not it has a photo.
	crop: {
		label: "Crop",
		icon: "crop-rotate",
		key: "C",
		shortcut: "Crop",
		target: "none",
		actsOn: never,
		tray: false,
		sized: false,
		rightPanel: true,
		cancels: true,
		escapeCancels: true,
	},
	adjust: {
		label: "Adjust",
		icon: "tune-variant",
		// A is the stickers'.
		key: "E",
		shortcut: "Adjust",
		target: "image",
		actsOn: (layer) => layer.type === "image",
		tray: false,
		sized: false,
		rightPanel: true,
		cancels: true,
	},
};

export type BuiltInToolbarItem = ToolId | OwnTool;

export function isToolId(id: string): id is ToolId {
	return id in BUILT_IN_SPECS;
}

/**
 * The order the dock and the rail show their buttons in, the built-in tools
 * among the editor's own entries. A selected layer's actions, and the list
 * of shortcuts, follow it too.
 */
export const BUILT_IN_TOOLBAR: readonly BuiltInToolbarItem[] = [
	"select",
	"crop",
	"pen",
	"shape",
	"text",
	"eraser",
	"redact",
	"find",
	"fill",
	"cut",
	"adjust",
	"sticker",
	"photo",
];

/** The first tool of each of the rail's groups, which a hairline sets apart. */
export const BUILT_IN_TOOL_GROUPS: readonly BuiltInToolbarItem[] = [
	"select",
	"pen",
	"redact",
	"fill",
	"sticker",
];

/**
 * Every tool by what it's for, in the phone's pulled-up dock and the rail's All
 * tools card. It has the toolbar's tools and those with no button there.
 */
export const BUILT_IN_TOOL_SECTIONS: readonly {
	title: string;
	tools: readonly BuiltInToolbarItem[];
}[] = [
	{ title: "Mark up", tools: ["pen", "shape", "text", "eraser", "sticker"] },
	{ title: "Remove and cut out", tools: ["fill", "removeBg", "cut"] },
	{ title: "Hide", tools: ["redact", "find"] },
	{ title: "Photo and layers", tools: ["select", "crop", "adjust", "photo"] },
];

// On a phone, selecting one of these layer types with no tool open shows its
// styling dock in place.
export function stylingToolFor(
	layer: Layer | undefined,
): "shape" | "redact" | "text" | null {
	if (!layer) return null;
	switch (layer.type) {
		case "shape":
			return "shape";
		case "redaction":
			return "redact";
		case "text":
			return "text";
		default:
			return null;
	}
}
