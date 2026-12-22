import type { ZoomTarget } from "./canvas/viewport/viewport";
import type { OwnTool, ToolEntry } from "./controls/toolList";
import type { FlipAxis } from "./layers/strokes";
import { BUILT_IN_SPECS, isToolId, type ToolId } from "./tools/toolSpecs";

// Nudge distances in screen pixels, so a nudge looks the same at any zoom.
const NUDGE_PX = 1;
const NUDGE_FAR_PX = 10;

// A letter picks up a tool, and L shows or hides the layers. Each tool's
// button shows its key on hover. A tool's key is its spec's; this is the
// editor's own entry's. P opens the photo picker, K the saved kits.
export const TOOL_KEYS: Record<OwnTool, string> = { photo: "P", kits: "K" };
export const LAYERS_KEY = "L";
export const INSPECTOR_KEY = "I";
export const ZEN_SHORTCUT = "mod+\\";
export const COMPARE_KEY = "\\";

/** Each tool's or entry's id, by the letter that picks it up. */
export function toolsByKey(
	tools: readonly Pick<ToolEntry, "id" | "key">[],
	isAvailable?: (id: ToolId) => boolean,
): ReadonlyMap<string, string> {
	const available = tools.filter(
		(tool) => !isAvailable || !isToolId(tool.id) || isAvailable(tool.id),
	);
	const map = new Map(
		available.flatMap(({ id, key }) => (key ? [[key, id] as const] : [])),
	);
	// Keep Remove BG's shortcut beside Cut even if a custom toolbar omits it.
	if (
		available.some((tool) => tool.id === "cut") &&
		(!isAvailable || isAvailable("removeBg"))
	) {
		const { key } = BUILT_IN_SPECS.removeBg;
		if (key && !map.has(key)) map.set(key, "removeBg");
	}
	return map;
}

export type Shortcut =
	| { type: "undo" }
	| { type: "redo" }
	| { type: "selectAll" }
	| { type: "delete" }
	| { type: "deselect" }
	| { type: "edit" }
	| { type: "duplicate" }
	| { type: "copy" }
	| { type: "copyPng" }
	| { type: "cut" }
	| { type: "paste" }
	| { type: "copyStyle" }
	| { type: "pasteStyle" }
	| { type: "group" }
	| { type: "ungroup" }
	| { type: "flip"; axis: FlipAxis }
	| { type: "reorder"; step: 1 | -1 }
	| { type: "nudge"; dx: number; dy: number }
	| { type: "zoom"; to: ZoomTarget }
	| { type: "brushSize"; step: 1 | -1 }
	| { type: "tool"; tool: string }
	| { type: "layers" }
	| { type: "inspector" }
	| { type: "zen" }
	| { type: "rulers" }
	| { type: "export" }
	| { type: "help" };

export type KeyPress = {
	key: string;
	code?: string;
	metaKey: boolean;
	ctrlKey: boolean;
	shiftKey: boolean;
	altKey: boolean;
};

const ARROWS: Record<string, [number, number]> = {
	ArrowLeft: [-1, 0],
	ArrowRight: [1, 0],
	ArrowUp: [0, -1],
	ArrowDown: [0, 1],
};

/**
 * The editor command for a key press, or null, with `tools` giving the
 * letters that pick up a tool (see `toolsByKey`). ⌘ on a Mac and Ctrl
 * elsewhere are treated alike, and Option/Alt combinations are left to the
 * system.
 */
export function shortcutFor(
	press: KeyPress,
	tools: ReadonlyMap<string, string>,
): Shortcut | null {
	if (press.altKey) {
		if ((press.metaKey || press.ctrlKey) && !press.shiftKey) {
			return altModifiedShortcut(press);
		}
		return null;
	}
	if (press.metaKey || press.ctrlKey) return modifiedShortcut(press);
	const arrow = ARROWS[press.key];
	if (arrow) {
		const distance = press.shiftKey ? NUDGE_FAR_PX : NUDGE_PX;
		return { type: "nudge", dx: arrow[0] * distance, dy: arrow[1] * distance };
	}
	switch (press.key) {
		// Shift makes it on most layouts, so it's allowed here.
		case "?":
			return { type: "help" };
		case "Delete":
		case "Backspace":
			return { type: "delete" };
		case "Escape":
			return { type: "deselect" };
		// Types into the selected text, as tapping it again does.
		case "Enter":
			return press.shiftKey ? null : { type: "edit" };
	}
	// By `code`, since Shift turns 0 into ) on most layouts.
	if (press.shiftKey && press.code === "Digit0") {
		return { type: "zoom", to: "actual" };
	}
	if (press.shiftKey && press.key.toLowerCase() === "r") {
		return { type: "rulers" };
	}
	if (press.shiftKey && press.key.toLowerCase() === "h") {
		return { type: "flip", axis: "horizontal" };
	}
	if (press.shiftKey && press.key.toLowerCase() === "v") {
		return { type: "flip", axis: "vertical" };
	}
	// Shift is left alone, so a capital typed by mistake does nothing.
	if (press.shiftKey) return null;
	// Plain brackets step a brush; ⌘/Ctrl with them reorders layers, above.
	if (press.key === "[") return { type: "brushSize", step: -1 };
	if (press.key === "]") return { type: "brushSize", step: 1 };
	const letter = press.key.toUpperCase();
	if (letter === LAYERS_KEY) return { type: "layers" };
	if (letter === INSPECTOR_KEY) return { type: "inspector" };
	const tool = tools.get(letter);
	return tool ? { type: "tool", tool } : null;
}

/** Whether a key press is bare `\` (without modifiers) to hold Original compare. */
export function isCompareKeyPress(press: KeyPress): boolean {
	return (
		!press.metaKey &&
		!press.ctrlKey &&
		!press.altKey &&
		!press.shiftKey &&
		(press.key === COMPARE_KEY || press.code === "Backslash")
	);
}

/**
 * Commands for Option+⌘ / Alt+Ctrl combinations. Checked by `code` as well as
 * `key` because macOS Option maps C/V to dead/composed characters (`ç`/`√`).
 */
function altModifiedShortcut(press: KeyPress): Shortcut | null {
	const key = press.key.toLowerCase();
	if (press.code === "KeyC" || key === "c") return { type: "copyStyle" };
	if (press.code === "KeyV" || key === "v") return { type: "pasteStyle" };
	return null;
}

/** The command for a key pressed with ⌘ or Ctrl, or null. */
function modifiedShortcut(press: KeyPress): Shortcut | null {
	switch (press.key.toLowerCase()) {
		case "a":
			return press.shiftKey ? null : { type: "selectAll" };
		case "z":
			return press.shiftKey ? { type: "redo" } : { type: "undo" };
		case "y":
			return { type: "redo" };
		case "d":
			return { type: "duplicate" };
		case "c":
			return press.shiftKey ? { type: "copyPng" } : { type: "copy" };
		case "x":
			return press.shiftKey ? null : { type: "cut" };
		case "v":
			return press.shiftKey ? null : { type: "paste" };
		case "g":
			return press.shiftKey ? { type: "ungroup" } : { type: "group" };
		case "e":
			return { type: "export" };
		case "]":
			return { type: "reorder", step: 1 };
		case "[":
			return { type: "reorder", step: -1 };
		// Plus is Shift and = on most layouts, and on the number pad.
		case "=":
		case "+":
			return { type: "zoom", to: "in" };
		case "-":
			return { type: "zoom", to: "out" };
		case "0":
			return { type: "zoom", to: "fit" };
		default:
			if (
				!press.shiftKey &&
				(press.key === COMPARE_KEY || press.code === "Backslash")
			) {
				return { type: "zen" };
			}
			return null;
	}
}

/**
 * Every shortcut, as the help overlay lists them, in the notation tooltips
 * take ("mod+shift+Z"), with a line for each of `tools` (and Remove BG beside
 * Cut) in their order, plus dedicated Crop and Text groups.
 */
export function shortcutGroups(
	tools: readonly ToolEntry[],
	isAvailable?: (id: ToolId) => boolean,
): ShortcutGroup[] {
	const available = tools.filter(
		(tool) => !isAvailable || !isToolId(tool.id) || isAvailable(tool.id),
	);
	const removeBgAvailable = !isAvailable || isAvailable("removeBg");
	const toolIds = new Set(available.map((tool) => tool.id));
	const modalGroups: ShortcutGroup[] = [];
	if (toolIds.has("crop")) {
		modalGroups.push({
			title: BUILT_IN_SPECS.crop.label,
			items: [
				{ keys: "Enter", action: "Apply" },
				{ keys: "Escape", action: "Cancel" },
			],
		});
	}
	if (toolIds.has("text")) {
		modalGroups.push({
			title: BUILT_IN_SPECS.text.label,
			items: [
				{ keys: "mod+Enter", action: "Apply" },
				{ keys: "Escape", action: "Done" },
			],
		});
	}
	return [
		{
			title: "Tools",
			items: [
				...available.flatMap((tool) => [
					...shortcutLine(tool),
					...(tool.id === "cut" && removeBgAvailable && !toolIds.has("removeBg")
						? shortcutLine(BUILT_IN_SPECS.removeBg)
						: []),
				]),
				{ keys: LAYERS_KEY, action: "Toggle layers" },
			],
		},
		...EDITING_GROUPS,
		...modalGroups,
		HELP_GROUP,
	];
}

function shortcutLine({ key, shortcut }: Pick<ToolEntry, "key" | "shortcut">) {
	return key && shortcut ? [{ keys: key, action: shortcut }] : [];
}

export type ShortcutGroup = {
	title: string;
	items: { keys: string; action: string }[];
};

const EDITING_GROUPS: ShortcutGroup[] = [
	{
		title: "Editing",
		items: [
			{ keys: "mod+Z", action: "Undo" },
			{ keys: "mod+shift+Z", action: "Redo" },
			{ keys: "mod+E", action: "Export" },
			{ keys: "mod+shift+C", action: "Copy PNG" },
			{ keys: "mod+C", action: "Copy (Export)" },
			{ keys: "Enter", action: "Download (Export)" },
			{ keys: "mod+A", action: "Select all" },
			{ keys: "mod+D", action: "Duplicate" },
			{ keys: "alt+Drag", action: "Duplicate while dragging" },
			{ keys: "mod+C", action: "Copy layers" },
			{ keys: "mod+X", action: "Cut layers" },
			{ keys: "mod+V", action: "Paste layers" },
			{ keys: "alt+mod+C", action: "Copy style" },
			{ keys: "alt+mod+V", action: "Paste style" },
			{ keys: "mod+G", action: "Group" },
			{ keys: "mod+shift+G", action: "Ungroup" },
			{ keys: "shift+H", action: "Flip horizontal" },
			{ keys: "shift+V", action: "Flip vertical" },
			{ keys: "mod+]", action: "Bring forward" },
			{ keys: "mod+[", action: "Send backward" },
			{ keys: "Delete", action: "Delete" },
			{ keys: "Enter", action: "Confirm / edit" },
			{ keys: "←↑→↓", action: "Nudge (Shift: larger)" },
			{ keys: "[", action: "Smaller brush" },
			{ keys: "]", action: "Larger brush" },
			{
				keys: "alt+Drag",
				action: "Brush size / opacity",
			},
			{ keys: "Escape", action: "Done / deselect" },
		],
	},
	{
		title: "View",
		items: [
			{ keys: "mod+=", action: "Zoom in" },
			{ keys: "mod+-", action: "Zoom out" },
			{ keys: "mod+0", action: "Zoom to fit" },
			{ keys: "shift+0", action: "Zoom to 100%" },
			{ keys: "shift+R", action: "Toggle rulers" },
			{ keys: INSPECTOR_KEY, action: "Toggle inspector" },
			{ keys: ZEN_SHORTCUT, action: "Zen mode" },
			{ keys: COMPARE_KEY, action: "Hold to compare original" },
		],
	},
];

const HELP_GROUP: ShortcutGroup = {
	title: "Help",
	items: [{ keys: "?", action: "Keyboard shortcuts" }],
};
