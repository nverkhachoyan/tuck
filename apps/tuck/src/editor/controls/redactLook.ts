import { useMigratedPreference } from "@/platform/usePreference";
import { isHexColor } from "@/ui/color/color";
import { type Size, shortSide } from "../document/geometry";
import {
	effectSize,
	enlargeEffect,
	type RedactionEffect,
} from "../layers/redaction/redaction";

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

// Blur sigmas and pixel sides as a share of the canvas's shorter side, so
// they look the same on a screenshot as on a camera photo. The lightest blur,
// and the smallest pixels, still leave text in a screenshot unreadable: a
// line of it is about two pixels tall.
export const BLUR_STRENGTHS = [0.008, 0.016, 0.03];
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

/** The effect `look` redacts with on a canvas of `size`. */
export function redactionEffect(look: RedactLook, size: Size): RedactionEffect {
	switch (look.effect) {
		case "solid":
			return { type: "solid", color: look.color };
		case "blur":
			return {
				type: "blur",
				radius: BLUR_STRENGTHS[look.strength] * shortSide(size),
			};
		case "pixelate":
			return {
				type: "pixelate",
				size: PIXEL_SIZES[look.strength] * shortSide(size),
			};
	}
}

// A canvas whose size changed slightly still shows the strength that was picked.
const STRENGTH_SLACK = 0.9;

/**
 * `look` showing an existing redaction's effect: its color, or the strongest
 * strength its blur or pixels reach, on a canvas of `size`. A scaled one is
 * between two, and the stronger would claim more than it hides.
 */
export function withEffect<T extends RedactLook>(
	look: T,
	effect: RedactionEffect,
	size: Size,
): T {
	if (effect.type === "solid") {
		return { ...look, effect: "solid", color: effect.color };
	}
	const [strengths, value] =
		effect.type === "blur"
			? [BLUR_STRENGTHS, effect.radius]
			: [PIXEL_SIZES, effect.size];
	const share = value / shortSide(size);
	const strength = Math.max(
		0,
		strengths.filter((candidate) => share >= candidate * STRENGTH_SLACK)
			.length - 1,
	);
	return { ...look, effect: effect.type, strength };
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
): RedactionEffect {
	if (sameEffect(shown, next)) return effect;
	const preset = redactionEffect(next, size);
	return effect.type === "solid" || next.strength !== shown.strength
		? preset
		: enlargeEffect(
				preset,
				effectSize(effect) / effectSize(redactionEffect(shown, size)),
			);
}

/** `changeEffect` for several redactions, which all take the strongest it gives. */
export function changeSharedEffect(
	effects: readonly RedactionEffect[],
	look: RedactLook,
	change: Partial<RedactLook>,
	size: Size,
): RedactionEffect {
	return effects
		.map((effect) => {
			const shown = withEffect(look, effect, size);
			return changeEffect(effect, shown, { ...shown, ...change }, size);
		})
		.reduce((strongest, effect) =>
			effectSize(effect) > effectSize(strongest) ? effect : strongest,
		);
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
	const effectFor = (size: Size) => redactionEffect(look, size);
	return { look, changeLook, effectFor };
}
