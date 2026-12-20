import type { CanvasTool } from "../../canvas/input/canvasTool";
import { type Size, shortSide } from "../../document/geometry";
import type { CutStroke } from "../../layers/image/image";

// Picks the subject under a tap, or paints the cut by hand: adding what
// it removed, or subtracting what it kept.
export type CutTool = "tap" | "add" | "subtract";
export type CutBrushTool = Exclude<CutTool, "tap">;
export type CutTapMode = "add" | "subtract";

export type CutSettings = {
	tool: CutTool;
	// Indexes into `CUT_BRUSH_SIZES`; each brush keeps its own.
	addSize: number;
	subtractSize: number;
	// Whether both brushes' edges fade, like a found mask's.
	soft: boolean;
	tapMode: CutTapMode;
};

export const defaultCutSettings: CutSettings = {
	tool: "tap",
	addSize: 2,
	subtractSize: 2,
	soft: true,
	tapMode: "add",
};

// Brush widths as a share of the canvas's shorter side, like the other
// tools' sizes. Finer than Redact's: they follow an edge, not cover a line.
export const CUT_BRUSH_SIZES = [0.008, 0.016, 0.03, 0.05, 0.08];

// A soft brush's feather, as a share of its width: its edge fades over about
// half its width, and its middle stays solid.
const SOFT_FEATHER = 1 / 6;

const TOOLS: CutTool[] = ["tap", "add", "subtract"];

// What Cut out, before it became Cut, called its sub-tools and their sizes.
const LEGACY_TOOLS: Record<string, CutTool> = {
	pick: "tap",
	keep: "add",
	erase: "subtract",
};
const LEGACY_SIZES = {
	addSize: "keepSize",
	subtractSize: "eraseSize",
} as const;

/** Schema-safe parser for persisted Cut settings (including legacy "Cut out" names). */
export function parseCutSettings(saved: unknown): CutSettings {
	if (typeof saved !== "object" || saved === null) {
		return defaultCutSettings;
	}
	const fields = saved as Record<string, unknown>;
	const indexOf = (key: "addSize" | "subtractSize") => {
		const index = fields[key] ?? fields[LEGACY_SIZES[key]];
		return typeof index === "number" &&
			Number.isInteger(index) &&
			index >= 0 &&
			index < CUT_BRUSH_SIZES.length
			? index
			: defaultCutSettings[key];
	};
	return {
		tool:
			TOOLS.find((tool) => tool === fields.tool) ??
			(typeof fields.tool === "string"
				? LEGACY_TOOLS[fields.tool]
				: undefined) ??
			"tap",
		addSize: indexOf("addSize"),
		subtractSize: indexOf("subtractSize"),
		soft:
			typeof fields.soft === "boolean" ? fields.soft : defaultCutSettings.soft,
		tapMode: fields.tapMode === "subtract" ? "subtract" : "add",
	};
}

export function isCutBrush(tool: CutTool): tool is CutBrushTool {
	return tool !== "tap";
}

const SIZE_KEYS = { add: "addSize", subtract: "subtractSize" } as const;

/**
 * Index into `CUT_BRUSH_SIZES` for `tool` (null for Tap). Takes the resolved
 * tool rather than `settings.tool` since Tap may fall back to Subtract (`cutToolInUse`).
 */
export function cutSizeIndex(settings: CutSettings, tool: CutBrushTool): number;
export function cutSizeIndex(
	settings: CutSettings,
	tool: CutTool,
): number | null;
export function cutSizeIndex(
	settings: CutSettings,
	tool: CutTool,
): number | null {
	return isCutBrush(tool) ? settings[SIZE_KEYS[tool]] : null;
}

export function withCutSize(
	settings: CutSettings,
	tool: CutTool,
	index: number,
): CutSettings {
	return isCutBrush(tool)
		? { ...settings, [SIZE_KEYS[tool]]: index }
		: settings;
}

export function stepCutSize(
	settings: CutSettings,
	tool: CutTool,
	step: 1 | -1,
): CutSettings {
	const index = cutSizeIndex(settings, tool);
	if (index === null) return settings;
	const next = Math.min(CUT_BRUSH_SIZES.length - 1, Math.max(0, index + step));
	if (next === index) return settings;
	return withCutSize(settings, tool, next);
}

/**
 * The tool in use: Tap needs this device to find subjects, so without it,
 * Subtract takes its place.
 */
export function cutToolInUse(settings: CutSettings, canPick: boolean): CutTool {
	return settings.tool === "tap" && !canPick ? "subtract" : settings.tool;
}

export function cutBrush(
	settings: CutSettings,
	tool: CutTool,
	size: Size,
): Omit<CutStroke, "points"> | null {
	if (!isCutBrush(tool)) return null;
	const width = CUT_BRUSH_SIZES[cutSizeIndex(settings, tool)] * shortSide(size);
	return {
		type: tool === "add" ? "pen" : "eraser",
		width,
		...(settings.soft ? { feather: width * SOFT_FEATHER } : {}),
	};
}

export function cutCanvasTool(
	layerId: string,
	settings: CutSettings,
	tool: CutTool,
	size: Size,
): CanvasTool {
	const brush = cutBrush(settings, tool, size);
	return brush
		? { type: "cutBrush", layerId, brush }
		: { type: "pickSubject", layerId };
}
