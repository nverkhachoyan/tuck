// Plain TypeScript so phone and wide chrome decisions can be tested in Node.

import type { Layer } from "../layers/layer.ts";
import { isOwnTool, TOOLS, type ToolEntry } from "../shell/toolList.ts";
import { TOOL_KEYS } from "../shortcuts.ts";
import type { ToolId, ToolSpecs } from "../tools/toolSpec.ts";

export function toolbarEntries(
	specs: ToolSpecs,
	toolbar: readonly string[],
	isAvailable?: (id: ToolId) => boolean,
): ToolEntry[] {
	return toolbar
		.filter((id) => (isAvailable ? isAvailable(id) : true))
		.map((id) => {
			if (isOwnTool(id)) {
				return { id, ...TOOLS[id], key: TOOL_KEYS[id], needsImage: false };
			}
			const { label, icon, key, shortcut, target } = specs[id];
			return { id, label, icon, key, shortcut, needsImage: target !== "none" };
		});
}

export function layerActionsFor(
	layer: Layer,
	specs: ToolSpecs,
	toolbar: readonly string[],
	isAvailable?: (id: ToolId) => boolean,
): ToolId[] {
	return toolbar
		.flatMap((id) => [id, ...(specs[id]?.grouped ?? [])])
		.filter((id) => specs[id]?.actsOn(layer))
		.filter((id) => (isAvailable ? isAvailable(id) : true));
}

export type DockPanel = ToolId | "layer" | "idle";

type ChromeDone = "tool" | "deselect";

type ChromeActions = {
	title: string;
	// Absent when there's nothing to take back.
	cancel?: "tool";
	done?: ChromeDone;
	doneLabel?: string;
	doneVariant?: "primary" | "secondary";
};

type ModeChrome = {
	panel: DockPanel;
	actions: ChromeActions | null;
	// In the wide header's context bar, in place of the project's title.
	inBar: boolean;
};

export type ModeChromeInput = {
	specs: ToolSpecs;
	tool: ToolId | null;
	// Whether `tool` is the resting tool, armed whenever nothing else is.
	resting?: boolean;
	// On a phone, edits the selected layer in place: its panel shows with no tool open.
	stylingTool: ToolId | null;
	layerName: string | null;
	// Null leaves Done out; undefined keeps its usual label.
	toolDoneLabel?: string | null;
	toolDoneVariant?: "primary" | "secondary";
	wide: boolean;
};

// Resolves panel, title, and Cancel/Done once for both the dock and wide bar;
// an open tool takes precedence over a styling tool or bare layer selection,
// and the resting tool gives way to them. On a wide window Properties styles the
// selection, and only a tool that cancels has Done: any other's work is already
// in the document.
export function modeChrome({
	specs,
	tool,
	resting = false,
	stylingTool,
	layerName,
	toolDoneLabel,
	toolDoneVariant,
	wide,
}: ModeChromeInput): ModeChrome {
	const chrome = (
		panel: DockPanel,
		actions: ChromeActions | null,
	): ModeChrome => ({ panel, actions, inBar: wide && panel !== "idle" });

	if (tool && !resting) {
		const cancels = specs[tool]?.cancels === true;
		const hasDone = toolDoneLabel !== null && (cancels || !wide);
		return chrome(tool, {
			title: specs[tool]?.label ?? tool,
			...(cancels ? { cancel: "tool" as const } : {}),
			done: hasDone ? "tool" : undefined,
			doneLabel: toolDoneLabel ?? undefined,
			...(toolDoneVariant ? { doneVariant: toolDoneVariant } : {}),
		});
	}
	if (stylingTool && !wide) {
		return chrome(stylingTool, {
			title: specs[stylingTool]?.label ?? stylingTool,
			done: "deselect",
		});
	}
	if (layerName !== null) {
		return chrome("layer", { title: layerName, done: "deselect" });
	}
	if (tool) {
		return chrome(tool, { title: specs[tool]?.label ?? tool });
	}
	return chrome("idle", null);
}
