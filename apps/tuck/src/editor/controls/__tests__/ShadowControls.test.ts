import { describe, expect, test } from "@jest/globals";
import { clampCornerRadius, maxCornerRadiusFor } from "../../document/geometry";
import { crispShadow, softShadow } from "../../layers/shadow";
import {
	nextShadowForIndex,
	selectedShadowIndex,
	shadowChipLabel,
} from "../ShadowControls";
import { roundToStep, sliderToValue, valueToSlider } from "../SizeControls";

describe("ShadowControls helpers", () => {
	test("maps shadows to preset indices and chip labels", () => {
		expect(selectedShadowIndex(null)).toBe(0);
		expect(selectedShadowIndex(undefined)).toBe(0);
		expect(selectedShadowIndex(softShadow())).toBe(1);
		expect(selectedShadowIndex(crispShadow("#FF3B30"))).toBe(2);
		expect(
			selectedShadowIndex({
				color: "#000000",
				blur: 0.5,
				offsetX: 0.1,
				offsetY: 0.1,
			}),
		).toBe(-1);

		expect(shadowChipLabel(null)).toBe("Shadow");
		expect(shadowChipLabel(softShadow())).toBe("Soft");
		expect(shadowChipLabel(crispShadow())).toBe("Crisp");
		expect(
			shadowChipLabel({
				color: "#000000",
				blur: 0.5,
				offsetX: 0.1,
				offsetY: 0.1,
			}),
		).toBe("Shadow");
	});

	test("switches shadow presets while preserving custom color", () => {
		const colored = softShadow("#0A84FF");
		expect(nextShadowForIndex(colored, 0)).toBeNull();
		expect(nextShadowForIndex(colored, 2)).toEqual(crispShadow("#0A84FF"));
		expect(nextShadowForIndex(null, 1)).toEqual(softShadow());
		expect(nextShadowForIndex(colored, -1)).toBe(colored);
	});
});

describe("SizeControls and corner-radius helpers", () => {
	test("maps linear ranges to slider positions and steps cleanly", () => {
		expect(valueToSlider(0, 0, 100)).toBe(0);
		expect(valueToSlider(50, 0, 100)).toBe(0.5);
		expect(valueToSlider(150, 0, 100)).toBe(1);
		expect(valueToSlider(10, 10, 10)).toBe(0);

		expect(sliderToValue(0, 1, 24, 1)).toBe(1);
		expect(sliderToValue(1, 1, 24, 1)).toBe(24);
		expect(sliderToValue(0.5, 1.5, 4.0, 0.1)).toBe(2.8);
		expect(roundToStep(0.149, 0.1, 0.9, 0.05)).toBe(0.15);
	});

	test("clamps corner radii and computes max corner radius for boxes", () => {
		expect(clampCornerRadius(-5)).toBe(0);
		expect(clampCornerRadius(Number.NaN)).toBe(0);
		expect(clampCornerRadius(12.6)).toBe(13);

		expect(
			maxCornerRadiusFor(
				{ width: 200, height: 100, transform: { scaleX: -2 } },
				1000,
			),
		).toBe(100);
		expect(maxCornerRadiusFor(null, 1000)).toBe(150);
		expect(maxCornerRadiusFor(undefined, 100)).toBe(40);
	});
});
