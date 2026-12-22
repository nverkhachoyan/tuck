import type { OwnTool, ToolIcon } from "../controls/toolList";
import { canCropImage } from "../layers/image/image";
import { imageCrop } from "../layers/image/imageCrop";
import type { Layer } from "../layers/layer";

export type ToolId =
	| "select"
	| "text"
	| "pen"
	| "shape"
	| "focus"
	| "eraser"
	| "redact"
	| "find"
	| "sticker"
	| "fill"
	| "cut"
	| "removeBg"
	| "crop"
	| "canvas"
	| "adjust";

export type ToolSpec = {
	label: string;
	icon: ToolIcon;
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
} & (
	| {
			// The letter that picks it up; `shortcut` is its line in the shortcuts list.
			key: string;
			shortcut: string;
			phoneOnly?: undefined;
	  }
	// The wide editor offers the same thing elsewhere, so it has no key, and is
	// put down when the window widens.
	| { phoneOnly: true; key?: undefined; shortcut?: undefined }
);

const never = () => false;

// A hidden photo can't be worked on, and a sticker is already cut out.
const isShownPhoto = (layer: Layer) =>
	layer.type === "image" && !layer.hidden && !layer.sticker;

// A cutout ignores its crop, so cutting a cropped photo would jump its frame.
const isUncroppedShownPhoto = (layer: Layer) =>
	isShownPhoto(layer) && !(layer.type === "image" && imageCrop(layer) !== null);

/** Every tool's fixed behavior, in one table. */
export const BUILT_IN_SPECS: Readonly<Record<ToolId, ToolSpec>> = {
	select: {
		label: "Select",
		icon: "tuck:select",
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
		icon: "ion:text-outline",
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
		icon: "tuck:shapes",
		key: "S",
		shortcut: "Shape",
		target: "none",
		actsOn: never,
		tray: true,
		sized: true,
		undoSteps: "marks",
		deselectsOnDone: true,
	},
	focus: {
		label: "Focus",
		icon: "image-filter-center-focus",
		key: "O",
		shortcut: "Focus",
		target: "none",
		actsOn: never,
		tray: true,
		sized: false,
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
		icon: "tuck:redact",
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
		icon: "ion:scan-outline",
		key: "F",
		shortcut: "Find faces or text",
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
		icon: "ion:happy-outline",
		key: "A",
		shortcut: "Add a sticker",
		target: "none",
		actsOn: never,
		tray: false,
		sized: false,
	},
	fill: {
		label: "Heal",
		icon: "ion:bandage-outline",
		key: "J",
		shortcut: "Heal",
		target: "image",
		// What's behind a transparent image is the canvas, so it has nothing to heal.
		actsOn: (layer) =>
			layer.type === "image" && layer.opaque && isShownPhoto(layer),
		model: "fill",
		tray: false,
		sized: true,
		undoSteps: "each",
	},
	cut: {
		label: "Cut",
		icon: "ion:cut-outline",
		key: "B",
		shortcut: "Cut",
		target: "image",
		actsOn: isUncroppedShownPhoto,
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
		icon: "ion:sparkles-outline",
		key: "G",
		shortcut: "Remove background",
		target: "image",
		actsOn: isUncroppedShownPhoto,
		model: "cutOut",
		tray: false,
		sized: false,
	},
	// Works on the canvas whether or not it has a photo.
	crop: {
		label: "Crop",
		icon: "ion:crop",
		key: "C",
		shortcut: "Crop",
		target: "none",
		actsOn: (layer) =>
			layer.type === "image" && !layer.hidden && canCropImage(layer),
		tray: false,
		sized: false,
		rightPanel: true,
		cancels: true,
		escapeCancels: true,
	},
	canvas: {
		label: "Canvas",
		icon: "artboard",
		target: "none",
		actsOn: never,
		tray: false,
		sized: false,
		undoSteps: "each",
		startsUnselected: true,
		phoneOnly: true,
	},
	adjust: {
		label: "Adjust",
		icon: "ion:options-outline",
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
	"focus",
	"eraser",
	"redact",
	"find",
	"fill",
	"cut",
	"removeBg",
	"adjust",
	"sticker",
	"kits",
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
 * Every tool by what it's for, driving both the phone's hybrid dock intent
 * tabs and the wide rail's All tools card, which leaves out `phoneOnly` tools.
 */
export const BUILT_IN_TOOL_SECTIONS: readonly {
	title: string;
	tools: readonly BuiltInToolbarItem[];
}[] = [
	{
		title: "Mark up",
		tools: ["pen", "shape", "text", "focus", "eraser", "sticker", "kits"],
	},
	{ title: "Privacy", tools: ["redact", "find"] },
	{ title: "Cut & Heal", tools: ["cut", "removeBg", "fill"] },
	{ title: "Tune", tools: ["crop", "canvas", "adjust", "photo", "select"] },
];

// On a phone, selecting one of these layer types with no tool open shows its
// styling dock in place.
export function stylingToolFor(
	layer: Layer | undefined,
): "shape" | "redact" | "text" | "focus" | null {
	if (!layer) return null;
	switch (layer.type) {
		case "shape":
			return "shape";
		case "redaction":
			return "redact";
		case "text":
			return "text";
		case "spotlight":
		case "loupe":
			return "focus";
		default:
			return null;
	}
}
