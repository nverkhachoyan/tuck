import { isFields } from "../document/values";

export const shadowPresets = ["soft", "crisp"] as const;
export type ShadowPreset = (typeof shadowPresets)[number];

export const DEFAULT_SHADOW_COLOR = "#000000";

export const SHADOW_BLUR_RANGE = { min: 0, max: 2 } as const;
export const SHADOW_OFFSET_RANGE = { min: -2, max: 2 } as const;
export const SHADOW_OPACITY_RANGE = { min: 0, max: 1 } as const;

// In Gaussian sigmas: past three, blur weights round to nothing.
const SHADOW_BLUR_REACH = 3;
const PRESET_EPSILON = 1e-6;

/**
 * Drop shadow behind a layer. `blur` (Gaussian sigma, `>= 0`), `offsetX`, and
 * `offsetY` are multiples of the host layer's reference unit (`fontSize` on
 * text layers; local stroke or box unit on shapes and images), so scaling the
 * layer scales its shadow proportionally. `opacity` (`0`–`1`, default `1`)
 * multiplies the alpha of `color`.
 */
export type LayerShadow = {
	color: string;
	blur: number;
	offsetX: number;
	offsetY: number;
	opacity?: number;
};

export type ShadowReach = {
	left: number;
	top: number;
	right: number;
	bottom: number;
};

export const SHADOW_PRESETS: Record<ShadowPreset, LayerShadow> = {
	soft: {
		color: DEFAULT_SHADOW_COLOR,
		blur: 0.12,
		offsetX: 0,
		offsetY: 0.04,
		opacity: 0.55,
	},
	crisp: {
		color: DEFAULT_SHADOW_COLOR,
		blur: 0,
		offsetX: 0.06,
		offsetY: 0.06,
		opacity: 0.85,
	},
};

export function softShadow(color = DEFAULT_SHADOW_COLOR): LayerShadow {
	return { ...SHADOW_PRESETS.soft, color };
}

export function crispShadow(color = DEFAULT_SHADOW_COLOR): LayerShadow {
	return { ...SHADOW_PRESETS.crisp, color };
}

export function shadowOpacity(shadow: Pick<LayerShadow, "opacity">): number {
	"worklet";
	const opacity = shadow.opacity;
	if (typeof opacity !== "number" || !Number.isFinite(opacity)) return 1;
	return Math.min(
		SHADOW_OPACITY_RANGE.max,
		Math.max(SHADOW_OPACITY_RANGE.min, opacity),
	);
}

export function hasLayerShadow(
	shadow: LayerShadow | null | undefined,
): shadow is LayerShadow {
	"worklet";
	return shadow != null && shadowOpacity(shadow) > 0;
}

/**
 * Directional pixel margins (`>= 0`) a shadow reaches past its unshifted source
 * geometry when rendered at reference unit `scale` (e.g. `layer.fontSize`).
 */
export function shadowReach(
	shadow: LayerShadow | null | undefined,
	scale: number,
): ShadowReach {
	"worklet";
	if (!shadow || !(scale > 0)) {
		return { left: 0, top: 0, right: 0, bottom: 0 };
	}
	const blur = Math.max(0, shadow.blur) * scale * SHADOW_BLUR_REACH;
	const dx = shadow.offsetX * scale;
	const dy = shadow.offsetY * scale;
	return {
		left: Math.max(0, blur - dx),
		top: Math.max(0, blur - dy),
		right: Math.max(0, blur + dx),
		bottom: Math.max(0, blur + dy),
	};
}

function clampShadowNumber(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

export function normalizeLayerShadow(
	shadow: LayerShadow | null | undefined,
): LayerShadow | undefined {
	if (!shadow || !isFields(shadow)) return undefined;
	if (
		typeof shadow.color !== "string" ||
		shadow.color.length === 0 ||
		typeof shadow.blur !== "number" ||
		!Number.isFinite(shadow.blur) ||
		typeof shadow.offsetX !== "number" ||
		!Number.isFinite(shadow.offsetX) ||
		typeof shadow.offsetY !== "number" ||
		!Number.isFinite(shadow.offsetY)
	) {
		return undefined;
	}
	const blur = clampShadowNumber(
		shadow.blur,
		SHADOW_BLUR_RANGE.min,
		SHADOW_BLUR_RANGE.max,
	);
	const offsetX = clampShadowNumber(
		shadow.offsetX,
		SHADOW_OFFSET_RANGE.min,
		SHADOW_OFFSET_RANGE.max,
	);
	const offsetY = clampShadowNumber(
		shadow.offsetY,
		SHADOW_OFFSET_RANGE.min,
		SHADOW_OFFSET_RANGE.max,
	);
	const rawOpacity =
		shadow.opacity !== undefined &&
		typeof shadow.opacity === "number" &&
		Number.isFinite(shadow.opacity)
			? clampShadowNumber(
					shadow.opacity,
					SHADOW_OPACITY_RANGE.min,
					SHADOW_OPACITY_RANGE.max,
				)
			: 1;
	return {
		color: shadow.color,
		blur,
		offsetX,
		offsetY,
		...(Math.abs(rawOpacity - 1) > PRESET_EPSILON
			? { opacity: rawOpacity }
			: {}),
	};
}

export function isLayerShadow(value: unknown): value is LayerShadow {
	return (
		isFields(value) &&
		typeof value.color === "string" &&
		value.color.length > 0 &&
		typeof value.blur === "number" &&
		Number.isFinite(value.blur) &&
		value.blur >= SHADOW_BLUR_RANGE.min &&
		value.blur <= SHADOW_BLUR_RANGE.max &&
		typeof value.offsetX === "number" &&
		Number.isFinite(value.offsetX) &&
		value.offsetX >= SHADOW_OFFSET_RANGE.min &&
		value.offsetX <= SHADOW_OFFSET_RANGE.max &&
		typeof value.offsetY === "number" &&
		Number.isFinite(value.offsetY) &&
		value.offsetY >= SHADOW_OFFSET_RANGE.min &&
		value.offsetY <= SHADOW_OFFSET_RANGE.max &&
		(value.opacity === undefined ||
			(typeof value.opacity === "number" &&
				Number.isFinite(value.opacity) &&
				value.opacity >= SHADOW_OPACITY_RANGE.min &&
				value.opacity <= SHADOW_OPACITY_RANGE.max))
	);
}

export function shadowsEqual(
	a: LayerShadow | null | undefined,
	b: LayerShadow | null | undefined,
): boolean {
	if (!a && !b) return true;
	if (!a || !b) return false;
	return (
		a.color === b.color &&
		a.blur === b.blur &&
		a.offsetX === b.offsetX &&
		a.offsetY === b.offsetY &&
		(a.opacity ?? 1) === (b.opacity ?? 1)
	);
}

export function matchingShadowPreset(
	shadow: LayerShadow | null | undefined,
): ShadowPreset | null {
	if (!shadow) return null;
	const opacity = shadow.opacity ?? 1;
	for (const preset of shadowPresets) {
		const target = SHADOW_PRESETS[preset];
		if (
			Math.abs(shadow.blur - target.blur) <= PRESET_EPSILON &&
			Math.abs(shadow.offsetX - target.offsetX) <= PRESET_EPSILON &&
			Math.abs(shadow.offsetY - target.offsetY) <= PRESET_EPSILON &&
			Math.abs(opacity - (target.opacity ?? 1)) <= PRESET_EPSILON
		) {
			return preset;
		}
	}
	return null;
}
