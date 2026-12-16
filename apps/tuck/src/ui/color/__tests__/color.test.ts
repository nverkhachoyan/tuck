/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	averageColor,
	contrastRatio,
	hexToHsv,
	hsvToHex,
	hsvToTone,
	isHexColor,
	mixColors,
	parseTypedHex,
	toneGradientCss,
	toneToHsv,
} from "../color";

describe("isHexColor", () => {
	test("is true only for #RRGGBB", () => {
		assert.equal(isHexColor("#0A84FF"), true);
		assert.equal(isHexColor("#0a84ff"), true);
		for (const value of ["#FFF", "0A84FF", "red", "", null, 0x0a84ff]) {
			assert.equal(isHexColor(value), false);
		}
	});
});

describe("averageColor", () => {
	test("averages opaque pixels evenly", () => {
		const pixels = [255, 0, 0, 255, 0, 0, 255, 255];
		assert.equal(averageColor(pixels), "#800080");
	});

	test("counts each pixel as much as it's opaque", () => {
		// A faint white pixel barely lightens an opaque black one.
		const pixels = [0, 0, 0, 255, 255, 255, 255, 0, 255, 255, 255, 51];
		assert.equal(averageColor(pixels), "#2B2B2B");
	});

	test("is null when every pixel is transparent", () => {
		assert.equal(averageColor([255, 0, 0, 0, 0, 255, 0, 0]), null);
		assert.equal(averageColor([]), null);
	});
});

describe("mixColors", () => {
	test("moves from one color toward another", () => {
		assert.equal(mixColors("#FF0000", "#FFFFFF", 0), "#FF0000");
		assert.equal(mixColors("#FF0000", "#FFFFFF", 0.5), "#FF8080");
		assert.equal(mixColors("#FF0000", "#FFFFFF", 1), "#FFFFFF");
	});

	test("leaves a color it can't read as it is", () => {
		assert.equal(mixColors("red", "#FFFFFF", 0.5), "red");
	});
});

describe("contrastRatio", () => {
	test("spans 1 for the same color to 21 for black on white", () => {
		assert.equal(contrastRatio("#777777", "#777777"), 1);
		assert.equal(contrastRatio("#000000", "#FFFFFF"), 21);
		assert.equal(contrastRatio("#FFFFFF", "#000000"), 21);
	});

	test("matches WCAG's figure for a mid gray on white", () => {
		assert.equal(contrastRatio("#767676", "#FFFFFF").toFixed(2), "4.54");
	});

	test("is 1 for a color that isn't #RRGGBB", () => {
		assert.equal(contrastRatio("red", "#FFFFFF"), 1);
	});
});

describe("hsvToHex", () => {
	test("makes the primaries and secondaries around the hue circle", () => {
		const hues = [0, 60, 120, 180, 240, 300, 360].map((hue) =>
			hsvToHex({ hue, saturation: 1, value: 1 }),
		);
		assert.deepEqual(hues, [
			"#FF0000",
			"#FFFF00",
			"#00FF00",
			"#00FFFF",
			"#0000FF",
			"#FF00FF",
			"#FF0000",
		]);
	});

	test("fades to white without saturation, and to black without value", () => {
		assert.equal(hsvToHex({ hue: 200, saturation: 0, value: 1 }), "#FFFFFF");
		assert.equal(hsvToHex({ hue: 200, saturation: 1, value: 0 }), "#000000");
		assert.equal(hsvToHex({ hue: 0, saturation: 0, value: 0.5 }), "#808080");
	});
});

describe("hexToHsv", () => {
	test("round-trips a color through HSV", () => {
		for (const hex of ["#FF3B30", "#FFD60A", "#34C759", "#0A84FF", "#6B2FA0"]) {
			const hsv = hexToHsv(hex);
			assert.ok(hsv);
			assert.equal(hsvToHex(hsv), hex);
		}
	});

	test("reads either case", () => {
		assert.deepEqual(hexToHsv("#0a84ff"), hexToHsv("#0A84FF"));
	});

	test("gives grays the fallback hue", () => {
		assert.deepEqual(hexToHsv("#FFFFFF", 210), {
			hue: 210,
			saturation: 0,
			value: 1,
		});
		assert.deepEqual(hexToHsv("#000000", 30), {
			hue: 30,
			saturation: 0,
			value: 0,
		});
	});

	test("is null for anything but #RRGGBB", () => {
		for (const text of ["", "red", "#FFF", "#GGGGGG", "FF3B30"]) {
			assert.equal(hexToHsv(text), null);
		}
	});
});

describe("parseTypedHex", () => {
	test("reads six digits, with or without the #, in either case", () => {
		assert.equal(parseTypedHex("#0a84ff"), "#0A84FF");
		assert.equal(parseTypedHex("0A84FF"), "#0A84FF");
		assert.equal(parseTypedHex("  #0a84FF "), "#0A84FF");
	});

	test("doubles each of three digits, as CSS does", () => {
		assert.equal(parseTypedHex("#f80"), "#FF8800");
		assert.equal(parseTypedHex("abc"), "#AABBCC");
	});

	test("is null for anything else", () => {
		for (const text of ["", "#", "#12345", "#1234567", "#GG0000", "red"]) {
			assert.equal(parseTypedHex(text), null);
		}
	});
});

describe("tone math", () => {
	test("round-trips tone values through HSV", () => {
		for (const tone of [0, 0.25, 0.5, 0.75, 1]) {
			const hsv = toneToHsv(180, tone);
			const roundTrip = hsvToTone(hsv);
			assert.ok(
				Math.abs(roundTrip - tone) < 1e-6,
				`Expected ${tone}, got ${roundTrip}`,
			);
		}
	});

	test("maps white, pure hue, and black to 0, 0.5, and 1", () => {
		assert.equal(hsvToHex(toneToHsv(0, 0)), "#FFFFFF");
		assert.equal(hsvToHex(toneToHsv(0, 0.5)), "#FF0000");
		assert.equal(hsvToHex(toneToHsv(0, 1)), "#000000");

		assert.equal(hsvToTone({ hue: 0, saturation: 0, value: 1 }), 0);
		assert.equal(hsvToTone({ hue: 0, saturation: 1, value: 1 }), 0.5);
		assert.equal(hsvToTone({ hue: 0, saturation: 1, value: 0 }), 1);
		assert.equal(hsvToTone({ hue: 0, saturation: 0, value: 0 }), 1);
	});

	test("maps grays to inverse brightness smoothly", () => {
		const midGray = hexToHsv("#808080");
		assert.ok(midGray);
		assert.ok(Math.abs(hsvToTone(midGray) - 0.5) < 0.01);

		const darkGray = hexToHsv("#1A1A1A");
		assert.ok(darkGray);
		assert.ok(Math.abs(hsvToTone(darkGray) - 0.9) < 0.01);
	});

	test("clamps out-of-range tones to [0, 1]", () => {
		assert.deepEqual(toneToHsv(100, -0.5), toneToHsv(100, 0));
		assert.deepEqual(toneToHsv(100, 1.5), toneToHsv(100, 1));
	});

	test("formats CSS tone gradient with opaque stops", () => {
		assert.equal(
			toneGradientCss("#0A84FF"),
			"linear-gradient(to right, #FFFFFF 0%, #0A84FF 50%, #000000 100%)",
		);
	});
});
