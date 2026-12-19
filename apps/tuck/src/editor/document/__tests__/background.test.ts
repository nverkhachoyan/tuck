/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	backgroundLabel,
	backgroundsEqual,
	DEFAULT_FRAME_BACKGROUND,
	GRADIENT_PRESETS,
	gradientCss,
	gradientEndpoints,
	isDocumentBackground,
	isLinearGradientBackground,
	type LinearGradientBackground,
	matchingGradientPreset,
	normalizeDocumentBackground,
	normalizeGradientAngle,
} from "../background";

const near = (actual: number, expected: number, epsilon = 1e-6) =>
	assert.ok(
		Math.abs(actual - expected) <= epsilon,
		`expected ${actual} ≈ ${expected}`,
	);

describe("normalizeGradientAngle", () => {
	test("wraps finite degrees into [0, 360) and handles non-finite inputs", () => {
		assert.equal(normalizeGradientAngle(0), 0);
		assert.equal(normalizeGradientAngle(-0), 0);
		assert.equal(normalizeGradientAngle(135), 135);
		assert.equal(normalizeGradientAngle(360), 0);
		assert.equal(normalizeGradientAngle(495), 135);
		assert.equal(normalizeGradientAngle(-45), 315);
		assert.equal(normalizeGradientAngle(-360), 0);
		assert.equal(normalizeGradientAngle(Number.NaN), 0);
		assert.equal(normalizeGradientAngle(Number.POSITIVE_INFINITY), 0);
	});
});

describe("gradientEndpoints", () => {
	test("matches CSS linear-gradient endpoints on square and rectangular boxes", () => {
		// 0°: bottom -> top
		const up = gradientEndpoints(0, 200, 100);
		near(up.start.x, 100);
		near(up.start.y, 100);
		near(up.end.x, 100);
		near(up.end.y, 0);

		// 90°: left -> right
		const right = gradientEndpoints(90, 200, 100);
		near(right.start.x, 0);
		near(right.start.y, 50);
		near(right.end.x, 200);
		near(right.end.y, 50);

		// 180°: top -> bottom
		const down = gradientEndpoints(180, 200, 100);
		near(down.start.x, 100);
		near(down.start.y, 0);
		near(down.end.x, 100);
		near(down.end.y, 100);

		// 135° on square: top-left -> bottom-right
		const diagSquare = gradientEndpoints(135, 100, 100);
		near(diagSquare.start.x, 0);
		near(diagSquare.start.y, 0);
		near(diagSquare.end.x, 100);
		near(diagSquare.end.y, 100);

		// 135° on 200x100: CSS Images L3 exact gradient line
		const diagRect = gradientEndpoints(135, 200, 100);
		near(diagRect.start.x, 25);
		near(diagRect.start.y, -25);
		near(diagRect.end.x, 175);
		near(diagRect.end.y, 125);
	});
});

describe("isLinearGradientBackground & isDocumentBackground", () => {
	test("accepts null, solid strings, and valid 2-stop or 3-stop linear gradients", () => {
		assert.equal(isDocumentBackground(null), true);
		assert.equal(isDocumentBackground("#FFFFFF"), true);
		assert.equal(isDocumentBackground("#123abc"), true);

		const twoStop: LinearGradientBackground = {
			type: "linear",
			angle: 135,
			colors: ["#2F6BFF", "#38C6F4"],
		};
		const threeStop: LinearGradientBackground = {
			type: "linear",
			angle: 45,
			colors: ["#FF6B6B", "#FF9F43", "#FFD166"],
		};
		assert.equal(isLinearGradientBackground(twoStop), true);
		assert.equal(isDocumentBackground(twoStop), true);
		assert.equal(isLinearGradientBackground(threeStop), true);
		assert.equal(isDocumentBackground(threeStop), true);
	});

	test("rejects malformed backgrounds and invalid gradients", () => {
		const bad: unknown[] = [
			undefined,
			42,
			"",
			{},
			{ type: "radial", angle: 0, colors: ["#FFFFFF", "#000000"] },
			{ type: "linear", angle: Number.NaN, colors: ["#FFFFFF", "#000000"] },
			{ type: "linear", angle: 90, colors: ["#FFFFFF"] },
			{
				type: "linear",
				angle: 90,
				colors: ["#111111", "#222222", "#333333", "#444444"],
			},
			{ type: "linear", angle: 90, colors: ["#FFF", "#000000"] },
			{ type: "linear", angle: 90, colors: ["red", "#000000"] },
		];
		for (const candidate of bad) {
			assert.equal(isLinearGradientBackground(candidate), false);
			assert.equal(isDocumentBackground(candidate), false);
		}
	});
});

describe("backgroundsEqual & normalizeDocumentBackground", () => {
	test("compares null, solid colors, and gradients with angle wrap and stop case-insensitivity", () => {
		assert.equal(backgroundsEqual(null, null), true);
		assert.equal(backgroundsEqual("#ffffff", "#FFFFFF"), true);
		assert.equal(backgroundsEqual("#FFFFFF", null), false);
		assert.equal(
			backgroundsEqual(
				{ type: "linear", angle: -45, colors: ["#2f6bff", "#38c6f4"] },
				{ type: "linear", angle: 315, colors: ["#2F6BFF", "#38C6F4"] },
			),
			true,
		);
		assert.equal(
			backgroundsEqual(
				{ type: "linear", angle: 135, colors: ["#2F6BFF", "#38C6F4"] },
				{ type: "linear", angle: 90, colors: ["#2F6BFF", "#38C6F4"] },
			),
			false,
		);
		assert.equal(
			backgroundsEqual(
				{ type: "linear", angle: 135, colors: ["#2F6BFF", "#38C6F4"] },
				{
					type: "linear",
					angle: 135,
					colors: ["#2F6BFF", "#38C6F4", "#FFFFFF"],
				},
			),
			false,
		);
		assert.equal(
			backgroundsEqual("#2F6BFF", {
				type: "linear",
				angle: 135,
				colors: ["#2F6BFF", "#38C6F4"],
			}),
			false,
		);
	});

	test("normalizes gradient angle and uppercases hex stops", () => {
		assert.deepEqual(
			normalizeDocumentBackground({
				type: "linear",
				angle: 495,
				colors: ["#2f6bff", "#38c6f4"],
			}),
			{
				type: "linear",
				angle: 135,
				colors: ["#2F6BFF", "#38C6F4"],
			},
		);
		assert.equal(normalizeDocumentBackground(null), null);
		assert.equal(normalizeDocumentBackground("#FFFFFF"), "#FFFFFF");
	});
});

describe("GRADIENT_PRESETS, gradientCss & backgroundLabel", () => {
	test("ships 8 distinct valid presets and matches/formats labels cleanly", () => {
		assert.equal(GRADIENT_PRESETS.length, 8);
		const ids = new Set(GRADIENT_PRESETS.map((preset) => preset.id));
		assert.equal(ids.size, 8);
		for (const preset of GRADIENT_PRESETS) {
			assert.equal(isLinearGradientBackground(preset.background), true);
			assert.equal(matchingGradientPreset(preset.background), preset);
			assert.equal(backgroundLabel(preset.background), preset.name);
		}
		assert.equal(
			backgroundsEqual(
				DEFAULT_FRAME_BACKGROUND,
				GRADIENT_PRESETS[0].background,
			),
			true,
		);
		assert.equal(
			gradientCss({
				type: "linear",
				angle: 495,
				colors: ["#2F6BFF", "#38C6F4"],
			}),
			"linear-gradient(135deg, #2F6BFF, #38C6F4)",
		);
		assert.equal(backgroundLabel(null), "Transparent");
		assert.equal(backgroundLabel("#ffffff"), "White");
		assert.equal(backgroundLabel("#000000"), "Black");
		assert.equal(backgroundLabel("#2f6bff"), "#2F6BFF");
		assert.equal(
			backgroundLabel({
				type: "linear",
				angle: 225,
				colors: ["#112233", "#445566"],
			}),
			"Gradient 225°",
		);
	});
});
