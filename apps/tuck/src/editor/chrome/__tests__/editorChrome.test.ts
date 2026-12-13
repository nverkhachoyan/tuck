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
	type DockPanel,
	layerActionsFor,
	type ModeChromeInput,
	modeChrome,
	toolbarEntries,
} from "../editorChrome.ts";

const specs: ToolSpecs = BUILT_IN_SPECS;

const nothing: ModeChromeInput = {
	specs,
	tool: null,
	stylingTool: null,
	layerName: null,
	toolDoneLabel: undefined,
	wide: false,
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

describe("modeChrome", () => {
	test("a tool's Done is the tool's, and only a draft, a preview, or settings tried out have Cancel", () => {
		for (const [tool, title, cancels] of TOOLS) {
			assert.deepEqual(
				modeChrome({ ...nothing, tool }),
				{
					panel: tool,
					actions: {
						title,
						...(cancels ? { cancel: "tool" } : {}),
						done: "tool",
						doneLabel: undefined,
					},
					inBar: false,
				},
				tool,
			);
		}
	});

	test("the open tool comes before the selected layer", () => {
		const chrome = modeChrome({
			...nothing,
			tool: "pen",
			stylingTool: "text",
			layerName: "Text",
		});
		assert.equal(chrome.panel, "pen");
		assert.equal(chrome.actions?.title, "Pen");
	});

	test("a tool's Done says the label the tool gives", () => {
		assert.equal(
			modeChrome({ ...nothing, tool: "find", toolDoneLabel: "Redact 3 chosen" })
				.actions?.doneLabel,
			"Redact 3 chosen",
		);
	});

	test("a tool with null doneLabel has no Done action", () => {
		const chrome = modeChrome({ ...nothing, tool: "cut", toolDoneLabel: null });
		assert.equal(chrome.actions?.done, undefined);
		assert.equal(chrome.actions?.doneLabel, undefined);
		assert.equal(chrome.actions?.cancel, "tool");
	});

	test("a tool's Done takes doneVariant when given", () => {
		assert.equal(
			modeChrome({
				...nothing,
				tool: "cut",
				toolDoneLabel: "Keep only",
				toolDoneVariant: "primary",
			}).actions?.doneVariant,
			"primary",
		);
	});

	test("only an open tool's Done takes its label", () => {
		assert.equal(
			modeChrome({ ...nothing, stylingTool: "text", toolDoneLabel: "Redact" })
				.actions?.doneLabel,
			undefined,
		);
	});

	test("a tool styling the selection shows its panel, with no Cancel, and Done deselects", () => {
		assert.deepEqual(
			modeChrome({ ...nothing, stylingTool: "text", layerName: "Text" }),
			{
				panel: "text",
				actions: { title: "Text", done: "deselect" },
				inBar: false,
			},
		);
		assert.deepEqual(
			modeChrome({ ...nothing, stylingTool: "shape", layerName: "Shape" }),
			{
				panel: "shape",
				actions: { title: "Shape", done: "deselect" },
				inBar: false,
			},
		);
		assert.deepEqual(
			modeChrome({ ...nothing, stylingTool: "redact", layerName: "Redaction" }),
			{
				panel: "redact",
				actions: { title: "Redact", done: "deselect" },
				inBar: false,
			},
		);
	});

	test("another selected layer takes its name, with no Cancel", () => {
		assert.deepEqual(modeChrome({ ...nothing, layerName: "Sticker" }), {
			panel: "layer",
			actions: { title: "Sticker", done: "deselect" },
			inBar: false,
		});
	});

	test("nothing selected has no actions", () => {
		assert.deepEqual(modeChrome(nothing), {
			panel: "idle",
			actions: null,
			inBar: false,
		});
		assert.equal(modeChrome({ ...nothing, wide: true }).inBar, false);
	});

	test("a wide window puts every panel but idle in the bar, and a phone none", () => {
		const modes: [DockPanel, Partial<ModeChromeInput>][] = [
			...TOOLS.map(([tool]): [DockPanel, Partial<ModeChromeInput>] => [
				tool,
				{ tool },
			]),
			["text", { tool: "text" }],
			["layer", { layerName: "Photo" }],
			["idle", {}],
		];
		for (const [panel, input] of modes) {
			const wide = modeChrome({ ...nothing, ...input, wide: true });
			const phone = modeChrome({ ...nothing, ...input, wide: false });
			assert.equal(wide.panel, panel);
			assert.equal(wide.inBar, panel !== "idle", panel);
			assert.equal(phone.inBar, false, panel);
			assert.equal(phone.panel, panel);
		}
	});

	test("a wide window names the selection, which Properties styles", () => {
		assert.deepEqual(
			modeChrome({
				...nothing,
				stylingTool: "redact",
				layerName: "Redaction",
				wide: true,
			}),
			{
				panel: "layer",
				actions: { title: "Redaction", done: "deselect" },
				inBar: true,
			},
		);
	});

	test("on a wide window only a tool that cancels keeps Done", () => {
		const pen = modeChrome({ ...nothing, tool: "pen", wide: true });
		assert.equal(pen.actions?.done, undefined);
		assert.equal(pen.actions?.cancel, undefined);
		const crop = modeChrome({ ...nothing, tool: "crop", wide: true });
		assert.equal(crop.actions?.cancel, "tool");
		assert.equal(crop.actions?.done, "tool");
	});

	test("on a phone every tool keeps its Done", () => {
		for (const [tool] of TOOLS) {
			assert.equal(modeChrome({ ...nothing, tool }).actions?.done, "tool");
		}
	});

	test("the resting tool shows its panel with neither Cancel nor Done", () => {
		assert.deepEqual(
			modeChrome({ ...nothing, tool: "select", resting: true, wide: true }),
			{ panel: "select", actions: { title: "Select" }, inBar: true },
		);
	});

	test("the resting tool gives way to the selection", () => {
		const styled = modeChrome({
			...nothing,
			tool: "select",
			resting: true,
			stylingTool: "text",
			layerName: "Text",
			wide: false,
		});
		assert.equal(styled.panel, "text");
		const layer = modeChrome({
			...nothing,
			tool: "select",
			resting: true,
			layerName: "Sticker",
			wide: true,
		});
		assert.equal(layer.panel, "layer");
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

	test("the phone's rows have twelve tools, and the sections have the rest", () => {
		const rows = BUILT_IN_TOOLBAR.filter((id) => !specs[id]?.railOnly);
		assert.equal(rows.length, 12);
		assert.equal(rows.includes("find"), false);
		assert.equal(rows.includes("fill"), true);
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

describe("layerActionsFor", () => {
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
