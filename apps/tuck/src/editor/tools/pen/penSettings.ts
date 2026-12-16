import { isHexColor } from "../../../ui/color/color.ts";
import {
	alongOfSize,
	type BrushSize,
	sizeAlong,
} from "../../canvas/input/brushSizing.ts";
import type { Size } from "../../document/geometry.ts";
import {
	type DrawingLayer,
	hasEnds,
	hasOpacity,
	MIN_OPACITY,
	markStyle,
	PEN_SIZES,
	type PenBrush,
	type PenEnds,
	type PenTip,
	penBrush,
	penEnds,
	strokeEnds,
	strokeOpacity,
	tipOpacity,
} from "../../layers/drawing/drawing.ts";
import type { MarkPatch } from "../../layers/drawing/drawingEdits.ts";

export type PenTipChoice = "pen" | PenTip;
type EndsTip = "marker" | "ink";
type OpacityTip = "pen" | "ink" | "neon";
export const smoothings = ["off", "light", "strong"] as const;
export type Smoothing = (typeof smoothings)[number];
export const penLines = ["even", "tapered"] as const;
export type PenLine = (typeof penLines)[number];

export type PenSettings = {
	tip: PenTipChoice;
	colors: Record<PenTipChoice, string>;
	// Each tip's width, as a share of the canvas's shorter side.
	sizes: Record<PenTipChoice, number>;
	opacity: Record<OpacityTip, number>;
	ends: Record<EndsTip, PenEnds>;
	smoothing: Smoothing;
	// Whether the pen tip's width varies.
	line: PenLine;
};

// The size slider's ends, past the quick picks both ways.
export const PEN_SIZE_RANGE: Record<PenTipChoice, [number, number]> = {
	pen: [0.0015, 0.12],
	marker: [0.005, 0.18],
	ink: [0.005, 0.18],
	neon: [0.005, 0.18],
};

// How far behind the finger a smoothed stroke trails, in screen points.
export const SMOOTHING_PX: Record<Smoothing, number> = {
	off: 0,
	light: 4,
	strong: 12,
};

// How much `[` and `]` change the size.
const SIZE_STEP = 1.15;

export const defaultPenSettings: PenSettings = {
	tip: "pen",
	colors: {
		pen: "#FF3B30",
		marker: "#FFD60A",
		ink: "#FF3B30",
		neon: "#FF3B30",
	},
	sizes: {
		pen: PEN_SIZES.pen[1],
		marker: PEN_SIZES.marker[2],
		ink: PEN_SIZES.ink[2],
		neon: PEN_SIZES.neon[1],
	},
	opacity: { pen: 1, ink: tipOpacity("ink"), neon: 1 },
	ends: { marker: "rounded", ink: "rounded" },
	smoothing: "light",
	line: "tapered",
};

const TIPS: PenTipChoice[] = ["pen", "marker", "ink", "neon"];

const shortSide = (size: Size) => Math.min(size.width, size.height);

// Strictly < 1 so persisted shares are never mistaken for legacy integer indices.
export const MIN_SIZE_SHARE = 1e-4;
export const MAX_SIZE_SHARE = 0.99999;

// Finer than this doesn't show, and keeps saved preferences short.
const roundShare = (share: number) => Math.round(share * 1e5) / 1e5;
const roundOpacity = (opacity: number) => Math.round(opacity * 100) / 100;

function clampSize(share: number): number {
	return roundShare(Math.min(MAX_SIZE_SHARE, Math.max(MIN_SIZE_SHARE, share)));
}

function clampOpacity(opacity: number): number {
	return roundOpacity(Math.min(1, Math.max(MIN_OPACITY, opacity)));
}

export function opacityToSlider(opacity: number): number {
	return Math.min(1, Math.max(0, (opacity - MIN_OPACITY) / (1 - MIN_OPACITY)));
}

export function sliderToOpacity(along: number): number {
	return clampOpacity(
		MIN_OPACITY + Math.min(1, Math.max(0, along)) * (1 - MIN_OPACITY),
	);
}

export function sizeToSlider(tip: PenTipChoice, share: number): number {
	return alongOfSize(PEN_SIZE_RANGE[tip], share);
}

export function sliderToSize(tip: PenTipChoice, along: number): number {
	return sizeAlong(PEN_SIZE_RANGE[tip], along);
}

// The quick pick `share` is, within 1%, or -1 for a size of its own.
export function presetIndex(tip: PenTipChoice, share: number): number {
	return PEN_SIZES[tip].findIndex(
		(preset) => Math.abs(preset - share) <= preset * 0.01,
	);
}

// Reads earlier builds' settings too, where a size was a quick pick's index and
// every tip but the highlighter shared `color`.
export function parsePenSettings(saved: unknown): PenSettings {
	if (typeof saved !== "object" || saved === null) return defaultPenSettings;
	const {
		tip,
		tool,
		lastBrush,
		color,
		highlightColor,
		colors,
		sizes,
		opacity,
		ends,
		smoothing,
		line,
	} = saved as Record<string, unknown>;
	const fields = (value: unknown) =>
		(typeof value === "object" && value !== null ? value : {}) as Record<
			string,
			unknown
		>;
	const savedColors = fields(colors);
	const colorOf = (t: PenTipChoice) =>
		[savedColors[t], t === "marker" ? highlightColor : color].find(
			isHexColor,
		) ?? defaultPenSettings.colors[t];
	const savedSizes = fields(sizes);
	const sizeOf = (t: PenTipChoice) => {
		const size = savedSizes[t];
		if (typeof size !== "number" || !Number.isFinite(size) || size < 0) {
			return defaultPenSettings.sizes[t];
		}
		if (Number.isInteger(size)) {
			return size < PEN_SIZES[t].length
				? PEN_SIZES[t][size]
				: defaultPenSettings.sizes[t];
		}
		return clampSize(size);
	};
	const savedOpacity = fields(opacity);
	const opacityOf = (t: OpacityTip) => {
		const value = savedOpacity[t];
		return typeof value === "number" && Number.isFinite(value)
			? clampOpacity(value)
			: defaultPenSettings.opacity[t];
	};
	const savedEnds = fields(ends);
	const endsOf = (t: EndsTip) =>
		penEnds.find((each) => each === savedEnds[t]) ?? defaultPenSettings.ends[t];
	const chosenTip =
		TIPS.find((t) => t === tip) ??
		TIPS.find((t) => t === lastBrush) ??
		TIPS.find((t) => t === tool) ??
		"pen";
	return {
		tip: chosenTip,
		colors: {
			pen: colorOf("pen"),
			marker: colorOf("marker"),
			ink: colorOf("ink"),
			neon: colorOf("neon"),
		},
		sizes: {
			pen: sizeOf("pen"),
			marker: sizeOf("marker"),
			ink: sizeOf("ink"),
			neon: sizeOf("neon"),
		},
		opacity: {
			pen: opacityOf("pen"),
			ink: opacityOf("ink"),
			neon: opacityOf("neon"),
		},
		ends: { marker: endsOf("marker"), ink: endsOf("ink") },
		smoothing:
			smoothings.find((each) => each === smoothing) ??
			defaultPenSettings.smoothing,
		line: penLines.find((each) => each === line) ?? defaultPenSettings.line,
	};
}

export function penColor(settings: PenSettings): string {
	return settings.colors[settings.tip];
}

export function withPenColor(
	settings: PenSettings,
	color: string,
): PenSettings {
	return {
		...settings,
		colors: { ...settings.colors, [settings.tip]: color },
	};
}

export function withPenSize(settings: PenSettings, share: number): PenSettings {
	if (!Number.isFinite(share)) return settings;
	const next = clampSize(share);
	if (next === settings.sizes[settings.tip]) return settings;
	return {
		...settings,
		sizes: {
			...settings.sizes,
			[settings.tip]: next,
		},
	};
}

export function penSizePx(share: number, side: number): number {
	return Math.max(1, Math.round(share * side));
}

export function withPenSizePx(
	settings: PenSettings,
	px: number,
	side: number,
): PenSettings {
	if (!Number.isFinite(px) || side <= 0) return settings;
	return withPenSize(settings, Math.max(1, Math.round(px)) / side);
}

export function stepPenSize(settings: PenSettings, step: 1 | -1): PenSettings {
	const current = settings.sizes[settings.tip];
	const next = clampSize(
		step === 1 ? current * SIZE_STEP : current / SIZE_STEP,
	);
	if (next === current) return settings;
	return withPenSize(settings, next);
}

// Null for the highlighter, which has none.
export function penOpacity(settings: PenSettings): number | null {
	const { tip } = settings;
	return tip === "marker" ? null : settings.opacity[tip];
}

export function withPenOpacity(
	settings: PenSettings,
	opacity: number,
): PenSettings {
	const { tip } = settings;
	if (tip === "marker") return settings;
	const next = clampOpacity(opacity);
	if (next === settings.opacity[tip]) return settings;
	return {
		...settings,
		opacity: { ...settings.opacity, [tip]: next },
	};
}

// What didn't change is left alone, as a mark's exact size or opacity would be
// rounded.
export function withBrushSize(
	settings: PenSettings,
	{ share, opacity }: BrushSize,
): PenSettings {
	const sized =
		share === settings.sizes[settings.tip]
			? settings
			: withPenSize(settings, share);
	return opacity === null || opacity === penOpacity(settings)
		? sized
		: withPenOpacity(sized, opacity);
}

// Null for a tip that always ends round.
export function penEndsOf(settings: PenSettings): PenEnds | null {
	const { tip } = settings;
	return tip === "marker" || tip === "ink" ? settings.ends[tip] : null;
}

export function withPenEnds(settings: PenSettings, ends: PenEnds): PenSettings {
	const { tip } = settings;
	if (tip !== "marker" && tip !== "ink") return settings;
	return { ...settings, ends: { ...settings.ends, [tip]: ends } };
}

// Null for a tip whose line is always even.
export function penLineOf(settings: PenSettings): PenLine | null {
	return settings.tip === "pen" ? settings.line : null;
}

export function penBrushFor(settings: PenSettings, size: Size): PenBrush {
	const { tip } = settings;
	return penBrush({
		color: penColor(settings),
		width: settings.sizes[tip] * shortSide(size),
		tip: tip === "pen" ? undefined : tip,
		ends: penEndsOf(settings) ?? undefined,
		opacity: penOpacity(settings) ?? undefined,
	});
}

// The opacity is the mark's exactly, not rounded as a slider's, so strokes drawn
// into the mark match it.
export function withSelectedMark(
	settings: PenSettings,
	layer: DrawingLayer,
	size: Size,
): PenSettings {
	const style = markStyle(layer);
	if (!style) return settings;
	const tip: PenTipChoice = style.tip ?? "pen";
	const share = (style.width * layer.transform.scaleX) / shortSide(size);
	let next = withPenSize(
		withPenColor({ ...settings, tip }, style.color),
		share,
	);
	if (hasEnds(style.tip)) next = withPenEnds(next, strokeEnds(style));
	if (hasOpacity(style.tip) && tip !== "marker") {
		next = {
			...next,
			opacity: { ...next.opacity, [tip]: strokeOpacity(style) },
		};
	}
	return next;
}

export function markPatch(
	before: PenSettings,
	after: PenSettings,
	size: Size,
): MarkPatch {
	const patch: MarkPatch = {};
	if (after.tip !== before.tip) {
		patch.tip = after.tip === "pen" ? null : after.tip;
	}
	if (penColor(after) !== penColor(before)) patch.color = penColor(after);
	const from = penBrushFor(before, size);
	const to = penBrushFor(after, size);
	if (to.width !== from.width) patch.width = to.width;
	if (
		hasEnds(to.tip) &&
		(patch.tip !== undefined || strokeEnds(to) !== strokeEnds(from))
	) {
		patch.ends = strokeEnds(to);
	}
	if (strokeOpacity(to) !== strokeOpacity(from) || patch.tip !== undefined) {
		patch.opacity = to.opacity ?? null;
	}
	return patch;
}
