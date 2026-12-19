import { isHexColor } from "@/ui/color/color";
import { isFields } from "../../document/values";
import {
	clampLoupeBorderWidth,
	clampLoupeZoom,
	DEFAULT_LOUPE_BORDER_COLOR,
	DEFAULT_LOUPE_BORDER_WIDTH,
	DEFAULT_LOUPE_CORNER_RADIUS,
	DEFAULT_LOUPE_ZOOM,
	type LoupeEdit,
	type LoupeLayer,
	type LoupeShape,
	type LoupeStyle,
	MAX_LOUPE_ZOOM,
	MIN_LOUPE_ZOOM,
} from "../../layers/loupe/loupe";
import {
	isLayerShadow,
	type LayerShadow,
	normalizeLayerShadow,
	shadowsEqual,
	softShadow,
} from "../../layers/shadow";
import {
	clampSpotlightDimOpacity,
	DEFAULT_SPOTLIGHT_BORDER_WIDTH,
	DEFAULT_SPOTLIGHT_CORNER_RADIUS,
	DEFAULT_SPOTLIGHT_DIM_COLOR,
	DEFAULT_SPOTLIGHT_DIM_OPACITY,
	MAX_SPOTLIGHT_BORDER_WIDTH,
	MAX_SPOTLIGHT_DIM_OPACITY,
	MIN_SPOTLIGHT_DIM_OPACITY,
	type SpotlightEdit,
	type SpotlightLayer,
	type SpotlightShape,
	type SpotlightStyle,
	spotlightBorderWidth,
} from "../../layers/spotlight/spotlight";

export type FocusMode = "spotlight" | "loupe";

export const FOCUS_MODES = [
	"spotlight",
	"loupe",
] as const satisfies readonly FocusMode[];

export type LoupeSettings = {
	shape: LoupeShape;
	// Corner radius in document pixels for "rect" (0 = sharp corners).
	cornerRadius: number;
	// 1.5–4.0
	zoom: number;
	borderColor: string;
	borderWidth: number;
	connector: boolean;
	shadow: LayerShadow | null;
};

export type FocusSettings = {
	mode: FocusMode;
	shape: SpotlightShape;
	// Corner radius in document pixels for "rect" (0 = sharp corners).
	cornerRadius: number;
	dimColor: string;
	// 0.1–0.9
	dimOpacity: number;
	borderColor: string | null;
	// Border thickness in document pixels when `borderColor` is non-null.
	borderWidth: number;
	loupe: LoupeSettings;
};

export const defaultLoupeSettings: LoupeSettings = {
	shape: "circle",
	cornerRadius: DEFAULT_LOUPE_CORNER_RADIUS,
	zoom: DEFAULT_LOUPE_ZOOM,
	borderColor: DEFAULT_LOUPE_BORDER_COLOR,
	borderWidth: DEFAULT_LOUPE_BORDER_WIDTH,
	connector: true,
	shadow: softShadow(),
};

export const defaultFocusSettings: FocusSettings = {
	mode: "spotlight",
	shape: "rect",
	cornerRadius: DEFAULT_SPOTLIGHT_CORNER_RADIUS,
	dimColor: DEFAULT_SPOTLIGHT_DIM_COLOR,
	dimOpacity: DEFAULT_SPOTLIGHT_DIM_OPACITY,
	borderColor: null,
	borderWidth: DEFAULT_SPOTLIGHT_BORDER_WIDTH,
	loupe: defaultLoupeSettings,
};

function clampCornerRadius(value: number): number {
	return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

function clampBorderWidth(value: number): number {
	if (!Number.isFinite(value)) return DEFAULT_SPOTLIGHT_BORDER_WIDTH;
	return Math.max(1, Math.min(MAX_SPOTLIGHT_BORDER_WIDTH, Math.round(value)));
}

export function dimOpacityToSlider(opacity: number): number {
	const clamped = clampSpotlightDimOpacity(opacity);
	return (
		(clamped - MIN_SPOTLIGHT_DIM_OPACITY) /
		(MAX_SPOTLIGHT_DIM_OPACITY - MIN_SPOTLIGHT_DIM_OPACITY)
	);
}

export function sliderToDimOpacity(along: number): number {
	const clamped = Math.min(1, Math.max(0, along));
	return clampSpotlightDimOpacity(
		MIN_SPOTLIGHT_DIM_OPACITY +
			clamped * (MAX_SPOTLIGHT_DIM_OPACITY - MIN_SPOTLIGHT_DIM_OPACITY),
	);
}

export function zoomToSlider(zoom: number): number {
	const clamped = clampLoupeZoom(zoom);
	return (clamped - MIN_LOUPE_ZOOM) / (MAX_LOUPE_ZOOM - MIN_LOUPE_ZOOM);
}

export function sliderToZoom(along: number): number {
	const clamped = Math.min(1, Math.max(0, along));
	const raw = MIN_LOUPE_ZOOM + clamped * (MAX_LOUPE_ZOOM - MIN_LOUPE_ZOOM);
	return clampLoupeZoom(Math.round(raw * 10) / 10);
}

export function borderWidthToSlider(width: number): number {
	const clamped = clampBorderWidth(width);
	return (clamped - 1) / (MAX_SPOTLIGHT_BORDER_WIDTH - 1);
}

export function sliderToBorderWidth(along: number): number {
	const clamped = Math.min(1, Math.max(0, along));
	return clampBorderWidth(1 + clamped * (MAX_SPOTLIGHT_BORDER_WIDTH - 1));
}

export function cornerRadiusToSlider(
	radius: number,
	maxRadius: number,
): number {
	if (maxRadius <= 0) return 0;
	return Math.min(1, Math.max(0, radius / maxRadius));
}

export function sliderToCornerRadius(along: number, maxRadius: number): number {
	if (maxRadius <= 0) return 0;
	const clamped = Math.min(1, Math.max(0, along));
	return clampCornerRadius(clamped * maxRadius);
}

function parseLoupeSettings(raw: unknown): LoupeSettings {
	if (!isFields(raw)) return defaultLoupeSettings;
	const shape: LoupeShape = raw.shape === "rect" ? "rect" : "circle";
	const cornerRadius =
		typeof raw.cornerRadius === "number" && Number.isFinite(raw.cornerRadius)
			? clampCornerRadius(raw.cornerRadius)
			: defaultLoupeSettings.cornerRadius;
	const zoom =
		typeof raw.zoom === "number" && Number.isFinite(raw.zoom)
			? clampLoupeZoom(raw.zoom)
			: defaultLoupeSettings.zoom;
	const borderColor =
		typeof raw.borderColor === "string" && isHexColor(raw.borderColor)
			? raw.borderColor
			: defaultLoupeSettings.borderColor;
	const borderWidth =
		typeof raw.borderWidth === "number" && Number.isFinite(raw.borderWidth)
			? Math.max(1, Math.round(clampLoupeBorderWidth(raw.borderWidth)))
			: defaultLoupeSettings.borderWidth;
	const connector =
		typeof raw.connector === "boolean"
			? raw.connector
			: defaultLoupeSettings.connector;
	const shadow: LayerShadow | null =
		raw.shadow === null
			? null
			: isLayerShadow(raw.shadow)
				? (normalizeLayerShadow(raw.shadow) ?? null)
				: defaultLoupeSettings.shadow;
	return {
		shape,
		cornerRadius,
		zoom,
		borderColor,
		borderWidth,
		connector,
		shadow,
	};
}

export function parseFocusSettings(raw: unknown): FocusSettings {
	if (!isFields(raw)) return defaultFocusSettings;
	const mode: FocusMode = raw.mode === "loupe" ? "loupe" : "spotlight";
	const shape: SpotlightShape = raw.shape === "ellipse" ? "ellipse" : "rect";
	const cornerRadius =
		typeof raw.cornerRadius === "number" && Number.isFinite(raw.cornerRadius)
			? clampCornerRadius(raw.cornerRadius)
			: defaultFocusSettings.cornerRadius;
	const dimColor =
		typeof raw.dimColor === "string" && isHexColor(raw.dimColor)
			? raw.dimColor
			: defaultFocusSettings.dimColor;
	const dimOpacity =
		typeof raw.dimOpacity === "number" && Number.isFinite(raw.dimOpacity)
			? clampSpotlightDimOpacity(raw.dimOpacity)
			: defaultFocusSettings.dimOpacity;
	const borderColor =
		raw.borderColor === null
			? null
			: typeof raw.borderColor === "string" && isHexColor(raw.borderColor)
				? raw.borderColor
				: defaultFocusSettings.borderColor;
	const borderWidth =
		typeof raw.borderWidth === "number" && Number.isFinite(raw.borderWidth)
			? clampBorderWidth(raw.borderWidth)
			: defaultFocusSettings.borderWidth;
	return {
		mode,
		shape,
		cornerRadius,
		dimColor,
		dimOpacity,
		borderColor,
		borderWidth,
		loupe: parseLoupeSettings(raw.loupe),
	};
}

export function spotlightStyleFor(settings: FocusSettings): SpotlightStyle {
	return {
		shape: settings.shape,
		...(settings.shape === "rect" && settings.cornerRadius > 0
			? { cornerRadius: settings.cornerRadius }
			: {}),
		dimColor: settings.dimColor,
		dimOpacity: settings.dimOpacity,
		borderColor: settings.borderColor,
		...(settings.borderColor !== null
			? { borderWidth: settings.borderWidth }
			: {}),
	};
}

export function withSelectedSpotlight(
	settings: FocusSettings,
	layer: SpotlightLayer,
): FocusSettings {
	const scale = Math.abs(layer.transform.scaleX) || 1;
	const activeBorder = spotlightBorderWidth(layer);
	return {
		...settings,
		mode: "spotlight",
		shape: layer.shape,
		cornerRadius:
			layer.shape === "rect"
				? clampCornerRadius((layer.cornerRadius ?? 0) * scale)
				: settings.cornerRadius,
		dimColor: layer.dimColor,
		dimOpacity: layer.dimOpacity,
		borderColor: activeBorder > 0 ? (layer.borderColor ?? null) : null,
		borderWidth:
			activeBorder > 0
				? clampBorderWidth(activeBorder * scale)
				: settings.borderWidth,
	};
}

export function spotlightPatch(
	before: FocusSettings,
	after: FocusSettings,
	scaleX: number,
): SpotlightEdit {
	const scale = Math.abs(scaleX) || 1;
	const patch: SpotlightEdit = {};
	if (after.shape !== before.shape) {
		patch.shape = after.shape;
		if (after.shape === "rect") {
			patch.cornerRadius = after.cornerRadius / scale;
		}
	}
	if (after.cornerRadius !== before.cornerRadius && after.shape === "rect") {
		patch.cornerRadius = after.cornerRadius / scale;
	}
	if (after.dimColor !== before.dimColor) {
		patch.dimColor = after.dimColor;
	}
	if (after.dimOpacity !== before.dimOpacity) {
		patch.dimOpacity = after.dimOpacity;
	}
	if (after.borderColor !== before.borderColor) {
		patch.borderColor = after.borderColor;
		if (after.borderColor !== null) {
			patch.borderWidth = after.borderWidth / scale;
		}
	} else if (
		after.borderColor !== null &&
		after.borderWidth !== before.borderWidth
	) {
		patch.borderWidth = after.borderWidth / scale;
	}
	return patch;
}

export function loupeStyleFor(settings: LoupeSettings): LoupeStyle {
	return {
		shape: settings.shape,
		...(settings.shape === "rect"
			? { cornerRadius: settings.cornerRadius }
			: {}),
		zoom: settings.zoom,
		connector: settings.connector,
		borderColor: settings.borderColor,
		borderWidth: settings.borderWidth,
		shadow: settings.shadow,
	};
}

export function withSelectedLoupe(
	settings: LoupeSettings,
	layer: LoupeLayer,
): LoupeSettings {
	const scale = Math.abs(layer.transform.scaleX) || 1;
	return {
		shape: layer.shape,
		cornerRadius:
			layer.shape === "rect"
				? clampCornerRadius((layer.cornerRadius ?? 0) * scale)
				: settings.cornerRadius,
		zoom: layer.zoom,
		borderColor: layer.borderColor,
		borderWidth: clampBorderWidth(layer.borderWidth * scale),
		connector: layer.connector !== false,
		shadow: layer.shadow ?? null,
	};
}

export function loupePatch(
	before: LoupeSettings,
	after: LoupeSettings,
	scaleX: number,
): LoupeEdit {
	const scale = Math.abs(scaleX) || 1;
	const patch: LoupeEdit = {};
	if (after.shape !== before.shape) {
		patch.shape = after.shape;
		if (after.shape === "rect") {
			patch.cornerRadius = after.cornerRadius / scale;
		}
	}
	if (after.cornerRadius !== before.cornerRadius && after.shape === "rect") {
		patch.cornerRadius = after.cornerRadius / scale;
	}
	if (after.zoom !== before.zoom) {
		patch.zoom = after.zoom;
	}
	if (after.borderColor !== before.borderColor) {
		patch.borderColor = after.borderColor;
	}
	if (after.borderWidth !== before.borderWidth) {
		patch.borderWidth = after.borderWidth / scale;
	}
	if (after.connector !== before.connector) {
		patch.connector = after.connector;
	}
	if (!shadowsEqual(after.shadow, before.shadow)) {
		patch.shadow = after.shadow;
	}
	return patch;
}
