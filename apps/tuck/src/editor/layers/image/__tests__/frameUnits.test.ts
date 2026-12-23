import { describe, expect, test } from "@jest/globals";
import { canvasPixelRange, frameScale } from "../frameUnits";
import { createImageLayer, withImageStyle } from "../image";

test("the scale is the smaller side's, whichever way it's flipped", () => {
	expect(frameScale({ scaleX: -0.5, scaleY: 2 })).toBe(0.5);
	expect(frameScale({ scaleX: 3, scaleY: -0.25 })).toBe(0.25);
});

describe.each([0.05, 0.13, 0.4, 1, 1.5, 2.7, 8])("at scale %s", (scale) => {
	const layer = createImageLayer(
		{ width: 4000, height: 3000 },
		"file:///p.jpg",
		4000,
		3000,
		true,
	);
	const range = canvasPixelRange(1500, scale);

	test("every shown value comes back after it's stored", () => {
		for (let shown = 0; shown <= range.max; shown++) {
			const saved = withImageStyle(layer, {
				cornerRadius: range.toStored(shown),
			}).cornerRadius;
			expect(range.toShown(saved ?? 0)).toBe(shown);
		}
	});

	test("the ends are exact", () => {
		expect(range.toStored(range.max)).toBe(1500);
		expect(range.toStored(0)).toBe(0);
	});
});

test("a tiny photo still has a maximum of 1", () => {
	const range = canvasPixelRange(3, 0.1);
	expect(range.max).toBe(1);
	expect(range.toStored(1)).toBe(3);
	expect(range.toShown(3)).toBe(1);
});
