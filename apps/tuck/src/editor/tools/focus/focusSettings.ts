import { isHexColor } from "@/ui/color/color";
import { isFields } from "../../document/values";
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

export type FocusSettings = {
	shape: SpotlightShape;
	// Corner radius in document pixels for "rect" (0 = sharp corners).
	cornerRadius: number;
	dimColor: string;
	// 0.1–0.9
	dimOpacity: number;
	borderColor: string | null;
	// Border thickness in document pixels when `borderColor` is non-null.
	borderWidth: number;
};

export const defaultFocusSettings: FocusSettings = {
	shape: "rect",
	cornerRadius: DEFAULT_SPOTLIGHT_CORNER_RADIUS,
	dimColor: DEFAULT_SPOTLIGHT_DIM_COLOR,
	dimOpacity: DEFAULT_SPOTLIGHT_DIM_OPACITY,
	borderColor: null,
	borderWidth: DEFAULT_SPOTLIGHT_BORDER_WIDTH,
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

export function parseFocusSettings(raw: unknown): FocusSettings {
	if (!isFields(raw)) return defaultFocusSettings;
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
		shape,
		cornerRadius,
		dimColor,
		dimOpacity,
		borderColor,
		borderWidth,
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
