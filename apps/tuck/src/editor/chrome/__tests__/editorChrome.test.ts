/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createDrawingLayer } from "../../layers/drawing/drawing.ts";
import { createImageLayer } from "../../layers/image/image.ts";
import { createRedactionBox } from "../../layers/redaction/redaction.ts";
import { createShapeLayer } from "../../layers/shape/shape.ts";
import { createTextLayer } from "../../layers/text/text.ts";
import type { ToolEntry } from "../../shell/toolList.ts";
import {
	BUILT_IN_SPECS,
	BUILT_IN_TOOL_GROUPS,
	BUILT_IN_TOOL_SECTIONS,
	BUILT_IN_TOOLBAR,
} from "../../tools/builtInSpecs.ts";
import {
	escapeCancels,
	type ToolSpec,
	type ToolSpecs,
} from "../../tools/toolSpec.ts";
import {
	layerActionsFor,
	type PhoneChromeInput,
	phoneChrome,
	phoneDockEntries,
	toolbarEntries,
	type WideChromeInput,
	wideChrome,
	wideLayerActionsFor,
} from "../editorChrome.ts";

const specs: ToolSpecs = BUILT_IN_SPECS;

const emptyPhone: PhoneChromeInput = {
	specs,
	tool: null,
	stylingTool: null,
	layerName: null,
	toolDoneLabel: undefined,
};

const emptyWide: WideChromeInput = {
	specs,
	tool: null,
	layerName: null,
	toolDoneLabel: undefined,
};

const TOOLS: [string, string, boolean][] = [
	["select", "Select", false],
	["pen", "Pen", false],
	["shape", "Shape", false],
	["eraser", "Eraser", false],
	["redact", "Redact", false],
	["sticker", "Sticker", false],
	["text", "Text", false],
	["find", "Find", true],
	["fill", "Fill", false],
	["adjust", "Adjust", true],
	["cut", "Cut", true],
	["crop", "Crop", true],
];

describe("phoneChrome", () => {
	test("every tool keeps Done, and only canceling tools show Cancel", () => {
		for (const [tool, title, cancels] of TOOLS) {
			assert.deepEqual(
				phoneChrome({ ...emptyPhone, tool }),
				{
					panel: tool,
					actions: {
						title,
						...(cancels ? { cancel: "tool" } : {}),
						done: "tool",
						doneLabel: undefined,
					},
				},
				tool,
			);
		}
	});

	test("the open tool comes before the selected layer", () => {
		const chrome = phoneChrome({
			...emptyPhone,
			tool: "pen",
			stylingTool: "text",
			layerName: "Text",
		});
		assert.equal(chrome.panel, "pen");
		assert.equal(chrome.actions?.title, "Pen");
	});

	test("a tool's Done uses the label and variant the tool gives", () => {
		assert.equal(
			phoneChrome({
				...emptyPhone,
				tool: "find",
				toolDoneLabel: "Redact 3 chosen",
			}).actions?.doneLabel,
			"Redact 3 chosen",
		);
		assert.equal(
			phoneChrome({
				...emptyPhone,
				tool: "cut",
				toolDoneLabel: "Keep only",
				toolDoneVariant: "primary",
			}).actions?.doneVariant,
			"primary",
		);
	});

	test("a tool with null doneLabel has no Done action", () => {
		const chrome = phoneChrome({
			...emptyPhone,
			tool: "cut",
			toolDoneLabel: null,
		});
		assert.equal(chrome.actions?.done, undefined);
		assert.equal(chrome.actions?.doneLabel, undefined);
		assert.equal(chrome.actions?.cancel, "tool");
	});

	test("only an open tool's Done takes its label", () => {
		assert.equal(
			phoneChrome({
				...emptyPhone,
				stylingTool: "text",
				toolDoneLabel: "Redact",
			}).actions?.doneLabel,
			undefined,
		);
	});

	test("a tool styling the selection shows its panel, with no Cancel, and Done deselects", () => {
		assert.deepEqual(
			phoneChrome({ ...emptyPhone, stylingTool: "text", layerName: "Text" }),
			{
				panel: "text",
				actions: { title: "Text", done: "deselect" },
			},
		);
		assert.deepEqual(
			phoneChrome({ ...emptyPhone, stylingTool: "shape", layerName: "Shape" }),
			{
				panel: "shape",
				actions: { title: "Shape", done: "deselect" },
			},
		);
		assert.deepEqual(
			phoneChrome({
				...emptyPhone,
				stylingTool: "redact",
				layerName: "Redaction",
			}),
			{
				panel: "redact",
				actions: { title: "Redact", done: "deselect" },
			},
		);
	});

	test("another selected layer takes its name, with no Cancel", () => {
		assert.deepEqual(phoneChrome({ ...emptyPhone, layerName: "Sticker" }), {
			panel: "layer",
			actions: { title: "Sticker", done: "deselect" },
		});
	});

	test("nothing open or selected is idle with no actions", () => {
		assert.deepEqual(phoneChrome(emptyPhone), {
			panel: "idle",
			actions: null,
		});
	});
});

describe("wideChrome", () => {
	test("only a tool that cancels keeps Cancel and Done", () => {
		for (const [tool, title, cancels] of TOOLS) {
			assert.deepEqual(
				wideChrome({ ...emptyWide, tool }),
				{
					panel: tool,
					actions: {
						title,
						...(cancels ? { cancel: "tool" } : {}),
						done: cancels ? "tool" : undefined,
						doneLabel: undefined,
					},
				},
				tool,
			);
		}
	});

	test("a canceling tool with null doneLabel hides Done", () => {
		const chrome = wideChrome({
			...emptyWide,
			tool: "cut",
			toolDoneLabel: null,
		});
		assert.equal(chrome.actions?.cancel, "tool");
		assert.equal(chrome.actions?.done, undefined);
	});

	test("a selected layer uses the layer panel because Properties styles it", () => {
		assert.deepEqual(wideChrome({ ...emptyWide, layerName: "Redaction" }), {
			panel: "layer",
			actions: { title: "Redaction", done: "deselect" },
		});
	});

	test("the default Select tool shows its title with neither Cancel nor Done", () => {
		assert.deepEqual(
			wideChrome({
				...emptyWide,
				tool: "select",
				isDefaultSelectTool: true,
			}),
			{ panel: "select", actions: { title: "Select" } },
		);
	});

	test("the default Select tool gives way to a selected layer", () => {
		assert.deepEqual(
			wideChrome({
				...emptyWide,
				tool: "select",
				isDefaultSelectTool: true,
				layerName: "Sticker",
			}),
			{
				panel: "layer",
				actions: { title: "Sticker", done: "deselect" },
			},
		);
	});

	test("with no tool and no selection, wide chrome is idle", () => {
		assert.deepEqual(wideChrome(emptyWide), {
			panel: "idle",
			actions: null,
		});
	});
});

describe("toolbarEntries", () => {
	test("gives each button its spec's or the editor's own label and key", () => {
		const entries = toolbarEntries(specs, BUILT_IN_TOOLBAR);
		assert.deepEqual(
			entries.map((entry) => [entry.id, entry.label, entry.key]),
			[
				["select", "Select", "V"],
				["crop", "Crop", "C"],
				["pen", "Pen", "D"],
				["shape", "Shape", "S"],
				["text", "Text", "T"],
				["eraser", "Eraser", "X"],
				["redact", "Redact", "R"],
				["find", "Find", "F"],
				["fill", "Fill", "J"],
				["cut", "Cut", "B"],
				["adjust", "Adjust", "E"],
				["sticker", "Sticker", "A"],
				["photo", "Add photo", "P"],
			],
		);
	});

	test("a tool with a target waits for an image", () => {
		const waiting = toolbarEntries(specs, BUILT_IN_TOOLBAR)
			.filter((entry) => entry.needsImage)
			.map((entry) => entry.id);
		assert.deepEqual(waiting, ["find", "fill", "cut", "adjust"]);
	});

	test("the phone's rows hide railOnly tools when sections exist, and keep them otherwise", () => {
		const entries = toolbarEntries(specs, BUILT_IN_TOOLBAR);
		const withSections = phoneDockEntries(entries, specs, true).map(
			({ id }) => id,
		);
		assert.equal(withSections.length, 12);
		assert.equal(withSections.includes("find"), false);
		assert.equal(withSections.includes("fill"), true);

		const withoutSections = phoneDockEntries(entries, specs, false).map(
			({ id }) => id,
		);
		assert.equal(withoutSections.includes("find"), true);
	});

	test("every group's first tool is in the toolbar", () => {
		for (const id of BUILT_IN_TOOL_GROUPS) {
			assert.ok(BUILT_IN_TOOLBAR.includes(id), id);
		}
		assert.equal(BUILT_IN_TOOL_GROUPS[0], BUILT_IN_TOOLBAR[0]);
	});

	test("the sections hold every tool once", () => {
		const ids = BUILT_IN_TOOL_SECTIONS.flatMap(({ tools }) => tools);
		assert.deepEqual(
			[...ids].sort(),
			[...Object.keys(BUILT_IN_SPECS), "photo"].sort(),
		);
	});

	test("takes a made-up tool's button from its spec", () => {
		const ruler: ToolSpec = {
			target: "photo",
			tray: false,
			sized: false,
			label: "Ruler",
			icon: "ruler",
			key: "U",
			shortcut: "Measure",
			actsOn: () => true,
		};
		assert.deepEqual(toolbarEntries({ ruler }, ["ruler", "photo"]), [
			{
				id: "ruler",
				label: "Ruler",
				icon: "ruler",
				key: "U",
				shortcut: "Measure",
				needsImage: true,
			},
			{
				id: "photo",
				label: "Add photo",
				icon: "image-plus-outline",
				key: "P",
				shortcut: "Add a photo",
				needsImage: false,
			},
		]);
	});

	test("filters out tools that are unavailable", () => {
		const ruler: ToolSpec = {
			target: "photo",
			tray: false,
			sized: false,
			label: "Ruler",
			icon: "ruler",
			key: "U",
			shortcut: "Measure",
			actsOn: () => true,
		};
		assert.deepEqual(
			toolbarEntries({ ruler }, ["ruler", "photo"], (id) => id !== "ruler"),
			[
				{
					id: "photo",
					label: "Add photo",
					icon: "image-plus-outline",
					key: "P",
					shortcut: "Add a photo",
					needsImage: false,
				},
			],
		);
	});

	test("supports optional variants on tool entries", () => {
		const entries = toolbarEntries(specs, ["pen", "shape", "cut"]);
		const withFlyout: ToolEntry = {
			...entries[0],
			variants: [
				{ id: "pen", label: "Pen", icon: "draw-pen" },
				{ id: "marker", label: "Highlighter", icon: "marker" },
			],
			activeVariant: "pen",
		};
		assert.equal(withFlyout.variants?.length, 2);
		assert.equal(withFlyout.activeVariant, "pen");
	});
});

describe("layerActionsFor and wideLayerActionsFor", () => {
	const canvas = { width: 100, height: 100 };
	const effect = { type: "solid", color: "#000000" } as const;
	const actions = (layer: Parameters<typeof layerActionsFor>[0]) =>
		layerActionsFor(layer, specs, BUILT_IN_TOOLBAR);

	test("a photo can be redacted, found in, filled, cut, have its background removed, and adjusted", () => {
		const photo = createImageLayer(canvas, "photo.jpg", 100, 100, true);
		assert.deepEqual(actions(photo), [
			"redact",
			"find",
			"fill",
			"cut",
			"removeBg",
			"adjust",
		]);
		assert.deepEqual(actions({ ...photo, hidden: true }), ["adjust"]);
		assert.equal(actions({ ...photo, opaque: false }).includes("fill"), false);
	});

	test("wide windows skip image layer actions because the rail and Properties own them", () => {
		const photo = createImageLayer(canvas, "photo.jpg", 100, 100, true);
		assert.deepEqual(wideLayerActionsFor(photo, specs, BUILT_IN_TOOLBAR), []);
	});

	test("wide windows still offer drawing layer actions because they scope to the selected mark", () => {
		const drawing = createDrawingLayer({
			type: "pen",
			color: "#FF3B30",
			width: 10,
			points: [0, 0, 10, 10],
		});
		assert.deepEqual(wideLayerActionsFor(drawing, specs, BUILT_IN_TOOLBAR), [
			"pen",
			"eraser",
		]);
	});

	test("filters out tools that are unavailable on this device", () => {
		const photo = createImageLayer(canvas, "photo.jpg", 100, 100, true);
		assert.deepEqual(
			layerActionsFor(
				photo,
				specs,
				BUILT_IN_TOOLBAR,
				(id) => id !== "removeBg",
			),
			["redact", "find", "fill", "cut", "adjust"],
		);
	});

	test("a sticker only offers adjust, which is the only image tool that opens on stickers", () => {
		const sticker = createImageLayer(canvas, "sticker.png", 100, 100, false);
		sticker.sticker = true;
		assert.deepEqual(actions(sticker), ["adjust"]);
		const stickerTargets = Object.entries(specs)
			.filter(([, spec]) => spec.stickers)
			.map(([id]) => id);
		assert.deepEqual(stickerTargets, ["adjust"]);
	});

	test("a drawing offers pen and eraser, while shape and redaction are styled directly", () => {
		const drawing = createDrawingLayer({
			type: "pen",
			color: "#FF3B30",
			width: 10,
			points: [0, 0, 10, 10],
		});
		assert.deepEqual(actions(drawing), ["pen", "eraser"]);
		assert.deepEqual(actions({ ...drawing, locked: true }), []);
		const shape = createShapeLayer(
			"rectangle",
			{ x: 0, y: 0, rotation: 0, width: 40, height: 20 },
			{ color: "#FF3B30", strokeWidth: 4 },
		);
		assert.deepEqual(actions(shape), []);
		const redaction = createRedactionBox(
			{ x: 0, y: 0, width: 40, height: 20 },
			effect,
		);
		assert.deepEqual(actions(redaction), []);
	});

	test("text offers none of these", () => {
		assert.deepEqual(actions(createTextLayer(canvas, "Hello")), []);
	});

	test("a tool left out of the toolbar isn't offered", () => {
		const photo = createImageLayer(canvas, "photo.jpg", 100, 100, true);
		assert.deepEqual(layerActionsFor(photo, specs, ["adjust", "redact"]), [
			"adjust",
			"redact",
		]);
	});
});

describe("undo steps", () => {
	test("the tools with no Cancel keep their steps apart, per mark or per swipe", () => {
		const kept = Object.entries(specs).flatMap(([id, spec]) =>
			spec.undoSteps ? [[id, spec.undoSteps]] : [],
		);
		assert.deepEqual(Object.fromEntries(kept), {
			select: "each",
			pen: "marks",
			eraser: "each",
			shape: "marks",
			redact: "marks",
			fill: "each",
		});
	});

	test("only Cut and Find drop their work on any close but Done", () => {
		const dropping = (flag: "previews" | "picks") =>
			Object.entries(specs)
				.filter(([, spec]) => spec[flag])
				.map(([id]) => id);
		// Cut's preview is in the document, and Find's picks only in the tool.
		assert.deepEqual(dropping("previews"), ["cut"]);
		assert.deepEqual(dropping("picks"), ["find"]);
	});

	test("Escape cancels Crop, Cut, and Find, and keeps any other tool's work", () => {
		const cancels = Object.entries(specs)
			.filter(([, spec]) => escapeCancels(spec))
			.map(([id]) => id);
		assert.deepEqual(cancels.sort(), ["crop", "cut", "find"]);
	});
});
