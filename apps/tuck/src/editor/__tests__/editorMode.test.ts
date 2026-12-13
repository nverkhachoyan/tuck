/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
	type EditorModeAction,
	type EditorModeState,
	type Eyedropper,
	editorModeReducer,
	initialEditorMode,
	type ModeTargets,
	openTray,
	type ShortcutCommand,
	type ShortcutSelection,
	settle as settleWith,
	shortcutCommand,
	takesKeys,
} from "../editorMode.ts";
import type { Shortcut } from "../shortcuts.ts";
import { BUILT_IN_SPECS } from "../tools/builtInSpecs.ts";
import type { ToolSpec, ToolSpecs } from "../tools/toolSpec.ts";

type State = EditorModeState;

const specs: ToolSpecs = BUILT_IN_SPECS;

const run = (state: State, ...actions: EditorModeAction[]) =>
	actions.reduce(
		(current: State, action) => editorModeReducer(current, action, specs),
		state,
	);
const settle = (state: State, targets: ModeTargets) =>
	settleWith(state, targets, specs);
const command = (
	state: State,
	selection: ShortcutSelection,
	shortcut: Shortcut,
): ShortcutCommand | "held" | null =>
	shortcutCommand(state, selection, shortcut, specs);

const eyedropper = (): Eyedropper => ({ apply: () => {} });
const targets = (overrides: Partial<ModeTargets> = {}): ModeTargets => ({
	isAdjustable: () => true,
	hasPhoto: true,
	...overrides,
});

const drawing = run(initialEditorMode, {
	type: "startTool",
	start: { tool: "pen", layerId: null },
});

describe("editorModeReducer", () => {
	test("an action never opens as a mode", () => {
		const state = run(drawing, {
			type: "startTool",
			start: { tool: "removeBg", layerId: "photo" },
		});
		assert.equal(state, drawing);
	});

	test("starting a tool closes the layers sheet", () => {
		const state = run(
			initialEditorMode,
			{ type: "toggleLayers" },
			{ type: "startTool", start: { tool: "redact", layerId: null } },
		);
		assert.deepEqual(state.mode, {
			type: "tool",
			tool: "redact",
			layerId: null,
			on: null,
			optionsOpen: false,
			absorbs: false,
			resting: false,
		});
		assert.equal(state.sheet, null);

		const adjusting = run(
			initialEditorMode,
			{ type: "toggleLayers" },
			{ type: "startTool", start: { tool: "adjust", layerId: "photo" } },
		);
		assert.deepEqual(adjusting.mode, {
			type: "tool",
			tool: "adjust",
			layerId: "photo",
			on: null,
			optionsOpen: false,
			absorbs: false,
			resting: false,
		});
		assert.equal(adjusting.sheet, null);

		const cutting = run(
			initialEditorMode,
			{ type: "toggleLayers" },
			{ type: "startTool", start: { tool: "cut", layerId: "photo" } },
			{ type: "toggleToolOptions" },
		);
		assert.deepEqual(cutting.mode, {
			type: "tool",
			tool: "cut",
			layerId: "photo",
			on: null,
			optionsOpen: true,
			absorbs: false,
			resting: false,
		});
		assert.equal(cutting.sheet, null);
	});

	test("the pulled-up tools close for a tool, the layers, or Escape", () => {
		const open = run(initialEditorMode, { type: "openTools" });
		assert.equal(open.sheet, "tools");
		assert.equal(run(open, { type: "closeTools" }).sheet, null);
		assert.equal(run(open, { type: "toggleLayers" }).sheet, "layers");
		const start = { tool: "pen", layerId: null };
		assert.equal(run(open, { type: "startTool", start }).sheet, null);
		assert.deepEqual(command(open, null, { type: "deselect" }), {
			type: "closeTools",
		});
		const layers = run(initialEditorMode, { type: "toggleLayers" });
		assert.equal(run(layers, { type: "closeTools" }), layers);
	});

	test("a tool keeps the layer whose actions opened it", () => {
		const state = run(initialEditorMode, {
			type: "startTool",
			start: { tool: "eraser", layerId: null, on: "ink" },
		});
		assert.equal(state.mode.type === "tool" && state.mode.on, "ink");
		assert.equal(drawing.mode.type === "tool" && drawing.mode.on, null);
	});

	test("typing and cropping close the layers sheet", () => {
		const layers = run(initialEditorMode, { type: "toggleLayers" });
		const typing = run(layers, {
			type: "startTool",
			start: { tool: "text", layerId: null },
		});
		assert.equal(typing.sheet, null);
		const cropping = run(layers, {
			type: "startTool",
			start: { tool: "crop", layerId: "photo" },
		});
		assert.deepEqual(cropping.mode, {
			type: "tool",
			tool: "crop",
			layerId: null,
			on: null,
			optionsOpen: false,
			absorbs: false,
			resting: false,
		});
		assert.equal(cropping.sheet, null);
	});

	test("ending a tool stops the eyedropper", () => {
		const picking = run(
			drawing,
			{ type: "toggleToolOptions" },
			{ type: "startEyedropper", eyedropper: eyedropper() },
		);
		const ended = run(picking, { type: "endTool" });
		assert.deepEqual(ended.mode, { type: "idle" });
		assert.equal(ended.eyedropper, null);
	});

	test("a tool's tray opens and closes, and Adjust has none", () => {
		const open = run(drawing, { type: "toggleToolOptions" });
		assert.deepEqual(open.mode, {
			type: "tool",
			tool: "pen",
			layerId: null,
			on: null,
			optionsOpen: true,
			absorbs: false,
			resting: false,
		});
		assert.deepEqual(run(open, { type: "closeToolOptions" }), drawing);
		assert.deepEqual(run(open, { type: "toggleToolOptions" }), drawing);

		const adjusting = run(initialEditorMode, {
			type: "startTool",
			start: { tool: "adjust", layerId: "photo" },
		});
		assert.equal(run(adjusting, { type: "toggleToolOptions" }), adjusting);
	});

	test("the eyedropper closes the tray it came from", () => {
		const picker = eyedropper();
		const fromTray = run(
			drawing,
			{ type: "toggleToolOptions" },
			{ type: "startEyedropper", eyedropper: picker },
		);
		assert.deepEqual(fromTray.mode, {
			type: "tool",
			tool: "pen",
			layerId: null,
			on: null,
			optionsOpen: false,
			absorbs: false,
			resting: false,
		});
		assert.equal(fromTray.eyedropper, picker);
	});

	test("the tray can open while the eyedropper waits", () => {
		const picker = eyedropper();
		const tray = run(
			drawing,
			{ type: "startEyedropper", eyedropper: picker },
			{ type: "toggleToolOptions" },
		);
		assert.equal(tray.eyedropper, picker);
		assert.equal(tray.mode.type === "tool" && tray.mode.tool, "pen");
	});

	test("a pick that lands after another eyedropper started leaves that one", () => {
		const first = eyedropper();
		const second = eyedropper();
		const waiting = run(
			initialEditorMode,
			{ type: "startEyedropper", eyedropper: first },
			{ type: "startEyedropper", eyedropper: second },
		);
		assert.equal(
			run(waiting, { type: "stopEyedropper", eyedropper: first }),
			waiting,
		);
		assert.equal(
			run(waiting, { type: "stopEyedropper", eyedropper: second }).eyedropper,
			null,
		);
		assert.equal(run(waiting, { type: "stopEyedropper" }).eyedropper, null);
	});

	test("starting anything stops the eyedropper", () => {
		const waiting = run(initialEditorMode, {
			type: "startEyedropper",
			eyedropper: eyedropper(),
		});
		for (const action of [
			{ type: "startTool", start: { tool: "pen", layerId: null } },
			{ type: "startTool", start: { tool: "adjust", layerId: "photo" } },
		] satisfies EditorModeAction[]) {
			assert.equal(run(waiting, action).eyedropper, null, action.type);
		}
	});

	test("Stickers opens as a tool, closing the layers sheet and the tool before it", () => {
		const stickers = run(
			drawing,
			{ type: "toggleLayers" },
			{ type: "startTool", start: { tool: "sticker", layerId: "photo" } },
		);
		assert.deepEqual(stickers.mode, {
			type: "tool",
			tool: "sticker",
			layerId: null,
			on: null,
			optionsOpen: false,
			absorbs: false,
			resting: false,
		});
		assert.equal(stickers.sheet, null);
	});

	test("closing what's already closed changes nothing", () => {
		for (const type of [
			"closeToolOptions",
			"stopEyedropper",
			"closeLayers",
			"closeShortcuts",
		] as const) {
			assert.equal(
				run(initialEditorMode, { type }),
				initialEditorMode,
				`${type} made a new state`,
			);
		}
		assert.equal(run(drawing, { type: "closeToolOptions" }), drawing);
	});
});

describe("a made-up tool's mode", () => {
	const made = (spec: Partial<ToolSpec>): ToolSpec => ({
		target: "none",
		tray: false,
		sized: false,
		label: "Ruler",
		icon: "ruler",
		key: "U",
		shortcut: "Measure",
		actsOn: () => false,
		...spec,
	});
	const withRuler = (spec: Partial<ToolSpec>) => {
		const rulerSpecs = { ...specs, ruler: made(spec) };
		return (state: State, action: EditorModeAction) =>
			editorModeReducer(state, action, rulerSpecs);
	};
	const start: EditorModeAction = {
		type: "startTool",
		start: { tool: "ruler", layerId: "photo" },
	};

	test("keeps its image only when its target is one", () => {
		for (const target of ["none", "photo"] as const) {
			const { mode }: State = withRuler({ target })(initialEditorMode, start);
			assert.equal(mode.type === "tool" && mode.layerId, null, target);
		}
		const onImage = withRuler({ target: "image" })(initialEditorMode, start);
		assert.deepEqual(onImage.mode, {
			type: "tool",
			tool: "ruler",
			layerId: "photo",
			on: null,
			optionsOpen: false,
			absorbs: false,
			resting: false,
		});
	});

	test("opens a tray only when its spec has one", () => {
		const without = withRuler({});
		const started = without(initialEditorMode, start);
		assert.equal(without(started, { type: "toggleToolOptions" }), started);
		const withTray = withRuler({ tray: true });
		const open = withTray(withTray(initialEditorMode, start), {
			type: "toggleToolOptions",
		});
		assert.equal(openTray(open.mode), "ruler");
	});

	test("is put down when its image goes, and steps a brush when sized", () => {
		const rulerSpecs = {
			...specs,
			ruler: made({ target: "image", sized: true }),
		};
		const started = editorModeReducer(initialEditorMode, start, rulerSpecs);
		const gone = settleWith(
			started,
			targets({ isAdjustable: () => false }),
			rulerSpecs,
		);
		assert.deepEqual(gone.mode, { type: "idle" });
		const larger = { type: "brushSize", step: 1 } as const;
		assert.deepEqual(
			shortcutCommand(started, null, larger, rulerSpecs),
			larger,
		);
		assert.equal(shortcutCommand(started, null, larger, specs), null);
	});
});

describe("settle", () => {
	const adjusting = run(initialEditorMode, {
		type: "startTool",
		start: { tool: "adjust", layerId: "photo" },
	});

	test("puts Adjust down when its image is gone or hidden", () => {
		assert.equal(settle(adjusting, targets()), adjusting);
		const settled = settle(
			adjusting,
			targets({ isAdjustable: (id) => id !== "photo" }),
		);
		assert.deepEqual(settled.mode, { type: "idle" });
	});

	test("puts Cut down when its image is gone or hidden", () => {
		const cutting = run(initialEditorMode, {
			type: "startTool",
			start: { tool: "cut", layerId: "photo" },
		});
		assert.equal(settle(cutting, targets()), cutting);
		const settled = settle(
			cutting,
			targets({ isAdjustable: (id) => id !== "photo" }),
		);
		assert.deepEqual(settled.mode, { type: "idle" });
	});

	test("puts Find down with no photo left, and its tray with it", () => {
		const finding = run(
			initialEditorMode,
			{ type: "startTool", start: { tool: "find", layerId: null } },
			{ type: "toggleToolOptions" },
		);
		assert.equal(settle(finding, targets()), finding);
		const settled = settle(finding, targets({ hasPhoto: false }));
		assert.deepEqual(settled.mode, { type: "idle" });
		assert.deepEqual(
			run(settled, {
				type: "startTool",
				start: { tool: "pen", layerId: null },
			}).mode,
			{
				type: "tool",
				tool: "pen",
				layerId: null,
				on: null,
				optionsOpen: false,
				absorbs: false,
				resting: false,
			},
		);
		assert.equal(settle(drawing, targets({ hasPhoto: false })), drawing);
	});
});

describe("openTray", () => {
	test("is the tool whose tray is open", () => {
		assert.equal(openTray({ type: "idle" }), null);
		assert.equal(
			openTray({
				type: "tool",
				tool: "pen",
				layerId: null,
				on: null,
				optionsOpen: false,
				absorbs: false,
				resting: false,
			}),
			null,
		);
		assert.equal(
			openTray({
				type: "tool",
				tool: "pen",
				layerId: null,
				on: null,
				optionsOpen: true,
				absorbs: false,
				resting: false,
			}),
			"pen",
		);
		assert.equal(
			openTray({
				type: "tool",
				tool: "adjust",
				layerId: "photo",
				on: null,
				optionsOpen: false,
				absorbs: false,
				resting: false,
			}),
			null,
		);
		assert.equal(
			openTray({
				type: "tool",
				tool: "cut",
				layerId: "photo",
				on: null,
				optionsOpen: true,
				absorbs: false,
				resting: false,
			}),
			"cut",
		);
	});
});

describe("takesKeys", () => {
	test("a tool whose spec says so takes the keys, typing or not", () => {
		const open = (tool: string) =>
			run(initialEditorMode, {
				type: "startTool",
				start: { tool, layerId: null },
			}).mode;
		const keys = (mode: EditorModeState["mode"]) =>
			takesKeys(mode, BUILT_IN_SPECS);
		assert.equal(keys(open("text")), true);
		assert.equal(keys(open("crop")), true);
		assert.equal(keys({ type: "idle" }), false);
		assert.equal(keys(drawing.mode), false);
	});
});

describe("shortcutCommand", () => {
	const help: Shortcut = { type: "help" };
	const undo: Shortcut = { type: "undo" };
	const redo: Shortcut = { type: "redo" };
	const esc: Shortcut = { type: "deselect" };
	const zoom: Shortcut = { type: "zoom", to: "in" };
	const pen: Shortcut = { type: "tool", tool: "pen" };
	const sticker: Shortcut = { type: "tool", tool: "sticker" };
	const layers: Shortcut = { type: "layers" };
	const edit: Shortcut = { type: "edit" };
	const remove: Shortcut = { type: "delete" };
	const nudge: Shortcut = { type: "nudge", dx: 1, dy: 0 };
	const listOpen = run(initialEditorMode, { type: "openShortcuts" });
	const stickers = run(initialEditorMode, {
		type: "startTool",
		start: { tool: "sticker", layerId: null },
	});
	const picking = run(initialEditorMode, {
		type: "startEyedropper",
		eyedropper: eyedropper(),
	});

	test("the list of shortcuts closes with ? or Escape, and holds every other key", () => {
		assert.deepEqual(command(listOpen, null, help), {
			type: "closeShortcuts",
		});
		assert.deepEqual(command(listOpen, "layer", esc), {
			type: "closeShortcuts",
		});
		for (const key of [undo, pen, zoom, remove]) {
			assert.equal(command(listOpen, "layer", key), "held");
		}
	});

	test("? opens the list over anything", () => {
		for (const state of [initialEditorMode, drawing, stickers, picking]) {
			assert.deepEqual(command(state, null, help), {
				type: "openShortcuts",
			});
		}
	});

	test("undo and redo run over a tool and the eyedropper", () => {
		for (const state of [drawing, stickers, picking]) {
			assert.equal(command(state, null, undo), undo);
			assert.equal(command(state, null, redo), redo);
		}
	});

	test("Export runs over a tool and the eyedropper", () => {
		const exporting: Shortcut = { type: "export" };
		for (const state of [initialEditorMode, drawing, stickers, picking]) {
			assert.equal(command(state, null, exporting), exporting);
		}
	});

	test("Escape puts Stickers down, as any tool, and L or Delete wait", () => {
		assert.deepEqual(command(stickers, null, esc), { type: "putDownTool" });
		for (const key of [layers, remove]) {
			assert.equal(command(stickers, "layer", key), null);
		}
	});

	test("another tool's key switches from a tool whose work is already in", () => {
		for (const tool of ["pen", "shape", "eraser", "redact", "sticker"]) {
			const open = run(initialEditorMode, {
				type: "startTool",
				start: { tool, layerId: null },
			});
			const other: Shortcut = tool === "pen" ? sticker : pen;
			assert.equal(command(open, "layer", other), other);
			assert.deepEqual(command(open, null, { type: "tool", tool }), {
				type: "nextVariant",
			});
		}
	});

	test("a tool holding a draft, preview, or picks keeps the tool keys", () => {
		for (const tool of ["crop", "cut", "find", "adjust"]) {
			const open = run(initialEditorMode, {
				type: "startTool",
				start: { tool, layerId: "image" },
			});
			assert.equal(command(open, null, pen), null);
			assert.equal(command(open, null, { type: "tool", tool }), null);
		}
	});

	test("Delete takes what the open tool drew, and leaves any other layer", () => {
		const shapes = run(initialEditorMode, {
			type: "startTool",
			start: { tool: "shape", layerId: null },
		});
		for (const state of [drawing, shapes]) {
			assert.equal(command(state, "drawn", remove), remove);
			assert.equal(command(state, "layer", remove), null);
			assert.equal(command(state, "editable", remove), null);
			assert.equal(command(state, null, remove), null);
		}
		const both = run(drawing, {
			type: "startEyedropper",
			eyedropper: eyedropper(),
		});
		assert.equal(command(both, "drawn", remove), null);
	});

	test("zoom runs over the eyedropper and a tool", () => {
		assert.equal(command(picking, null, zoom), zoom);
		assert.equal(command(drawing, null, zoom), zoom);
	});

	test("while the eyedropper waits, Escape stops it and other keys pass", () => {
		const both = run(drawing, {
			type: "startEyedropper",
			eyedropper: eyedropper(),
		});
		assert.deepEqual(command(both, "layer", esc), {
			type: "stopEyedropper",
		});
		for (const key of [pen, layers, remove]) {
			assert.equal(command(picking, "layer", key), null);
		}
	});

	test("with a tool open, Escape puts it down, Enter is Done, and other keys pass", () => {
		assert.deepEqual(command(drawing, "layer", esc), {
			type: "putDownTool",
		});
		assert.deepEqual(command(drawing, "layer", edit), {
			type: "doneWithTool",
		});
		for (const key of [layers, remove, nudge]) {
			assert.equal(command(drawing, "layer", key), null);
		}
	});

	test("[ and ] step a brush while Pen, Redact, or Cut is open", () => {
		const smaller = { type: "brushSize", step: -1 } as const;
		const larger = { type: "brushSize", step: 1 } as const;
		assert.deepEqual(command(drawing, null, smaller), smaller);
		assert.deepEqual(
			command(
				run(initialEditorMode, {
					type: "startTool",
					start: { tool: "redact", layerId: null },
				}),
				null,
				larger,
			),
			larger,
		);
		assert.deepEqual(
			command(
				run(initialEditorMode, {
					type: "startTool",
					start: { tool: "cut", layerId: "image" },
				}),
				null,
				smaller,
			),
			smaller,
		);
		assert.equal(
			command(
				run(initialEditorMode, {
					type: "startTool",
					start: { tool: "find", layerId: null },
				}),
				null,
				smaller,
			),
			null,
		);
		assert.equal(command(initialEditorMode, "layer", smaller), null);
	});

	test("tool keys and L work with nothing selected; the rest pass", () => {
		assert.equal(command(initialEditorMode, null, pen), pen);
		assert.equal(command(initialEditorMode, null, sticker), sticker);
		assert.equal(command(initialEditorMode, null, layers), layers);
		for (const key of [esc, remove, edit, nudge]) {
			assert.equal(command(initialEditorMode, null, key), null);
		}
	});

	test("L is left to the browser where the layers always show", () => {
		assert.equal(
			shortcutCommand(initialEditorMode, null, layers, specs, false),
			null,
		);
		assert.equal(
			shortcutCommand(initialEditorMode, "layer", layers, specs, false),
			null,
		);
	});

	test("the selection keys act on a selection, and Enter only on one a tool edits", () => {
		const duplicate: Shortcut = { type: "duplicate" };
		const reorder: Shortcut = { type: "reorder", step: 1 };
		const copy: Shortcut = { type: "copy" };
		const cut: Shortcut = { type: "cut" };
		assert.equal(command(initialEditorMode, null, copy), null);
		assert.equal(command(initialEditorMode, null, cut), null);
		for (const key of [esc, remove, duplicate, copy, cut, reorder, nudge]) {
			assert.equal(command(initialEditorMode, "layer", key), key);
			assert.equal(command(initialEditorMode, "editable", key), key);
			assert.equal(command(initialEditorMode, "many", key), key);
		}
		assert.equal(command(initialEditorMode, "layer", edit), null);
		assert.equal(command(initialEditorMode, "many", edit), null);
		assert.equal(command(initialEditorMode, "editable", edit), edit);
	});

	test("Select all runs in idle, puts down non-canceling tools, and ignores canceling tools", () => {
		const selectAll: Shortcut = { type: "selectAll" };
		assert.equal(command(initialEditorMode, null, selectAll), selectAll);
		assert.equal(command(initialEditorMode, "layer", selectAll), selectAll);
		assert.equal(command(initialEditorMode, "many", selectAll), selectAll);
		for (const tool of ["pen", "shape", "eraser", "redact", "sticker"]) {
			const open = run(initialEditorMode, {
				type: "startTool",
				start: { tool, layerId: null },
			});
			assert.deepEqual(command(open, null, selectAll), {
				type: "putDownAndSelectAll",
			});
		}
		for (const tool of ["crop", "cut", "find", "adjust"]) {
			const open = run(initialEditorMode, {
				type: "startTool",
				start: { tool, layerId: "image" },
			});
			assert.equal(command(open, null, selectAll), null);
		}
		assert.equal(command(picking, null, selectAll), null);
		assert.equal(command(listOpen, null, selectAll), "held");
	});

	test("a tool with keepsSelectionKeys keeps Delete, Duplicate, Reorder, Nudge, and Select all", () => {
		const selectAll: Shortcut = { type: "selectAll" };
		const duplicate: Shortcut = { type: "duplicate" };
		const reorder: Shortcut = { type: "reorder", step: -1 };
		const withSelect: ToolSpecs = {
			...specs,
			select: {
				target: "none",
				tray: false,
				sized: false,
				undoSteps: "each",
				keepsSelectionKeys: true,
				label: "Select",
				icon: "selection-drag",
				key: "V",
				shortcut: "Select layers",
				actsOn: () => false,
			},
		};
		const open = editorModeReducer(
			initialEditorMode,
			{ type: "startTool", start: { tool: "select", layerId: null } },
			withSelect,
		);
		assert.equal(shortcutCommand(open, null, selectAll, withSelect), selectAll);
		assert.equal(
			shortcutCommand(open, "many", selectAll, withSelect),
			selectAll,
		);
		const paste: Shortcut = { type: "paste" };
		assert.equal(command(initialEditorMode, null, paste), paste);
		assert.equal(shortcutCommand(open, null, paste, withSelect), paste);
		const pen = run(initialEditorMode, {
			type: "startTool",
			start: { tool: "pen", layerId: null },
		});
		assert.equal(command(pen, "layer", paste), null);
		for (const key of [
			remove,
			duplicate,
			{ type: "copy" } as const,
			{ type: "cut" } as const,
			reorder,
			nudge,
		]) {
			assert.equal(shortcutCommand(open, "layer", key, withSelect), key);
			assert.equal(shortcutCommand(open, "many", key, withSelect), key);
			assert.equal(shortcutCommand(open, null, key, withSelect), null);
		}
		assert.equal(shortcutCommand(open, "many", esc, withSelect), esc);
		assert.equal(shortcutCommand(open, "layer", esc, withSelect), esc);
		assert.deepEqual(shortcutCommand(open, null, esc, withSelect), {
			type: "putDownTool",
		});
		assert.deepEqual(shortcutCommand(open, "many", edit, withSelect), {
			type: "doneWithTool",
		});
	});
});

describe("the resting tool", () => {
	const resting = run(initialEditorMode, {
		type: "setResting",
		tool: "select",
	});
	const isResting = (state: State) =>
		state.mode.type === "tool" &&
		state.mode.tool === "select" &&
		state.mode.resting;

	test("setResting arms it from idle, and clearing it puts it down", () => {
		assert.ok(isResting(resting));
		const cleared = run(resting, { type: "setResting", tool: null });
		assert.deepEqual(cleared.mode, { type: "idle" });
		assert.equal(cleared.resting, null);
	});

	test("setResting leaves another open tool open", () => {
		const state = run(drawing, { type: "setResting", tool: "select" });
		assert.equal(state.mode, drawing.mode);
		assert.ok(isResting(run(state, { type: "endTool" })));
	});

	test("endTool arms it rather than going idle", () => {
		const state = run(
			resting,
			{ type: "startTool", start: { tool: "pen", layerId: null } },
			{ type: "endTool" },
		);
		assert.ok(isResting(state));
	});

	test("starting it is still resting", () => {
		const state = run(
			resting,
			{ type: "startTool", start: { tool: "pen", layerId: null } },
			{ type: "startTool", start: { tool: "select", layerId: null } },
		);
		assert.ok(isResting(state));
	});

	test("settle lands on it", () => {
		const adjusting = run(resting, {
			type: "startTool",
			start: { tool: "adjust", layerId: "photo" },
		});
		const settled = settle(adjusting, targets({ isAdjustable: () => false }));
		assert.ok(isResting(settled));
	});

	test("Escape with nothing selected is held, and with a selection deselects", () => {
		assert.equal(command(resting, null, { type: "deselect" }), "held");
		assert.deepEqual(command(resting, "layer", { type: "deselect" }), {
			type: "deselect",
		});
	});

	test("its own key is held, and another tool's starts that tool", () => {
		assert.equal(
			command(resting, null, { type: "tool", tool: "select" }),
			"held",
		);
		assert.deepEqual(command(resting, null, { type: "tool", tool: "pen" }), {
			type: "tool",
			tool: "pen",
		});
	});

	test("Enter edits an editable selection, as with nothing open", () => {
		assert.deepEqual(command(resting, "editable", { type: "edit" }), {
			type: "edit",
		});
	});
});
