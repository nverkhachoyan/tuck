// Plain TypeScript so phone and wide chrome decisions can be tested in Node.

import {
	isOwnTool,
	TOOLS,
	type ToolEntry,
	type ToolSection,
} from "../controls/toolList";
import type { Size } from "../document/geometry";
import type { Layer } from "../layers/layer";
import { TOOL_KEYS } from "../shortcuts";
import {
	BUILT_IN_SPECS,
	type BuiltInToolbarItem,
	isToolId,
	type ToolId,
} from "../tools/toolSpecs";

export function toolbarEntries(
	toolbar: readonly BuiltInToolbarItem[],
	isAvailable?: (id: ToolId) => boolean,
): ToolEntry[] {
	return toolbar
		.filter((id) =>
			isOwnTool(id) ? true : isAvailable ? isAvailable(id) : true,
		)
		.map((id) => {
			if (isOwnTool(id)) {
				return { id, ...TOOLS[id], key: TOOL_KEYS[id], needsImage: false };
			}
			const { label, icon, key, shortcut, target } = BUILT_IN_SPECS[id];
			return { id, label, icon, key, shortcut, needsImage: target !== "none" };
		});
}

const PHONE_FIXED_TAB_LIMIT = 4;

/** Highlighted with a subtle tonal tile fill (`colors.selectedFill`) in the phone dock, wide rail, and options bar. */
export function isSpotlightTool(id: string): boolean {
	return id === "find" || id === "removeBg";
}

/**
 * Resolves the phone idle dock's category tabs from the single-source tool
 * sections: drops redundant idle `select` (tapping canvas selects layers) and
 * `eraser` (which lives beside the pens in `DrawingDock` on phones), omits
 * image-dependent tools when `!hasImage`, drops sections that become empty,
 * and overlays live variant metadata from `entriesById` when provided.
 */
export function phoneDockSections(
	sections: readonly ToolSection[],
	hasImage: boolean,
	entriesById?: ReadonlyMap<string, ToolEntry>,
): ToolSection[] {
	return sections.flatMap(({ title, tools }) => {
		const shown = tools
			.filter(
				(entry) =>
					entry.id !== "select" &&
					entry.id !== "eraser" &&
					(!entry.needsImage || hasImage),
			)
			.map((entry) => entriesById?.get(entry.id) ?? entry);
		return shown.length > 0 ? [{ title, tools: shown }] : [];
	});
}

/** The All tools card's sections, without the tools only a phone has. */
export function wideToolSections(
	sections: readonly ToolSection[],
): ToolSection[] {
	return sections.map(({ title, tools }) => ({
		title,
		tools: tools.filter(
			({ id }) => !(isToolId(id) && BUILT_IN_SPECS[id].phoneOnly),
		),
	}));
}

/** Fixed segmented tabs up to 4 sections; auto-upgrades to scrollable pills + All Tools sheet above 4. */
export function phoneDockTabMode(
	sectionCount: number,
): "segmented" | "scrollable" {
	return sectionCount > PHONE_FIXED_TAB_LIMIT ? "scrollable" : "segmented";
}

/** Keeps the session's last-selected idle tab while still visible; otherwise resets to the first tab (`Mark up`). */
export function resolvePhoneDockTab(
	sections: readonly ToolSection[],
	preferredTitle: string | null,
): string | null {
	if (sections.length === 0) return null;
	if (
		preferredTitle !== null &&
		sections.some((section) => section.title === preferredTitle)
	) {
		return preferredTitle;
	}
	return sections[0].title;
}

/** Narrow-numeral subtitle for the phone header: zoom when zoomed, else dimensions. */
export function phoneHeaderMeta(
	documentSize: Size,
	zoomPercent: number | null,
): string {
	return zoomPercent !== null
		? `${zoomPercent}%`
		: `${documentSize.width} × ${documentSize.height}`;
}

export type PhonePastePillInput = {
	wide: boolean;
	zen: boolean;
	canPaste: boolean;
	hasSelection: boolean;
	toolOpen: boolean;
	draftOpen: boolean;
	showingOriginal: boolean;
	eyedropperOpen: boolean;
	sheetOpen: boolean;
	kitsOpen: boolean;
	shortcutsOpen: boolean;
};

/**
 * Single source of truth for the phone's idle floating Paste pill above the
 * dock. Shows only when idle with layers on the clipboard and no active tool,
 * draft, sheet, hold-to-compare, or wide/Zen layout covering or competing with
 * the canvas.
 */
export function shouldShowPhonePastePill({
	wide,
	zen,
	canPaste,
	hasSelection,
	toolOpen,
	draftOpen,
	showingOriginal,
	eyedropperOpen,
	sheetOpen,
	kitsOpen,
	shortcutsOpen,
}: PhonePastePillInput): boolean {
	return (
		!wide &&
		!zen &&
		canPaste &&
		!hasSelection &&
		!toolOpen &&
		!draftOpen &&
		!showingOriginal &&
		!eyedropperOpen &&
		!sheetOpen &&
		!kitsOpen &&
		!shortcutsOpen
	);
}

export function layerActionsFor(
	layer: Layer,
	toolbar: readonly BuiltInToolbarItem[],
	isAvailable?: (id: ToolId) => boolean,
): ToolId[] {
	const hasRemoveBg = toolbar.includes("removeBg");
	return toolbar
		.flatMap((id): readonly ToolId[] => {
			if (!isToolId(id)) return [];
			// Keep Remove BG beside Cut when a custom toolbar omits it.
			return id === "cut" && !hasRemoveBg ? ["cut", "removeBg"] : [id];
		})
		.filter((id) => BUILT_IN_SPECS[id].actsOn(layer))
		.filter((id) => (isAvailable ? isAvailable(id) : true));
}

// On a wide window, an image's tools live in the rail and Properties panel.
// A drawing's tools stay in the options bar because opening them from the
// selected mark scopes them to that mark rather than the whole canvas.
export function wideLayerActionsFor(
	layer: Layer,
	toolbar: readonly BuiltInToolbarItem[],
	isAvailable?: (id: ToolId) => boolean,
): ToolId[] {
	if (layer.type === "image") return [];
	return layerActionsFor(layer, toolbar, isAvailable);
}

export type ActiveChromePanel = ToolId | "layer" | "idle";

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
	activePanel: ActiveChromePanel;
	actions: ChromeActions | null;
};

type ToolDoneOverride = {
	// Null leaves Done out; undefined keeps its usual label.
	toolDoneLabel?: string | null;
	toolDoneVariant?: "primary" | "secondary";
};

export type PhoneChromeInput = ToolDoneOverride & {
	tool: ToolId | null;
	// Tool that styles the selected layer in place in the phone dock while closed.
	stylingTool: ToolId | null;
	layerName: string | null;
};

export type WideChromeInput = ToolDoneOverride & {
	tool: ToolId | null;
	// True when `tool` is the default Select tool armed in place of idle.
	isDefaultSelectTool?: boolean;
	layerName: string | null;
};

/**
 * Resolves the phone dock's panel, title, and Cancel/Done actions.
 * Priority: open tool > layer styled in place > bare layer selection > idle.
 * Every open tool keeps Done unless it suppresses it with `null`.
 */
export function phoneChrome({
	tool,
	stylingTool,
	layerName,
	toolDoneLabel,
	toolDoneVariant,
}: PhoneChromeInput): ActiveChrome {
	if (tool) {
		const spec = BUILT_IN_SPECS[tool];
		const cancels = spec.cancels === true;
		return {
			activePanel: tool,
			actions: {
				title: spec.label,
				...(cancels ? { cancel: "tool" as const } : {}),
				done: toolDoneLabel !== null ? "tool" : undefined,
				doneLabel: toolDoneLabel ?? undefined,
				...(toolDoneVariant ? { doneVariant: toolDoneVariant } : {}),
			},
		};
	}
	if (stylingTool) {
		return {
			activePanel: stylingTool,
			actions: {
				title: BUILT_IN_SPECS[stylingTool].label,
				done: "deselect",
			},
		};
	}
	if (layerName !== null) {
		return {
			activePanel: "layer",
			actions: { title: layerName, done: "deselect" },
		};
	}
	return { activePanel: "idle", actions: null };
}

/**
 * Resolves the wide options bar's panel, title, and Cancel/Done actions.
 * Priority: active tool > selected layer > default Select tool > idle.
 * Properties styles the selection on wide windows, and only canceling tools
 * show Done (non-canceling tools commit each edit straight to the document).
 */
export function wideChrome({
	tool,
	isDefaultSelectTool = false,
	layerName,
	toolDoneLabel,
	toolDoneVariant,
}: WideChromeInput): ActiveChrome {
	if (tool && !isDefaultSelectTool) {
		const spec = BUILT_IN_SPECS[tool];
		const cancels = spec.cancels === true;
		return {
			activePanel: tool,
			actions: {
				title: spec.label,
				...(cancels ? { cancel: "tool" as const } : {}),
				done: cancels && toolDoneLabel !== null ? "tool" : undefined,
				doneLabel: toolDoneLabel ?? undefined,
				...(toolDoneVariant ? { doneVariant: toolDoneVariant } : {}),
			},
		};
	}
	if (layerName !== null) {
		return {
			activePanel: "layer",
			actions: { title: layerName, done: "deselect" },
		};
	}
	if (tool) {
		return {
			activePanel: tool,
			actions: { title: BUILT_IN_SPECS[tool].label },
		};
	}
	return { activePanel: "idle", actions: null };
}
