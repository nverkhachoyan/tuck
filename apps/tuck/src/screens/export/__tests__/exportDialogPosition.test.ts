import { describe, expect, test } from "@jest/globals";
import {
	DIALOG_LAYOUT,
	dialogHeights,
	dialogPosition,
} from "../exportDialogPosition";

describe("where the export dialog sits", () => {
	test("a roomy window centers it", () => {
		expect(
			dialogPosition({ windowHeight: 800, height: 450, tallestHeight: 560 }),
		).toEqual({ top: 175, maxHeight: 601 });
	});

	test("a short window starts it high enough for its tallest state", () => {
		expect(
			dialogPosition({ windowHeight: 600, height: 420, tallestHeight: 540 }),
		).toEqual({ top: 36, maxHeight: 540 });
	});

	test("a window shorter than the tallest state holds it to the margins", () => {
		expect(
			dialogPosition({ windowHeight: 500, height: 420, tallestHeight: 560 }),
		).toEqual({ top: 24, maxHeight: 452 });
		expect(
			dialogPosition({ windowHeight: 400, height: 420, tallestHeight: 560 }),
		).toEqual({ top: 24, maxHeight: 352 });
	});

	test("a resized window centers the same dialog again", () => {
		const heights = { height: 450, tallestHeight: 560 };
		expect(dialogPosition({ windowHeight: 1024, ...heights }).top).toBe(287);
		expect(dialogPosition({ windowHeight: 768, ...heights }).top).toBe(159);
	});

	test("half points round to a whole top", () => {
		expect(
			dialogPosition({ windowHeight: 801, height: 450, tallestHeight: 450 })
				.top,
		).toBe(175);
	});
});

describe("how tall the export dialog is", () => {
	const parts = {
		header: 32,
		controls: 300,
		actions: 96,
		fieldHeader: 16,
		formatField: 58,
		buttonRow: 44,
	};
	const sliderHeight = 30;
	const border = 1;
	const height =
		2 * border +
		2 * DIALOG_LAYOUT.padding +
		2 * DIALOG_LAYOUT.gap +
		32 +
		300 +
		96;

	test("with every row shown, it's already at its tallest", () => {
		const shown = { quality: true, size: true, back: true };
		expect(dialogHeights(parts, shown, sliderHeight, border)).toEqual({
			height,
			tallestHeight: height,
		});
	});

	test("room is kept for the rows that aren't shown yet", () => {
		const shown = { quality: false, size: false, back: false };
		const quality = 16 + DIALOG_LAYOUT.fieldGap + sliderHeight;
		const size = 58;
		const back = 44 + DIALOG_LAYOUT.actionGap;
		expect(dialogHeights(parts, shown, sliderHeight, border)).toEqual({
			height,
			tallestHeight: height + quality + size + 2 * DIALOG_LAYOUT.rowGap + back,
		});
	});

	test("short content keeps the dialog's smallest height", () => {
		const shown = { quality: false, size: false, back: false };
		expect(
			dialogHeights({ ...parts, controls: 40 }, shown, sliderHeight, border)
				.height,
		).toBe(DIALOG_LAYOUT.minHeight);
	});
});
