import type { OwnTool } from "../shell/toolList.ts";
import { adjustSpec } from "./adjust/adjustSpec.ts";
import { cropSpec } from "./crop/cropSpec.ts";
import { cutSpec } from "./cut/cutSpec.ts";
import { fillSpec } from "./cut/fillSpec.ts";
import { removeBgSpec } from "./cut/removeBgSpec.ts";
import { eraserSpec } from "./eraser/eraserSpec.ts";
import { findSpec } from "./find/findSpec.ts";
import { penSpec } from "./pen/penSpec.ts";
import { redactSpec } from "./redact/redactSpec.ts";
import { selectSpec } from "./select/selectSpec.ts";
import { shapeSpec } from "./shape/shapeSpec.ts";
import { stickersSpec } from "./stickers/stickersSpec.ts";
import { textSpec } from "./text/textSpec.ts";
import type { ToolId, ToolSpecs } from "./toolSpec.ts";

/** The built-in tools' specs, from their own folders, by id. */
export const BUILT_IN_SPECS: ToolSpecs = {
	select: selectSpec,
	text: textSpec,
	pen: penSpec,
	shape: shapeSpec,
	eraser: eraserSpec,
	redact: redactSpec,
	find: findSpec,
	sticker: stickersSpec,
	fill: fillSpec,
	cut: cutSpec,
	removeBg: removeBgSpec,
	crop: cropSpec,
	adjust: adjustSpec,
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
