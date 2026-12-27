/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import type { ToolEntry } from "../../controls/toolList";
import { createDrawingLayer } from "../../layers/drawing/drawing";
import { createImageLayer } from "../../layers/image/image";
import { createRedactionBox } from "../../layers/redaction/redaction";
import { createShapeLayer } from "../../layers/shape/shape";
import { createTextLayer } from "../../layers/text/text";
import {
	BUILT_IN_SPECS,
	BUILT_IN_TOOL_GROUPS,
	BUILT_IN_TOOL_SECTIONS,
	BUILT_IN_TOOLBAR,
	stylingToolFor,
	type ToolId,
	type ToolSpec,
} from "../../tools/toolSpecs";
import {
	isSpotlightTool,
	layerActionsFor,
	type PhoneChromeInput,
	type PhonePastePillInput,
	phoneChrome,
	phoneDockSections,
	phoneDockTabMode,
	phoneHeaderMeta,
	resolvePhoneDockTab,
	shouldShowPhonePastePill,
	toolbarEntries,
	type WideChromeInput,
	wideChrome,
	wideLayerActionsFor,
	wideToolSections,
} from "../editorChrome";

const emptyPhone: PhoneChromeInput = {
	tool: null,
	stylingTool: null,
	layerName: null,
	toolDoneLabel: undefined,
};

const emptyWide: WideChromeInput = {
	tool: null,
	layerName: null,
	toolDoneLabel: undefined,
};

const TOOLS: [ToolId, string, boolean][] = [
	["select", "Select", false],
	["pen", "Pen", false],
	["shape", "Shape", false],
	["eraser", "Eraser", false],
	["redact", "Redact", false],
	["sticker", "Sticker", false],
	["text", "Text", false],
	["find", "Find", true],
	["fill", "Heal", false],
	["adjust", "Adjust", true],
	["cut", "Cut", true],
	["crop", "Crop", true],
	["canvas", "Canvas", false],
];

describe("phoneChrome", () => {
	test("every tool keeps Done, and only canceling tools show Cancel", () => {
		for (const [tool, title, cancels] of TOOLS) {
			assert.deepEqual(
				phoneChrome({ ...emptyPhone, tool }),
				{
					activePanel: tool,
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
		assert.equal(chrome.activePanel, "pen");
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
				activePanel: "text",
				actions: { title: "Text", done: "deselect" },
			},
		);
		assert.deepEqual(
			phoneChrome({ ...emptyPhone, stylingTool: "shape", layerName: "Shape" }),
			{
				activePanel: "shape",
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
				activePanel: "redact",
				actions: { title: "Redact", done: "deselect" },
			},
		);
	});

	test("another selected layer takes its name, with no Cancel", () => {
		assert.deepEqual(phoneChrome({ ...emptyPhone, layerName: "Sticker" }), {
			activePanel: "layer",
			actions: { title: "Sticker", done: "deselect" },
		});
	});

	test("nothing open or selected is idle with no actions", () => {
		assert.deepEqual(phoneChrome(emptyPhone), {
			activePanel: "idle",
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
					activePanel: tool,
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
			activePanel: "layer",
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
			{ activePanel: "select", actions: { title: "Select" } },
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
				activePanel: "layer",
				actions: { title: "Sticker", done: "deselect" },
			},
		);
	});

	test("with no tool and no selection, wide chrome is idle", () => {
		assert.deepEqual(wideChrome(emptyWide), {
			activePanel: "idle",
			actions: null,
		});
	});
});

describe("toolbarEntries", () => {
	test("gives each button its spec's or the editor's own label and key", () => {
		const entries = toolbarEntries(BUILT_IN_TOOLBAR);
		assert.deepEqual(
			entries.map((entry) => [entry.id, entry.label, entry.key]),
			[
				["select", "Select", "V"],
				["crop", "Crop", "C"],
				["pen", "Pen", "D"],
				["shape", "Shape", "S"],
				["text", "Text", "T"],
				["focus", "Focus", "O"],
				["eraser", "Eraser", "X"],
				["redact", "Redact", "R"],
				["find", "Find", "F"],
				["fill", "Heal", "J"],
				["cut", "Cut", "B"],
				["removeBg", "Remove BG", "G"],
				["adjust", "Adjust", "E"],
				["sticker", "Sticker", "A"],
				["kits", "Kits", "K"],
				["photo", "Add photo", "P"],
			],
		);
	});

	test("a tool with a target waits for an image", () => {
		const waiting = toolbarEntries(BUILT_IN_TOOLBAR)
			.filter((entry) => entry.needsImage)
			.map((entry) => entry.id);
		assert.deepEqual(waiting, ["find", "fill", "cut", "removeBg", "adjust"]);
	});

	test("every group's first tool is in the toolbar", () => {
		for (const id of BUILT_IN_TOOL_GROUPS) {
			assert.ok(BUILT_IN_TOOLBAR.includes(id), id);
		}
		assert.equal(BUILT_IN_TOOL_GROUPS[0], BUILT_IN_TOOLBAR[0]);
	});

	test("the sections hold every tool once under crisp mobile intent labels", () => {
		assert.deepEqual(
			BUILT_IN_TOOL_SECTIONS.map(({ title }) => title),
			["Mark up", "Privacy", "Cut & Heal", "Tune"],
		);
		const ids = BUILT_IN_TOOL_SECTIONS.flatMap(({ tools }) => tools);
		assert.deepEqual(
			[...ids].sort(),
			[...Object.keys(BUILT_IN_SPECS), "photo", "kits"].sort(),
		);
	});

	test("phoneDockSections drops Select and Eraser, surfaces Find and Remove BG, and filters empty tabs without an image", () => {
		const rawSections = BUILT_IN_TOOL_SECTIONS.map((section) => ({
			title: section.title,
			tools: toolbarEntries(section.tools),
		}));

		const withImage = phoneDockSections(rawSections, true);
		assert.deepEqual(
			withImage.map((section) => [
				section.title,
				section.tools.map((entry) => entry.id),
			]),
			[
				["Mark up", ["pen", "shape", "text", "focus", "sticker", "kits"]],
				["Privacy", ["redact", "find"]],
				["Cut & Heal", ["cut", "removeBg", "fill"]],
				["Tune", ["crop", "canvas", "adjust", "photo"]],
			],
		);

		const withoutImage = phoneDockSections(rawSections, false);
		assert.deepEqual(
			withoutImage.map((section) => [
				section.title,
				section.tools.map((entry) => entry.id),
			]),
			[
				["Mark up", ["pen", "shape", "text", "focus", "sticker", "kits"]],
				["Privacy", ["redact"]],
				["Tune", ["crop", "canvas", "photo"]],
			],
		);
	});

	test("the wide All tools card leaves out the phone's Canvas, which has no key", () => {
		const sections = wideToolSections(
			BUILT_IN_TOOL_SECTIONS.map((section) => ({
				title: section.title,
				tools: toolbarEntries(section.tools),
			})),
		);
		assert.deepEqual(
			sections.map((section) => section.tools.map((entry) => entry.id)),
			[
				["pen", "shape", "text", "focus", "eraser", "sticker", "kits"],
				["redact", "find"],
				["cut", "removeBg", "fill"],
				["crop", "adjust", "photo", "select"],
			],
		);
		assert.ok(!BUILT_IN_TOOLBAR.includes("canvas"));
		assert.equal(BUILT_IN_SPECS.canvas.key, undefined);
	});

	test("phoneDockSections overlays live variant metadata from entriesById", () => {
		const rawSections = BUILT_IN_TOOL_SECTIONS.map((section) => ({
			title: section.title,
			tools: toolbarEntries(section.tools),
		}));
		const penEntry = toolbarEntries(["pen"])[0];
		const enrichedPen: ToolEntry = {
			...penEntry,
			label: "Highlighter",
			activeVariant: "marker",
		};
		const resolved = phoneDockSections(
			rawSections,
			true,
			new Map([["pen", enrichedPen]]),
		);
		assert.equal(resolved[0].tools[0].label, "Highlighter");
		assert.equal(resolved[0].tools[0].activeVariant, "marker");
	});

	test("phoneDockTabMode uses fixed segments up to 4 sections and auto-upgrades to scrollable pills above 4", () => {
		assert.equal(phoneDockTabMode(0), "segmented");
		assert.equal(phoneDockTabMode(3), "segmented");
		assert.equal(phoneDockTabMode(4), "segmented");
		assert.equal(phoneDockTabMode(5), "scrollable");
		assert.equal(phoneDockTabMode(8), "scrollable");
	});

	test("resolvePhoneDockTab persists the selected tab and resets to Mark up when a tab becomes empty", () => {
		const rawSections = BUILT_IN_TOOL_SECTIONS.map((section) => ({
			title: section.title,
			tools: toolbarEntries(section.tools),
		}));
		const withImage = phoneDockSections(rawSections, true);
		const withoutImage = phoneDockSections(rawSections, false);

		assert.equal(resolvePhoneDockTab(withImage, null), "Mark up");
		assert.equal(resolvePhoneDockTab(withImage, "Privacy"), "Privacy");
		assert.equal(resolvePhoneDockTab(withImage, "Cut & Heal"), "Cut & Heal");
		assert.equal(resolvePhoneDockTab(withoutImage, "Cut & Heal"), "Mark up");
		assert.equal(resolvePhoneDockTab(withoutImage, "Tune"), "Tune");
		assert.equal(resolvePhoneDockTab([], "Mark up"), null);
	});

	test("isSpotlightTool spotlights only Find and Remove BG", () => {
		assert.equal(isSpotlightTool("find"), true);
		assert.equal(isSpotlightTool("removeBg"), true);
		assert.equal(isSpotlightTool("pen"), false);
		assert.equal(isSpotlightTool("cut"), false);
		assert.equal(isSpotlightTool("redact"), false);
	});

	test("filters out tools that are unavailable", () => {
		assert.deepEqual(
			toolbarEntries(["fill", "photo"], (id) => id !== "fill"),
			[
				{
					id: "photo",
					label: "Add photo",
					icon: "ion:image-outline",
					key: "P",
					shortcut: "Add a photo",
					needsImage: false,
				},
			],
		);
	});

	test("supports optional variants on tool entries", () => {
		const entries = toolbarEntries(["pen", "shape", "cut"]);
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
		layerActionsFor(layer, BUILT_IN_TOOLBAR);

	test("a photo can be cropped, redacted, found in, filled, cut, have its background removed, and adjusted", () => {
		const photo = createImageLayer(canvas, "photo.jpg", 100, 100, true);
		assert.deepEqual(actions(photo), [
			"crop",
			"redact",
			"find",
			"fill",
			"cut",
			"removeBg",
			"adjust",
		]);
		assert.deepEqual(actions({ ...photo, hidden: true }), ["adjust"]);
		assert.equal(actions({ ...photo, hidden: true }).includes("crop"), false);
		assert.equal(actions({ ...photo, locked: true }).includes("crop"), false);
		assert.equal(actions({ ...photo, opaque: false }).includes("fill"), false);
	});

	test("a cropped photo leaves out cut and remove background but keeps crop, fill, and find", () => {
		const photo = createImageLayer(canvas, "photo.jpg", 100, 100, true);
		const cropped = {
			...photo,
			crop: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 },
		};
		assert.deepEqual(actions(cropped), [
			"crop",
			"redact",
			"find",
			"fill",
			"adjust",
		]);
	});

	test("wide windows skip image layer actions because the rail and Properties own them", () => {
		const photo = createImageLayer(canvas, "photo.jpg", 100, 100, true);
		assert.deepEqual(wideLayerActionsFor(photo, BUILT_IN_TOOLBAR), []);
	});

	test("wide windows still offer drawing layer actions because they scope to the selected mark", () => {
		const drawing = createDrawingLayer({
			type: "pen",
			color: "#FF3B30",
			width: 10,
			points: [0, 0, 10, 10],
		});
		assert.deepEqual(wideLayerActionsFor(drawing, BUILT_IN_TOOLBAR), [
			"pen",
			"eraser",
		]);
	});

	test("filters out tools that are unavailable on this device", () => {
		const photo = createImageLayer(canvas, "photo.jpg", 100, 100, true);
		assert.deepEqual(
			layerActionsFor(photo, BUILT_IN_TOOLBAR, (id) => id !== "removeBg"),
			["crop", "redact", "find", "fill", "cut", "adjust"],
		);
	});

	test("a sticker only offers adjust", () => {
		const sticker = createImageLayer(canvas, "sticker.png", 100, 100, false);
		sticker.sticker = true;
		assert.deepEqual(actions(sticker), ["adjust"]);
		assert.equal(actions(sticker).includes("crop"), false);
	});

	test("a Cut cutout does not offer crop", () => {
		const photo = createImageLayer(canvas, "photo.jpg", 100, 100, true);
		const masked = { ...photo, mask: "file://mask.png" };
		const stroked = {
			...photo,
			maskStrokes: [{ type: "pen" as const, width: 4, points: [0, 0, 10, 10] }],
		};
		assert.equal(actions(masked).includes("crop"), false);
		assert.equal(actions(stroked).includes("crop"), false);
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
		assert.deepEqual(layerActionsFor(photo, ["adjust", "redact"]), [
			"adjust",
			"redact",
		]);
	});
});

describe("tool specs", () => {
	const canvas = { width: 100, height: 100 };
	const effect = { type: "solid", color: "#000000" } as const;

	test("stylingToolFor maps shape, redaction, and text to their closed-tool phone dock", () => {
		assert.equal(stylingToolFor(undefined), null);
		assert.equal(
			stylingToolFor(
				createShapeLayer(
					"rectangle",
					{ x: 0, y: 0, rotation: 0, width: 40, height: 20 },
					{ color: "#FF3B30", strokeWidth: 4 },
				),
			),
			"shape",
		);
		assert.equal(
			stylingToolFor(
				createRedactionBox({ x: 0, y: 0, width: 40, height: 20 }, effect),
			),
			"redact",
		);
		assert.equal(stylingToolFor(createTextLayer(canvas, "Hello")), "text");
		assert.equal(
			stylingToolFor(createImageLayer(canvas, "photo.jpg", 100, 100, true)),
			null,
		);
		assert.equal(
			stylingToolFor(
				createDrawingLayer({
					type: "pen",
					color: "#FF3B30",
					width: 10,
					points: [0, 0, 10, 10],
				}),
			),
			null,
		);
	});

	test("the tools with no Cancel keep their steps apart, per mark or per swipe", () => {
		const kept = Object.entries(BUILT_IN_SPECS).flatMap(([id, spec]) =>
			spec.undoSteps ? [[id, spec.undoSteps]] : [],
		);
		assert.deepEqual(Object.fromEntries(kept), {
			select: "each",
			pen: "marks",
			eraser: "each",
			shape: "marks",
			focus: "marks",
			redact: "marks",
			fill: "each",
			canvas: "each",
		});
	});

	const toolsWith = (flag: keyof ToolSpec) =>
		Object.entries(BUILT_IN_SPECS)
			.flatMap(([id, spec]) => (spec[flag] ? [id] : []))
			.sort();

	test("only Cut and Find drop their work on any close but Done", () => {
		assert.deepEqual(toolsWith("dropsWork"), ["cut", "find"]);
	});

	test("Escape cancels Crop, Cut, and Find, and keeps any other tool's work", () => {
		assert.deepEqual(toolsWith("escapeCancels"), ["crop", "cut", "find"]);
	});

	test("the drawing tools let go of the selection as they open and on Done", () => {
		assert.deepEqual(toolsWith("startsUnselected"), [
			"canvas",
			"eraser",
			"pen",
		]);
		assert.deepEqual(toolsWith("deselectsOnDone"), [
			"eraser",
			"find",
			"focus",
			"pen",
			"redact",
			"shape",
		]);
	});

	test("Find, Cut, Crop, and Adjust take the wide inspector's top", () => {
		assert.deepEqual(toolsWith("rightPanel"), [
			"adjust",
			"crop",
			"cut",
			"find",
		]);
	});
});

describe("phoneHeaderMeta", () => {
	test("shows document dimensions at fit and zoom percent when zoomed", () => {
		assert.equal(
			phoneHeaderMeta({ width: 1200, height: 900 }, null),
			"1200 × 900",
		);
		assert.equal(phoneHeaderMeta({ width: 1200, height: 900 }, 150), "150%");
		assert.equal(phoneHeaderMeta({ width: 4032, height: 3024 }, 50), "50%");
	});
});

describe("shouldShowPhonePastePill", () => {
	const idleWithClipboard: PhonePastePillInput = {
		wide: false,
		zen: false,
		canPaste: true,
		hasSelection: false,
		toolOpen: false,
		draftOpen: false,
		showingOriginal: false,
		eyedropperOpen: false,
		sheetOpen: false,
		kitsOpen: false,
		shortcutsOpen: false,
	};

	test("shows only when idle on a phone with layers on the clipboard", () => {
		assert.equal(shouldShowPhonePastePill(idleWithClipboard), true);
	});

	test.each([
		["wide layout", { wide: true }],
		["Zen mode", { zen: true }],
		["empty clipboard", { canPaste: false }],
		["selected layer", { hasSelection: true }],
		["active tool", { toolOpen: true }],
		["text/crop draft", { draftOpen: true }],
		["hold-to-compare Original", { showingOriginal: true }],
		["eyedropper", { eyedropperOpen: true }],
		["open sheet (Layers / All tools)", { sheetOpen: true }],
		["Kits sheet", { kitsOpen: true }],
		["Shortcuts overlay", { shortcutsOpen: true }],
	] as const)("hides during %s", (_label, override) => {
		assert.equal(
			shouldShowPhonePastePill({ ...idleWithClipboard, ...override }),
			false,
		);
	});
});
