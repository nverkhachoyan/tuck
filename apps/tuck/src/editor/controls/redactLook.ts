import { useMigratedPreference } from "@/platform/usePreference";
import { isHexColor } from "@/ui/color/color";
import { type Size, shortSide } from "../document/geometry";
import {
	BLUR_STRENGTHS,
	blurRadiusFor,
	blurStrengthFor,
	effectSize,
	enlargeEffect,
	type RedactionEffect,
	type RedactionLayer,
	redactionFeatureSize,
	STRENGTH_SLACK,
} from "../layers/redaction/redaction";

export { BLUR_STRENGTHS };

/**
 * How a new redaction looks, whichever tool adds it: Redact, Find, or Cut
 * out. `strength` indexes into `BLUR_STRENGTHS` or `PIXEL_SIZES`, whichever
 * the effect uses.
 */
export type RedactLook = {
	effect: RedactionEffect["type"];
	color: string;
	strength: number;
};

export const defaultRedactLook: RedactLook = {
	effect: "blur",
	color: "#000000",
	strength: 1,
};

// Pixel sides as a share of the canvas's shorter side.
export const PIXEL_SIZES = [0.02, 0.035, 0.055];

const EFFECT_TYPES: RedactLook["effect"][] = ["blur", "pixelate", "solid"];

/** Whether `value` is an index into a list of `count`. */
export function isIndex(value: unknown, count: number): value is number {
	return (
		typeof value === "number" &&
		Number.isInteger(value) &&
		value >= 0 &&
		value < count
	);
}

/**
 * The look from what an earlier session saved, which may be from an older
 * build, or damaged: each part that isn't valid is the default's.
 */
export function parseRedactLook(saved: unknown): RedactLook {
	if (typeof saved !== "object" || saved === null) return defaultRedactLook;
	const { effect, color, strength } = saved as Record<string, unknown>;
	return {
		effect:
			EFFECT_TYPES.find((type) => type === effect) ?? defaultRedactLook.effect,
		color: isHexColor(color) ? color : defaultRedactLook.color,
		strength: isIndex(strength, BLUR_STRENGTHS.length)
			? strength
			: defaultRedactLook.strength,
	};
}

/** The effect `look` redacts with on a canvas of `size` (and optional redaction `featureSize`). */
export function redactionEffect(
	look: RedactLook,
	size: Size,
	featureSize = 0,
): RedactionEffect {
	switch (look.effect) {
		case "solid":
			return { type: "solid", color: look.color };
		case "blur":
			return {
				type: "blur",
				radius: blurRadiusFor(look.strength, size, featureSize),
			};
		case "pixelate":
			return {
				type: "pixelate",
				size: PIXEL_SIZES[look.strength] * shortSide(size),
			};
	}
}

/**
 * `look` showing an existing redaction's effect: its color, or the strongest
 * strength its blur or pixels reach, on a canvas of `size`. A scaled one is
 * between two, and the stronger would claim more than it hides.
 */
export function withEffect<T extends RedactLook>(
	look: T,
	effect: RedactionEffect,
	size: Size,
	featureSize = 0,
): T {
	if (effect.type === "solid") {
		return { ...look, effect: "solid", color: effect.color };
	}
	if (effect.type === "blur") {
		return {
			...look,
			effect: "blur",
			strength: blurStrengthFor(effect.radius, size, featureSize),
		};
	}
	const share = effect.size / shortSide(size);
	const strength = Math.max(
		0,
		PIXEL_SIZES.filter((candidate) => share >= candidate * STRENGTH_SLACK)
			.length - 1,
	);
	return { ...look, effect: "pixelate", strength };
}

/** Whether two looks redact alike. */
export function sameEffect(left: RedactLook, right: RedactLook) {
	return (
		left.effect === right.effect &&
		(left.effect === "solid"
			? left.color === right.color
			: left.strength === right.strength)
	);
}

/**
 * A redaction's effect once its controls, showing `shown`, are changed to
 * `next`. One enlarged past its strength stays as far past it until another
 * strength is picked.
 */
export function changeEffect(
	effect: RedactionEffect,
	shown: RedactLook,
	next: RedactLook,
	size: Size,
	featureSize = 0,
): RedactionEffect {
	if (sameEffect(shown, next)) return effect;
	const preset = redactionEffect(next, size, featureSize);
	return effect.type === "solid" || next.strength !== shown.strength
		? preset
		: enlargeEffect(
				preset,
				effectSize(effect) /
					effectSize(redactionEffect(shown, size, featureSize)),
			);
}

/** Shared look across `redactions`, or null when their effects or strengths differ. */
export function sharedRedactLook(
	redactions: readonly RedactionLayer[],
	look: RedactLook,
	size: Size,
): RedactLook | null {
	if (redactions.length === 0) return null;
	const first = withEffect(
		look,
		redactions[0].effect,
		size,
		redactionFeatureSize(redactions[0]),
	);
	return redactions.every((layer) =>
		sameEffect(
			first,
			withEffect(look, layer.effect, size, redactionFeatureSize(layer)),
		),
	)
		? first
		: null;
}

/**
 * `changeEffect` for one redaction inside a multi-layer selection so each
 * layer keeps its own size-based blur floor while unifying mixed strengths to
 * the strongest among `all`.
 */
export function sharedEffectForLayer(
	layer: RedactionLayer,
	all: readonly RedactionLayer[],
	look: RedactLook,
	change: Partial<RedactLook>,
	size: Size,
): RedactionEffect {
	const featureSize = redactionFeatureSize(layer);
	const shown = withEffect(look, layer.effect, size, featureSize);
	const targetStrength =
		change.strength ??
		(change.effect !== undefined && change.effect !== "solid"
			? Math.max(
					...all.map((other) => {
						const otherShown = withEffect(
							look,
							other.effect,
							size,
							redactionFeatureSize(other),
						);
						return other.effect.type === "solid"
							? look.strength
							: otherShown.strength;
					}),
				)
			: shown.strength);
	const next: RedactLook = {
		...shown,
		...change,
		strength: targetStrength,
	};
	const updated = changeEffect(layer.effect, shown, next, size, featureSize);
	if (
		change.strength === undefined &&
		updated.type === layer.effect.type &&
		effectSize(updated) < effectSize(layer.effect)
	) {
		return layer.effect;
	}
	return updated;
}

export function useRedactLook() {
	// Earlier builds kept the look inside Redact's settings.
	const [look, setLook] = useMigratedPreference(
		"redactLook",
		"redactSettings",
		parseRedactLook,
	);
	const changeLook = (change: Partial<RedactLook>) =>
		setLook((current) => {
			const { effect, color, strength } = { ...current, ...change };
			return { effect, color, strength };
		});
	const effectFor = (size: Size, featureSize = 0) =>
		redactionEffect(look, size, featureSize);
	return { look, changeLook, effectFor };
}
