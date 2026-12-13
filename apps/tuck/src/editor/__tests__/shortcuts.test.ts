/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { toolbarEntries } from "../chrome/editorChrome.ts";
import {
	type KeyPress,
	shortcutFor as shortcutForTools,
	shortcutGroups,
	toolsByKey,
	withoutLayersKey,
} from "../shortcuts.ts";
import { BUILT_IN_SPECS, BUILT_IN_TOOLBAR } from "../tools/builtInSpecs.ts";
import type { ToolSpecs } from "../tools/toolSpec.ts";

const entries = toolbarEntries(BUILT_IN_SPECS, BUILT_IN_TOOLBAR);
const tools = toolsByKey(entries, BUILT_IN_SPECS);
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
		const withoutRemoveBg = toolsByKey(
			entries,
			BUILT_IN_SPECS,
			(id) => id !== "removeBg",
		);
		assert.equal(withoutRemoveBg.has("G"), false);
		assert.equal(withoutRemoveBg.get("C"), "crop");
		assert.equal(withoutRemoveBg.get("B"), "cut");
	});
});

describe("shortcutGroups", () => {
	test("lists each tool's line in the toolbar's order, including grouped tools, then the layers", () => {
		const [toolGroup] = shortcutGroups(entries, BUILT_IN_SPECS);
		assert.deepEqual(
			toolGroup.items.map((item) => item.keys),
			[
				"V",
				"C",
				"D",
				"S",
				"T",
				"X",
				"R",
				"F",
				"J",
				"B",
				"G",
				"E",
				"A",
				"P",
				"L",
			],
		);
		assert.equal(toolGroup.items[10].action, "Remove the background");
		assert.equal(toolGroup.items[7].action, "Find faces or text to redact");
	});

	test("a window whose layers always show lists no layers key", () => {
		const [toolGroup] = withoutLayersKey(
			shortcutGroups(entries, BUILT_IN_SPECS),
		);
		assert.equal(
			toolGroup.items.some((item) => item.keys === "L"),
			false,
		);
		assert.equal(toolGroup.items.length, 14);
	});

	test("leaves out grouped tools that are unavailable", () => {
		const [toolGroup] = shortcutGroups(
			entries,
			BUILT_IN_SPECS,
			(id) => id !== "removeBg",
		);
		assert.deepEqual(
			toolGroup.items.map((item) => item.keys),
			["V", "C", "D", "S", "T", "X", "R", "F", "J", "B", "E", "A", "P", "L"],
		);
	});

	test("gives a tool that takes the keys a group of its own", () => {
		const titles = (specs: ToolSpecs, toolbar: readonly string[]) =>
			shortcutGroups(toolbarEntries(specs, toolbar), specs).map(
				(group) => group.title,
			);
		assert.deepEqual(titles(BUILT_IN_SPECS, BUILT_IN_TOOLBAR), [
			"Tools",
			"Editing",
			"View",
			"Crop",
			"Text",
			"Help",
		]);
		const { crop: _, text: __, ...without } = BUILT_IN_SPECS;
		const toolbar = BUILT_IN_TOOLBAR.filter(
			(id) => id !== "crop" && id !== "text",
		);
		assert.deepEqual(titles(without, toolbar), [
			"Tools",
			"Editing",
			"View",
			"Help",
		]);
	});

	test("applies with ⌘/Ctrl+Enter while typing, Enter otherwise, and Escape keeps text but cancels Crop", () => {
		const groups = shortcutGroups(
			toolbarEntries(BUILT_IN_SPECS, BUILT_IN_TOOLBAR),
			BUILT_IN_SPECS,
		);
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
				(item) => item.keys === "mod+A" && item.action === "Select all",
			),
		);
	});
});
