import { type SkColor, type SkImageFilter, Skia } from "react-native-skia";
import { type LayerShadow, shadowOpacity } from "../layers/shadow";

export function colorWithOpacity(color: string, opacity: number): SkColor {
	"worklet";
	const rgba = Skia.Color(color);
	if (opacity >= 1) return rgba;
	const out = new Float32Array(4);
	out[0] = rgba[0];
	out[1] = rgba[1];
	out[2] = rgba[2];
	out[3] = rgba[3] * opacity;
	return out;
}

export function makeDropShadowFilterRaw(
	color: string,
	blurUnit: number,
	offsetXUnit: number,
	offsetYUnit: number,
	opacity: number,
	scale: number,
): SkImageFilter {
	"worklet";
	const blur = Math.max(0, blurUnit) * scale;
	return Skia.ImageFilter.MakeDropShadow(
		offsetXUnit * scale,
		offsetYUnit * scale,
		blur,
		blur,
		colorWithOpacity(color, opacity),
		null,
	);
}

/**
 * Builds a Skia drop-shadow `SkImageFilter` for `shadow` at reference unit
 * `scale`. Caller owns the returned filter and must `dispose()` it (or track
 * it with `noted` + `useFreeReplaced` on web).
 */
export function makeDropShadowFilter(
	shadow: LayerShadow,
	scale: number,
): SkImageFilter {
	"worklet";
	return makeDropShadowFilterRaw(
		shadow.color,
		shadow.blur,
		shadow.offsetX,
		shadow.offsetY,
		shadowOpacity(shadow),
		scale,
	);
}
