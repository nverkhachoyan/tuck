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

// On a phone, tools marked `railOnly` live in the All Tools sheet instead of
// the dock's rows — unless there are no tool sections to find them in.
export function phoneDockEntries(
	entries: readonly ToolEntry[],
	specs: ToolSpecs,
	hasSections: boolean,
): readonly ToolEntry[] {
	if (!hasSections) return entries;
	return entries.filter(({ id }) => !specs[id]?.railOnly);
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

// On a wide window, an image's tools live in the rail and Properties panel.
// A drawing's tools stay in the options bar because opening them from the
// selected mark scopes them to that mark rather than the whole canvas.
export function wideLayerActionsFor(
	layer: Layer,
	specs: ToolSpecs,
	toolbar: readonly string[],
	isAvailable?: (id: ToolId) => boolean,
): ToolId[] {
	if (layer.type === "image") return [];
	return layerActionsFor(layer, specs, toolbar, isAvailable);
}

export type ActivePanel = ToolId | "layer" | "idle";

type ChromeDone = "tool" | "deselect";

type ChromeActions = {
	title: string;
	// Absent when there's nothing to take back.
	cancel?: "tool";
	done?: ChromeDone;
	doneLabel?: string;
	doneVariant?: "primary" | "secondary";
};

type ActiveChrome = {
	panel: ActivePanel;
	actions: ChromeActions | null;
};

type ToolDoneOverride = {
	// Null leaves Done out; undefined keeps its usual label.
	toolDoneLabel?: string | null;
	toolDoneVariant?: "primary" | "secondary";
};

export type PhoneChromeInput = ToolDoneOverride & {
	specs: ToolSpecs;
	tool: ToolId | null;
	// Tool that styles the selected layer in place in the phone dock while closed.
	stylingTool: ToolId | null;
	layerName: string | null;
};

export type WideChromeInput = ToolDoneOverride & {
	specs: ToolSpecs;
	tool: ToolId | null;
	// True when `tool` is the default Select tool armed at rest.
	isDefaultSelectTool?: boolean;
	layerName: string | null;
};

/**
 * Resolves the phone dock's panel, title, and Cancel/Done actions.
 * Priority: open tool > layer styled in place > bare layer selection > idle.
 * Every open tool keeps Done unless it suppresses it with `null`.
 */
export function phoneChrome({
	specs,
	tool,
	stylingTool,
	layerName,
	toolDoneLabel,
	toolDoneVariant,
}: PhoneChromeInput): ActiveChrome {
	if (tool) {
		const cancels = specs[tool]?.cancels === true;
		return {
			panel: tool,
			actions: {
				title: specs[tool]?.label ?? tool,
				...(cancels ? { cancel: "tool" as const } : {}),
				done: toolDoneLabel !== null ? "tool" : undefined,
				doneLabel: toolDoneLabel ?? undefined,
				...(toolDoneVariant ? { doneVariant: toolDoneVariant } : {}),
			},
		};
	}
	if (stylingTool) {
		return {
			panel: stylingTool,
			actions: {
				title: specs[stylingTool]?.label ?? stylingTool,
				done: "deselect",
			},
		};
	}
	if (layerName !== null) {
		return {
			panel: "layer",
			actions: { title: layerName, done: "deselect" },
		};
	}
	return { panel: "idle", actions: null };
}

/**
 * Resolves the wide options bar's panel, title, and Cancel/Done actions.
 * Priority: active tool > selected layer > default Select tool > idle.
 * Properties styles the selection on wide windows, and only canceling tools
 * show Done (non-canceling tools commit each edit straight to the document).
 */
export function wideChrome({
	specs,
	tool,
	isDefaultSelectTool = false,
	layerName,
	toolDoneLabel,
	toolDoneVariant,
}: WideChromeInput): ActiveChrome {
	if (tool && !isDefaultSelectTool) {
		const cancels = specs[tool]?.cancels === true;
		return {
			panel: tool,
			actions: {
				title: specs[tool]?.label ?? tool,
				...(cancels ? { cancel: "tool" as const } : {}),
				done: cancels && toolDoneLabel !== null ? "tool" : undefined,
				doneLabel: toolDoneLabel ?? undefined,
				...(toolDoneVariant ? { doneVariant: toolDoneVariant } : {}),
			},
		};
	}
	if (layerName !== null) {
		return {
			panel: "layer",
			actions: { title: layerName, done: "deselect" },
		};
	}
	if (tool) {
		return {
			panel: tool,
			actions: { title: specs[tool]?.label ?? tool },
		};
	}
	return { panel: "idle", actions: null };
}
