/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { toolbarEntries } from "../chrome/editorChrome";
import {
	isCompareKeyPress,
	type KeyPress,
	shortcutFor as shortcutForTools,
	shortcutGroups,
	toolsByKey,
} from "../shortcuts";
import { BUILT_IN_TOOLBAR } from "../tools/toolSpecs";

const entries = toolbarEntries(BUILT_IN_TOOLBAR);
const tools = toolsByKey(entries);
const shortcutFor = (press: KeyPress) => shortcutForTools(press, tools);

const press = (key: string, modifiers: Partial<KeyPress> = {}): KeyPress => ({
	key,
	metaKey: false,
	ctrlKey: false,
	shiftKey: false,
	altKey: false,
	...modifiers,
});

describe("shortcutFor", () => {
	test("treats ⌘ and Ctrl alike for undo and redo", () => {
		assert.deepEqual(shortcutFor(press("z", { metaKey: true })), {
			type: "undo",
		});
		assert.deepEqual(shortcutFor(press("z", { ctrlKey: true })), {
			type: "undo",
		});
		assert.deepEqual(
			shortcutFor(press("Z", { metaKey: true, shiftKey: true })),
			{ type: "redo" },
		);
		assert.deepEqual(shortcutFor(press("y", { ctrlKey: true })), {
			type: "redo",
		});
	});

	test("exports with the modifier and E", () => {
		assert.deepEqual(shortcutFor(press("e", { metaKey: true })), {
			type: "export",
		});
		assert.deepEqual(shortcutFor(press("E", { ctrlKey: true })), {
			type: "export",
		});
	});

	test("copies PNG with the modifier, Shift, and C", () => {
		assert.deepEqual(
			shortcutFor(press("c", { metaKey: true, shiftKey: true })),
			{ type: "copyPng" },
		);
		assert.deepEqual(
			shortcutFor(press("C", { ctrlKey: true, shiftKey: true })),
			{ type: "copyPng" },
		);
		assert.deepEqual(shortcutFor(press("c", { metaKey: true })), {
			type: "copy",
		});
		assert.deepEqual(shortcutFor(press("c", { metaKey: true, altKey: true })), {
			type: "copyStyle",
		});
		assert.equal(
			shortcutFor(press("C", { metaKey: true, altKey: true, shiftKey: true })),
			null,
		);
	});

	test("selects all with the modifier and A, without Shift", () => {
		assert.deepEqual(shortcutFor(press("a", { metaKey: true })), {
			type: "selectAll",
		});
		assert.deepEqual(shortcutFor(press("A", { ctrlKey: true })), {
			type: "selectAll",
		});
		assert.equal(
			shortcutFor(press("A", { metaKey: true, shiftKey: true })),
			null,
		);
	});

	test("duplicates and reorders with the modifier", () => {
		assert.deepEqual(shortcutFor(press("d", { metaKey: true })), {
			type: "duplicate",
		});
		assert.deepEqual(shortcutFor(press("]", { metaKey: true })), {
			type: "reorder",
			step: 1,
		});
		assert.deepEqual(shortcutFor(press("[", { ctrlKey: true })), {
			type: "reorder",
			step: -1,
		});
	});

	test("groups with the modifier, and ungroups with Shift too", () => {
		assert.deepEqual(shortcutFor(press("g", { metaKey: true })), {
			type: "group",
		});
		assert.deepEqual(
			shortcutFor(press("G", { ctrlKey: true, shiftKey: true })),
			{ type: "ungroup" },
		);
	});

	test("steps a brush with plain brackets, and leaves a shifted one", () => {
		assert.deepEqual(shortcutFor(press("[")), { type: "brushSize", step: -1 });
		assert.deepEqual(shortcutFor(press("]")), { type: "brushSize", step: 1 });
		assert.equal(shortcutFor(press("[", { shiftKey: true })), null);
	});

	test("zooms in, out, and to fit with the modifier", () => {
		const zoom = (to: string) => ({ type: "zoom", to });
		assert.deepEqual(shortcutFor(press("=", { metaKey: true })), zoom("in"));
		assert.deepEqual(
			shortcutFor(press("+", { ctrlKey: true, shiftKey: true })),
			zoom("in"),
		);
		assert.deepEqual(shortcutFor(press("-", { metaKey: true })), zoom("out"));
		assert.deepEqual(shortcutFor(press("0", { ctrlKey: true })), zoom("fit"));
		assert.equal(shortcutFor(press("0")), null);
	});

	test("zooms to 100% with Shift and 0, matched by the key's code", () => {
		assert.deepEqual(
			shortcutFor(press(")", { shiftKey: true, code: "Digit0" })),
			{ type: "zoom", to: "actual" },
		);
		assert.deepEqual(
			shortcutFor(press("0", { ctrlKey: true, code: "Digit0" })),
			{
				type: "zoom",
				to: "fit",
			},
		);
		assert.equal(shortcutFor(press(")", { shiftKey: true })), null);
	});

	test("shows or hides the rulers with Shift and R", () => {
		assert.deepEqual(shortcutFor(press("R", { shiftKey: true })), {
			type: "rulers",
		});
		assert.notDeepEqual(shortcutFor(press("r")), { type: "rulers" });
		assert.notDeepEqual(
			shortcutFor(press("R", { metaKey: true, shiftKey: true })),
			{
				type: "rulers",
			},
		);
	});

	test("picks up a tool, or shows the layers, with a plain letter", () => {
		assert.deepEqual(shortcutFor(press("v")), { type: "tool", tool: "select" });
		assert.deepEqual(shortcutFor(press("t")), { type: "tool", tool: "text" });
		assert.deepEqual(shortcutFor(press("d")), { type: "tool", tool: "pen" });
		assert.deepEqual(shortcutFor(press("s")), { type: "tool", tool: "shape" });
		assert.deepEqual(shortcutFor(press("x")), { type: "tool", tool: "eraser" });
		assert.deepEqual(shortcutFor(press("r")), {
			type: "tool",
			tool: "redact",
		});
		assert.deepEqual(shortcutFor(press("f")), { type: "tool", tool: "find" });
		assert.deepEqual(shortcutFor(press("a")), {
			type: "tool",
			tool: "sticker",
		});
		assert.deepEqual(shortcutFor(press("k")), { type: "tool", tool: "kits" });
		assert.deepEqual(shortcutFor(press("p")), { type: "tool", tool: "photo" });
		assert.deepEqual(shortcutFor(press("c")), { type: "tool", tool: "crop" });
		assert.deepEqual(shortcutFor(press("e")), { type: "tool", tool: "adjust" });
		assert.deepEqual(shortcutFor(press("g")), {
			type: "tool",
			tool: "removeBg",
		});
		assert.deepEqual(shortcutFor(press("l")), { type: "layers" });
		// Caps Lock on.
		assert.deepEqual(shortcutFor(press("T")), { type: "tool", tool: "text" });
	});

	test("leaves tool letters with Shift, Option, or ⌘ alone", () => {
		assert.equal(shortcutFor(press("T", { shiftKey: true })), null);
		assert.equal(shortcutFor(press("t", { altKey: true })), null);
		// ⌘C copies rather than cropping.
		assert.deepEqual(shortcutFor(press("c", { metaKey: true })), {
			type: "copy",
		});
		assert.deepEqual(shortcutFor(press("x", { ctrlKey: true })), {
			type: "cut",
		});
		assert.deepEqual(shortcutFor(press("v", { metaKey: true })), {
			type: "paste",
		});
	});

	test("shows the shortcuts with ?, Shift or not", () => {
		assert.deepEqual(shortcutFor(press("?")), { type: "help" });
		assert.deepEqual(shortcutFor(press("?", { shiftKey: true })), {
			type: "help",
		});
	});

	test("deletes and deselects with plain keys", () => {
		assert.deepEqual(shortcutFor(press("Backspace")), { type: "delete" });
		assert.deepEqual(shortcutFor(press("Delete")), { type: "delete" });
		assert.deepEqual(shortcutFor(press("Escape")), { type: "deselect" });
	});

	test("edits the selection's text with Enter", () => {
		assert.deepEqual(shortcutFor(press("Enter")), { type: "edit" });
		assert.equal(shortcutFor(press("Enter", { shiftKey: true })), null);
		assert.equal(shortcutFor(press("Enter", { metaKey: true })), null);
	});

	test("nudges by one screen pixel, or ten with Shift", () => {
		assert.deepEqual(shortcutFor(press("ArrowLeft")), {
			type: "nudge",
			dx: -1,
			dy: 0,
		});
		assert.deepEqual(shortcutFor(press("ArrowDown", { shiftKey: true })), {
			type: "nudge",
			dx: 0,
			dy: 10,
		});
	});

	test("toggles Zen mode with mod+\\ without hijacking Shift+mod+\\ or bare Tab", () => {
		assert.deepEqual(shortcutFor(press("\\", { metaKey: true })), {
			type: "zen",
		});
		assert.deepEqual(shortcutFor(press("\\", { ctrlKey: true })), {
			type: "zen",
		});
		assert.deepEqual(
			shortcutFor(press("¥", { metaKey: true, code: "Backslash" })),
			{ type: "zen" },
		);
		assert.equal(
			shortcutFor(
				press("|", { metaKey: true, shiftKey: true, code: "Backslash" }),
			),
			null,
		);
		assert.equal(shortcutFor(press("Tab")), null);
	});

	test("toggles the inspector with plain I, and leaves modified I alone", () => {
		assert.deepEqual(shortcutFor(press("i")), { type: "inspector" });
		assert.deepEqual(shortcutFor(press("I")), { type: "inspector" });
		assert.equal(shortcutFor(press("I", { shiftKey: true })), null);
		assert.equal(shortcutFor(press("i", { metaKey: true })), null);
		assert.equal(shortcutFor(press("i", { altKey: true })), null);
	});

	test("recognizes bare backslash for hold-to-compare Original", () => {
		assert.equal(isCompareKeyPress(press("\\")), true);
		assert.equal(isCompareKeyPress(press("¥", { code: "Backslash" })), true);
		assert.equal(isCompareKeyPress(press("\\", { metaKey: true })), false);
		assert.equal(isCompareKeyPress(press("\\", { ctrlKey: true })), false);
		assert.equal(isCompareKeyPress(press("|", { shiftKey: true })), false);
		assert.equal(isCompareKeyPress(press("\\", { altKey: true })), false);
		assert.equal(isCompareKeyPress(press("Tab")), false);
	});

	test("flips horizontally with Shift+H and vertically with Shift+V", () => {
		assert.deepEqual(shortcutFor(press("H", { shiftKey: true })), {
			type: "flip",
			axis: "horizontal",
		});
		assert.deepEqual(shortcutFor(press("V", { shiftKey: true })), {
			type: "flip",
			axis: "vertical",
		});
		const editing = shortcutGroups([]).find(
			(group) => group.title === "Editing",
		);
		assert.ok(editing?.items.some((item) => item.keys === "shift+H"));
		assert.ok(editing?.items.some((item) => item.keys === "shift+V"));
	});

	test("copies and pastes style with Option+⌘ / Alt+Ctrl + C/V", () => {
		assert.deepEqual(
			shortcutFor(press("ç", { metaKey: true, altKey: true, code: "KeyC" })),
			{ type: "copyStyle" },
		);
		assert.deepEqual(shortcutFor(press("c", { ctrlKey: true, altKey: true })), {
			type: "copyStyle",
		});
		assert.deepEqual(
			shortcutFor(press("√", { metaKey: true, altKey: true, code: "KeyV" })),
			{ type: "pasteStyle" },
		);
		assert.deepEqual(shortcutFor(press("v", { ctrlKey: true, altKey: true })), {
			type: "pasteStyle",
		});
		assert.equal(
			shortcutFor(press("C", { metaKey: true, altKey: true, shiftKey: true })),
			null,
		);
		assert.equal(
			shortcutFor(press("V", { ctrlKey: true, altKey: true, shiftKey: true })),
			null,
		);
		const editing = shortcutGroups([]).find(
			(group) => group.title === "Editing",
		);
		assert.ok(
			editing?.items.some(
				(item) => item.keys === "alt+mod+C" && item.action === "Copy style",
			),
		);
		assert.ok(
			editing?.items.some(
				(item) => item.keys === "alt+mod+V" && item.action === "Paste style",
			),
		);
	});

	test("ignores other keys, unbound letters, and Option/Alt combinations", () => {
		assert.equal(shortcutFor(press("q")), null);
		assert.equal(shortcutFor(press("z")), null);
		assert.equal(shortcutFor(press("Tab")), null);
		assert.equal(shortcutFor(press("s", { metaKey: true })), null);
		assert.equal(shortcutFor(press("ArrowUp", { altKey: true })), null);
		assert.equal(
			shortcutFor(press("z", { metaKey: true, altKey: true })),
			null,
		);
	});
});

describe("toolsByKey", () => {
	test("leaves out grouped tools that are unavailable", () => {
		const withoutRemoveBg = toolsByKey(entries, (id) => id !== "removeBg");
		assert.equal(withoutRemoveBg.has("G"), false);
		assert.equal(withoutRemoveBg.get("C"), "crop");
		assert.equal(withoutRemoveBg.get("B"), "cut");
	});
});

describe("shortcutGroups", () => {
	test("lists each tool's line in the toolbar's order, including Remove BG after Cut, then the layers", () => {
		const [toolGroup] = shortcutGroups(entries);
		assert.deepEqual(
			toolGroup.items.map((item) => item.keys),
			[
				"V",
				"C",
				"D",
				"S",
				"T",
				"O",
				"X",
				"R",
				"F",
				"J",
				"B",
				"G",
				"E",
				"A",
				"K",
				"P",
				"L",
			],
		);
		assert.equal(toolGroup.items[11].action, "Remove background");
		assert.equal(toolGroup.items[8].action, "Find faces or text");
	});

	test("lists Zen, Inspector, and Original compare under View", () => {
		const view = shortcutGroups(entries).find(
			(group) => group.title === "View",
		)?.items;
		assert.ok(
			view?.some(
				(item) => item.keys === "I" && item.action === "Toggle inspector",
			),
		);
		assert.ok(
			view?.some(
				(item) => item.keys === "mod+\\" && item.action === "Zen mode",
			),
		);
		assert.ok(
			view?.some(
				(item) =>
					item.keys === "\\" && item.action === "Hold to compare original",
			),
		);
	});

	test("a tool with no key has no line and no letter", () => {
		const canvas = toolbarEntries(["canvas", "pen"]);
		assert.deepEqual([...toolsByKey(canvas)], [["D", "pen"]]);
		const [toolGroup] = shortcutGroups(canvas);
		assert.deepEqual(
			toolGroup.items.map((item) => item.keys),
			["D", "L"],
		);
	});

	test("leaves out grouped tools that are unavailable", () => {
		const [toolGroup] = shortcutGroups(entries, (id) => id !== "removeBg");
		assert.deepEqual(
			toolGroup.items.map((item) => item.keys),
			[
				"V",
				"C",
				"D",
				"S",
				"T",
				"O",
				"X",
				"R",
				"F",
				"J",
				"B",
				"E",
				"A",
				"K",
				"P",
				"L",
			],
		);
	});

	test("gives Crop and Text their own shortcut groups when present", () => {
		const titles = (toolbar: typeof BUILT_IN_TOOLBAR) =>
			shortcutGroups(toolbarEntries(toolbar)).map((group) => group.title);
		assert.deepEqual(titles(BUILT_IN_TOOLBAR), [
			"Tools",
			"Editing",
			"View",
			"Crop",
			"Text",
			"Help",
		]);
		const toolbar = BUILT_IN_TOOLBAR.filter(
			(id) => id !== "crop" && id !== "text",
		);
		assert.deepEqual(titles(toolbar), ["Tools", "Editing", "View", "Help"]);
	});

	test("applies with ⌘/Ctrl+Enter while typing, Enter otherwise, and Escape keeps text but cancels Crop", () => {
		const groups = shortcutGroups(toolbarEntries(BUILT_IN_TOOLBAR));
		const items = (title: string) =>
			groups.find((group) => group.title === title)?.items;
		assert.deepEqual(items("Text"), [
			{ keys: "mod+Enter", action: "Apply" },
			{ keys: "Escape", action: "Done" },
		]);
		assert.deepEqual(items("Crop"), [
			{ keys: "Enter", action: "Apply" },
			{ keys: "Escape", action: "Cancel" },
		]);
		assert.ok(
			items("Editing")?.some(
				(item) => item.keys === "mod+shift+C" && item.action === "Copy PNG",
			),
		);
		assert.ok(
			items("Editing")?.some(
				(item) => item.keys === "mod+A" && item.action === "Select all",
			),
		);
		assert.ok(
			items("Editing")?.some(
				(item) =>
					item.keys === "alt+Drag" &&
					item.action === "Duplicate while dragging",
			),
		);
		assert.ok(
			items("Editing")?.some(
				(item) =>
					item.keys === "alt+Drag" && item.action === "Brush size / opacity",
			),
		);
	});
});
