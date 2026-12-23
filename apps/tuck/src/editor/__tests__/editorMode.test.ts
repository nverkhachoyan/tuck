/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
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
	settle,
	shortcutCommand,
	takesKeys,
	toolIn,
} from "../editorMode";
import type { Shortcut } from "../shortcuts";
import type { ToolId } from "../tools/toolSpecs";

type State = EditorModeState;

const run = (state: State, ...actions: EditorModeAction[]) =>
	actions.reduce(editorModeReducer, state);
const command = (
	state: State,
	selection: ShortcutSelection,
	shortcut: Shortcut,
): ShortcutCommand | "held" | null =>
	shortcutCommand(state, selection, shortcut);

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
	test("Remove BG is an action and never opens as a mode", () => {
		const state = run(drawing, {
			type: "startTool",
			start: { tool: "removeBg", layerId: "photo" },
		});
		assert.equal(state, drawing);
	});

	test("starting a tool closes the layers sheet and allocates a sessionId", () => {
		const state = run(
			initialEditorMode,
			{ type: "toggleLayers" },
			{ type: "startTool", start: { tool: "redact", layerId: null } },
		);
		assert.deepEqual(state.mode, {
			type: "tool",
			tool: "redact",
			sessionId: 1,
			layerId: null,
			openedFromLayerId: null,
			optionsOpen: false,
			absorbsLastStep: false,
			isDefaultTool: false,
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
			sessionId: 1,
			layerId: "photo",
			openedFromLayerId: null,
			optionsOpen: false,
			absorbsLastStep: false,
			isDefaultTool: false,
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
			sessionId: 1,
			layerId: "photo",
			openedFromLayerId: null,
			optionsOpen: true,
			absorbsLastStep: false,
			isDefaultTool: false,
		});
		assert.equal(cutting.sheet, null);
	});

	test("reopening the same tool increments sessionId so React mounts a fresh session", () => {
		const first = run(initialEditorMode, {
			type: "startTool",
			start: { tool: "pen", layerId: null },
		});
		const reopened = run(first, {
			type: "startTool",
			start: { tool: "pen", layerId: null },
		});
		assert.equal(first.mode.type === "tool" && first.mode.sessionId, 1);
		assert.equal(reopened.mode.type === "tool" && reopened.mode.sessionId, 2);
	});

	test("Text carries initialTextEdit when editing an existing text layer", () => {
		const editing = run(initialEditorMode, {
			type: "startTool",
			start: {
				tool: "text",
				layerId: null,
				initialTextEdit: { layerId: "t1", cursorIndex: 4 },
			},
		});
		assert.deepEqual(editing.mode, {
			type: "tool",
			tool: "text",
			sessionId: 1,
			layerId: null,
			openedFromLayerId: null,
			optionsOpen: false,
			absorbsLastStep: false,
			isDefaultTool: false,
			initialTextEdit: { layerId: "t1", cursorIndex: 4 },
		});
	});

	test("the pulled-up tools close for a tool, the layers, or Escape", () => {
		const open = run(initialEditorMode, { type: "openTools" });
		assert.equal(open.sheet, "tools");
		assert.equal(run(open, { type: "closeTools" }).sheet, null);
		assert.equal(run(open, { type: "toggleLayers" }).sheet, "layers");
		const start = { tool: "pen" as const, layerId: null };
		assert.equal(run(open, { type: "startTool", start }).sheet, null);
		assert.deepEqual(command(open, null, { type: "deselect" }), {
			type: "closeTools",
		});
		const layers = run(initialEditorMode, { type: "toggleLayers" });
		assert.equal(run(layers, { type: "closeTools" }), layers);
	});

	test("Escape closes the phone layers sheet before a tool or the selection", () => {
		const deselect: Shortcut = { type: "deselect" };
		const toggle = { type: "toggleLayers" } as const;
		const picking = run(initialEditorMode, {
			type: "startEyedropper",
			eyedropper: eyedropper(),
		});
		for (const [state, selection] of [
			[run(initialEditorMode, toggle), null],
			[run(initialEditorMode, toggle), "layer"],
			[run(initialEditorMode, toggle), "many"],
			[run(drawing, toggle), null],
			[run(drawing, toggle), "drawn"],
			[run(picking, toggle), "layer"],
		] as const) {
			assert.equal(state.sheet, "layers");
			assert.deepEqual(command(state, selection, deselect), {
				type: "closeLayers",
			});
			const closed = run(state, { type: "closeLayers" });
			assert.equal(closed.sheet, null);
			assert.equal(closed.mode, state.mode);
			assert.equal(closed.eyedropper, state.eyedropper);
		}
		const closed = run(initialEditorMode, toggle, { type: "closeLayers" });
		assert.equal(command(closed, "layer", deselect), deselect);
	});

	test("Escape passes over a layers sheet left open in a wide window", () => {
		const deselect: Shortcut = { type: "deselect" };
		const wide = { wide: true, layersToggle: false };
		const layers = run(initialEditorMode, { type: "toggleLayers" });
		assert.equal(shortcutCommand(layers, "layer", deselect, wide), deselect);
		const drawingUnder = run(drawing, { type: "toggleLayers" });
		assert.deepEqual(shortcutCommand(drawingUnder, null, deselect, wide), {
			type: "putDownTool",
		});
	});

	test("Escape is left to a dialog open over the layers sheet", () => {
		const layers = run(initialEditorMode, { type: "toggleLayers" });
		assert.equal(
			shortcutCommand(
				layers,
				"layer",
				{ type: "deselect" },
				{ dialogOpen: true },
			),
			null,
		);
	});

	test("a tool keeps the layer whose actions opened it", () => {
		const state = run(initialEditorMode, {
			type: "startTool",
			start: { tool: "eraser", layerId: null, openedFromLayerId: "ink" },
		});
		assert.equal(
			state.mode.type === "tool" && state.mode.openedFromLayerId,
			"ink",
		);
		assert.equal(
			drawing.mode.type === "tool" && drawing.mode.openedFromLayerId,
			null,
		);
	});

	test("typing and cropping close the layers sheet and ignore toggleLayers", () => {
		const layers = run(initialEditorMode, { type: "toggleLayers" });
		const typing = run(layers, {
			type: "startTool",
			start: { tool: "text", layerId: null },
		});
		assert.equal(typing.sheet, null);
		assert.equal(run(typing, { type: "toggleLayers" }), typing);
		const cropping = run(layers, {
			type: "startTool",
			start: { tool: "crop", layerId: "photo" },
		});
		assert.deepEqual(cropping.mode, {
			type: "tool",
			tool: "crop",
			sessionId: 1,
			layerId: null,
			openedFromLayerId: null,
			optionsOpen: false,
			absorbsLastStep: false,
			isDefaultTool: false,
		});
		assert.equal(cropping.sheet, null);
		assert.equal(run(cropping, { type: "toggleLayers" }), cropping);
	});

	test("toggleLayers works while non-draft tools are open and closes any open tray", () => {
		const openTrayPen = run(drawing, { type: "toggleToolOptions" });
		assert.equal(openTray(openTrayPen.mode), "pen");

		const withLayers = run(openTrayPen, { type: "toggleLayers" });
		assert.equal(withLayers.sheet, "layers");
		assert.equal(openTray(withLayers.mode), null);
		assert.equal(
			withLayers.mode.type === "tool" && withLayers.mode.tool,
			"pen",
		);

		const closed = run(withLayers, { type: "toggleLayers" });
		assert.equal(closed.sheet, null);
		assert.equal(closed.mode.type === "tool" && closed.mode.tool, "pen");

		for (const tool of [
			"shape",
			"redact",
			"adjust",
			"cut",
			"fill",
			"eraser",
			"find",
			"select",
		] as const satisfies readonly ToolId[]) {
			const started = run(initialEditorMode, {
				type: "startTool",
				start: { tool, layerId: "photo" },
			});
			const opened = run(started, { type: "toggleLayers" });
			assert.equal(opened.sheet, "layers", tool);
			assert.equal(opened.mode.type === "tool" && opened.mode.tool, tool);
		}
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
			sessionId: 1,
			layerId: null,
			openedFromLayerId: null,
			optionsOpen: true,
			absorbsLastStep: false,
			isDefaultTool: false,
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
			sessionId: 1,
			layerId: null,
			openedFromLayerId: null,
			optionsOpen: false,
			absorbsLastStep: false,
			isDefaultTool: false,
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
			sessionId: 2,
			layerId: null,
			openedFromLayerId: null,
			optionsOpen: false,
			absorbsLastStep: false,
			isDefaultTool: false,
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
				sessionId: 2,
				layerId: null,
				openedFromLayerId: null,
				optionsOpen: false,
				absorbsLastStep: false,
				isDefaultTool: false,
			},
		);
		assert.equal(settle(drawing, targets({ hasPhoto: false })), drawing);
	});

	test("closes target-image tools when Layers hides or deletes their image, keeping Layers open", () => {
		for (const tool of ["adjust", "cut", "fill"] as const) {
			const state = run(
				initialEditorMode,
				{ type: "startTool", start: { tool, layerId: "photo" } },
				{ type: "toggleLayers" },
			);
			const settled = settle(
				state,
				targets({ isAdjustable: (id) => id !== "photo" }),
			);
			assert.deepEqual(settled.mode, { type: "idle" }, tool);
			assert.equal(settled.sheet, "layers", tool);
		}
		const finding = run(
			initialEditorMode,
			{ type: "startTool", start: { tool: "find", layerId: null } },
			{ type: "toggleLayers" },
		);
		const settledFind = settle(finding, targets({ hasPhoto: false }));
		assert.deepEqual(settledFind.mode, { type: "idle" });
		assert.equal(settledFind.sheet, "layers");
	});

	test("puts layer-bound Crop down when its image is gone, hidden, or locked, but leaves canvas Crop open", () => {
		const imageCropping = run(initialEditorMode, {
			type: "startTool",
			start: { tool: "crop", layerId: null, openedFromLayerId: "photo" },
		});
		assert.equal(
			settle(imageCropping, targets({ isCroppable: () => true })),
			imageCropping,
		);
		const settled = settle(
			imageCropping,
			targets({ isCroppable: (id) => id !== "photo" }),
		);
		assert.deepEqual(settled.mode, { type: "idle" });

		const canvasCropping = run(initialEditorMode, {
			type: "startTool",
			start: { tool: "crop", layerId: null, openedFromLayerId: null },
		});
		assert.equal(
			settle(
				canvasCropping,
				targets({ isCroppable: () => false, hasPhoto: false }),
			),
			canvasCropping,
		);
	});
});

describe("openTray", () => {
	test("is the tool whose tray is open", () => {
		assert.equal(openTray({ type: "idle" }), null);
		assert.equal(
			openTray({
				type: "tool",
				tool: "pen",
				sessionId: 1,
				layerId: null,
				openedFromLayerId: null,
				optionsOpen: false,
				absorbsLastStep: false,
				isDefaultTool: false,
			}),
			null,
		);
		assert.equal(
			openTray({
				type: "tool",
				tool: "pen",
				sessionId: 1,
				layerId: null,
				openedFromLayerId: null,
				optionsOpen: true,
				absorbsLastStep: false,
				isDefaultTool: false,
			}),
			"pen",
		);
		assert.equal(
			openTray({
				type: "tool",
				tool: "adjust",
				sessionId: 1,
				layerId: "photo",
				openedFromLayerId: null,
				optionsOpen: false,
				absorbsLastStep: false,
				isDefaultTool: false,
			}),
			null,
		);
		assert.equal(
			openTray({
				type: "tool",
				tool: "cut",
				sessionId: 1,
				layerId: "photo",
				openedFromLayerId: null,
				optionsOpen: true,
				absorbsLastStep: false,
				isDefaultTool: false,
			}),
			"cut",
		);
	});
});

describe("takesKeys", () => {
	test("only Text and Crop take the keyboard", () => {
		const open = (tool: ToolId) =>
			run(initialEditorMode, {
				type: "startTool",
				start: { tool, layerId: null },
			}).mode;
		assert.equal(takesKeys(open("text")), true);
		assert.equal(takesKeys(open("crop")), true);
		assert.equal(takesKeys(open("canvas")), false);
		assert.equal(takesKeys({ type: "idle" }), false);
		assert.equal(takesKeys(drawing.mode), false);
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

	test("Copy PNG runs over a tool and the eyedropper", () => {
		const copyPng: Shortcut = { type: "copyPng" };
		for (const state of [initialEditorMode, drawing, stickers, picking]) {
			assert.equal(command(state, null, copyPng), copyPng);
		}
		assert.equal(command(listOpen, null, copyPng), "held");
	});

	test("Escape puts Stickers down, as any tool, and L or Delete wait", () => {
		assert.deepEqual(command(stickers, null, esc), { type: "putDownTool" });
		for (const key of [layers, remove]) {
			assert.equal(command(stickers, "layer", key), null);
		}
	});

	test("another tool's key switches from a tool whose work is already in", () => {
		for (const tool of [
			"pen",
			"shape",
			"eraser",
			"redact",
			"sticker",
		] as const) {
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
		for (const tool of ["crop", "cut", "find", "adjust"] as const) {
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
			shortcutCommand(initialEditorMode, null, layers, { layersToggle: false }),
			null,
		);
		assert.equal(
			shortcutCommand(initialEditorMode, "layer", layers, {
				layersToggle: false,
			}),
			null,
		);
	});

	test("Zen, Inspector, and wide Layers shortcuts run over tools on wide windows", () => {
		const zen: Shortcut = { type: "zen" };
		const inspector: Shortcut = { type: "inspector" };
		for (const state of [initialEditorMode, drawing, stickers, picking]) {
			assert.equal(
				shortcutCommand(state, null, zen, { wide: true, layersToggle: false }),
				zen,
			);
			assert.equal(
				shortcutCommand(state, null, inspector, {
					wide: true,
					layersToggle: false,
				}),
				inspector,
			);
			assert.equal(
				shortcutCommand(state, null, layers, {
					wide: true,
					layersToggle: false,
				}),
				layers,
			);
			assert.equal(shortcutCommand(state, null, zen, { wide: false }), null);
			assert.equal(
				shortcutCommand(state, null, inspector, { wide: false }),
				null,
			);
		}
		assert.equal(
			shortcutCommand(listOpen, null, zen, { wide: true, layersToggle: false }),
			"held",
		);
		assert.equal(
			shortcutCommand(listOpen, null, layers, {
				wide: true,
				layersToggle: false,
			}),
			"held",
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
		for (const tool of [
			"pen",
			"shape",
			"eraser",
			"redact",
			"sticker",
		] as const) {
			const open = run(initialEditorMode, {
				type: "startTool",
				start: { tool, layerId: null },
			});
			assert.deepEqual(command(open, null, selectAll), {
				type: "putDownAndSelectAll",
			});
		}
		for (const tool of ["crop", "cut", "find", "adjust"] as const) {
			const open = run(initialEditorMode, {
				type: "startTool",
				start: { tool, layerId: "image" },
			});
			assert.equal(command(open, null, selectAll), null);
		}
		assert.equal(command(picking, null, selectAll), null);
		assert.equal(command(listOpen, null, selectAll), "held");
	});

	test("Select keeps Delete, Duplicate, Reorder, Nudge, Paste, and Select all", () => {
		const selectAll: Shortcut = { type: "selectAll" };
		const duplicate: Shortcut = { type: "duplicate" };
		const reorder: Shortcut = { type: "reorder", step: -1 };
		const open = run(initialEditorMode, {
			type: "startTool",
			start: { tool: "select", layerId: null },
		});
		assert.equal(command(open, null, selectAll), selectAll);
		assert.equal(command(open, "many", selectAll), selectAll);
		const paste: Shortcut = { type: "paste" };
		assert.equal(command(initialEditorMode, null, paste), paste);
		assert.equal(command(open, null, paste), paste);
		const penOpen = run(initialEditorMode, {
			type: "startTool",
			start: { tool: "pen", layerId: null },
		});
		assert.equal(command(penOpen, "layer", paste), null);
		for (const key of [
			remove,
			duplicate,
			{ type: "copy" } as const,
			{ type: "cut" } as const,
			reorder,
			nudge,
		]) {
			assert.equal(command(open, "layer", key), key);
			assert.equal(command(open, "many", key), key);
			assert.equal(command(open, null, key), null);
		}
		assert.equal(command(open, "many", esc), esc);
		assert.equal(command(open, "layer", esc), esc);
		assert.deepEqual(command(open, null, esc), {
			type: "putDownTool",
		});
		assert.deepEqual(command(open, "many", edit), {
			type: "doneWithTool",
		});
	});
});

describe("the default tool", () => {
	const withDefault = run(initialEditorMode, {
		type: "setDefaultTool",
		tool: "select",
	});
	const isDefaultSelect = (state: State) =>
		state.mode.type === "tool" &&
		state.mode.tool === "select" &&
		state.mode.isDefaultTool;

	test("setDefaultTool arms it from idle, and clearing it puts it down", () => {
		assert.ok(isDefaultSelect(withDefault));
		const cleared = run(withDefault, { type: "setDefaultTool", tool: null });
		assert.deepEqual(cleared.mode, { type: "idle" });
		assert.equal(cleared.defaultTool, null);
	});

	test("setDefaultTool promotes an already-open Select without changing sessionId", () => {
		const openSelect = run(initialEditorMode, {
			type: "startTool",
			start: { tool: "select", layerId: null },
		});
		const promoted = run(openSelect, {
			type: "setDefaultTool",
			tool: "select",
		});
		assert.ok(isDefaultSelect(promoted));
		assert.equal(
			promoted.mode.type === "tool" && promoted.mode.sessionId,
			openSelect.mode.type === "tool" && openSelect.mode.sessionId,
		);
	});

	test("setDefaultTool leaves another open tool open", () => {
		const state = run(drawing, { type: "setDefaultTool", tool: "select" });
		assert.equal(state.mode, drawing.mode);
		assert.ok(isDefaultSelect(run(state, { type: "endTool" })));
	});

	test("setDefaultTool puts down a phone-only tool as the window widens", () => {
		const canvas = run(
			initialEditorMode,
			{ type: "startTool", start: { tool: "canvas", layerId: null } },
			{ type: "startEyedropper", eyedropper: { apply: () => {} } },
		);
		const widened = run(canvas, { type: "setDefaultTool", tool: "select" });
		assert.ok(isDefaultSelect(widened));
		assert.equal(widened.eyedropper, null);
		const pen = run(widened, {
			type: "startTool",
			start: { tool: "pen", layerId: null },
		});
		assert.equal(toolIn(pen.mode), "pen");
	});

	test("endTool arms it rather than going idle", () => {
		const state = run(
			withDefault,
			{ type: "startTool", start: { tool: "pen", layerId: null } },
			{ type: "endTool" },
		);
		assert.ok(isDefaultSelect(state));
	});

	test("starting it stays as the default tool", () => {
		const state = run(
			withDefault,
			{ type: "startTool", start: { tool: "pen", layerId: null } },
			{ type: "startTool", start: { tool: "select", layerId: null } },
		);
		assert.ok(isDefaultSelect(state));
	});

	test("settle lands on it", () => {
		const adjusting = run(withDefault, {
			type: "startTool",
			start: { tool: "adjust", layerId: "photo" },
		});
		const settled = settle(adjusting, targets({ isAdjustable: () => false }));
		assert.ok(isDefaultSelect(settled));
	});

	test("Escape with nothing selected closes a floating inspector when open, otherwise is held", () => {
		assert.equal(command(withDefault, null, { type: "deselect" }), "held");
		assert.deepEqual(
			shortcutCommand(
				withDefault,
				null,
				{ type: "deselect" },
				{ wide: true, layersToggle: false, floatingInspectorOpen: true },
			),
			{ type: "closeInspector" },
		);
		assert.deepEqual(
			shortcutCommand(
				withDefault,
				"layer",
				{ type: "deselect" },
				{ wide: true, layersToggle: false, floatingInspectorOpen: true },
			),
			{ type: "deselect" },
		);
	});

	test("its own key is held, and another tool's starts that tool", () => {
		assert.equal(
			command(withDefault, null, { type: "tool", tool: "select" }),
			"held",
		);
		assert.deepEqual(
			command(withDefault, null, { type: "tool", tool: "pen" }),
			{
				type: "tool",
				tool: "pen",
			},
		);
	});

	test("Enter edits an editable selection, as with nothing open", () => {
		assert.deepEqual(command(withDefault, "editable", { type: "edit" }), {
			type: "edit",
		});
	});

	test("Copy style requires a single selection and Paste style allows single or multi-selection", () => {
		assert.deepEqual(command(withDefault, "layer", { type: "copyStyle" }), {
			type: "copyStyle",
		});
		assert.deepEqual(command(withDefault, "editable", { type: "copyStyle" }), {
			type: "copyStyle",
		});
		assert.equal(command(withDefault, "many", { type: "copyStyle" }), null);
		assert.equal(command(withDefault, null, { type: "copyStyle" }), null);

		assert.deepEqual(command(withDefault, "layer", { type: "pasteStyle" }), {
			type: "pasteStyle",
		});
		assert.deepEqual(command(withDefault, "many", { type: "pasteStyle" }), {
			type: "pasteStyle",
		});
		assert.equal(command(withDefault, null, { type: "pasteStyle" }), null);
	});
});
