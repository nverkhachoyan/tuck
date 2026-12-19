/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { GRADIENT_PRESETS } from "@/editor/core";
import {
	checkCanvasSize,
	DEFAULT_CUSTOM_SIZE,
	newCanvasStart,
	parseCanvasFill,
	parseCustomSize,
} from "../canvasSize";

describe("checkCanvasSize", () => {
	test("accepts sides within the limits", () => {
		assert.deepEqual(checkCanvasSize("1200", "630"), {
			size: { width: 1200, height: 630 },
			problem: null,
		});
		assert.deepEqual(checkCanvasSize("16", "8192").size, {
			width: 16,
			height: 8192,
		});
	});

	test("waits without a problem while a field is empty", () => {
		assert.deepEqual(checkCanvasSize("", "800"), {
			size: null,
			problem: null,
		});
	});

	test("rejects a side out of range", () => {
		for (const [width, height] of [
			["15", "800"],
			["800", "8193"],
			["0", "0"],
		]) {
			const check = checkCanvasSize(width, height);
			assert.equal(check.size, null);
			assert.match(check.problem ?? "", /16 to 8,192 pixels/);
		}
	});

	test("rejects more pixels than a photo can have", () => {
		const check = checkCanvasSize("8000", "4000");
		assert.equal(check.size, null);
		assert.equal(check.problem, "That's 32 megapixels. The most is 25.");
		assert.notEqual(checkCanvasSize("5000", "5000").size, null);
	});
});

describe("parseCustomSize", () => {
	test("keeps a valid saved size", () => {
		assert.deepEqual(parseCustomSize({ width: 640, height: 480 }), {
			width: 640,
			height: 480,
		});
	});

	test("falls back to the default for anything else", () => {
		for (const saved of [
			undefined,
			null,
			"1080",
			{ width: 640 },
			{ width: 1.5, height: 480 },
			{ width: 9000, height: 9000 },
		]) {
			assert.deepEqual(parseCustomSize(saved), DEFAULT_CUSTOM_SIZE);
		}
	});
});

describe("newCanvasStart", () => {
	const portrait = { width: 1080, height: 1350 };

	test("opens with the remembered size and fill", () => {
		assert.deepEqual(
			newCanvasStart(
				{ size: { width: 640, height: 480 }, fill: null },
				portrait,
			),
			{ size: { width: 640, height: 480 }, fill: null },
		);
		assert.deepEqual(
			newCanvasStart(
				{ size: { width: 640, height: 480 }, fill: "#000000" },
				null,
			).fill,
			"#000000",
		);
	});

	test("falls back to the chosen preset, then Square", () => {
		assert.deepEqual(
			newCanvasStart({ size: undefined, fill: undefined }, portrait),
			{
				size: portrait,
				fill: "#FFFFFF",
			},
		);
		assert.deepEqual(
			newCanvasStart({ size: undefined, fill: undefined }, null),
			{
				size: { width: 1080, height: 1080 },
				fill: "#FFFFFF",
			},
		);
	});

	test("ignores invalid stored values", () => {
		for (const size of [{ width: 9, height: 480 }, "640x480", [640, 480], 0]) {
			assert.deepEqual(newCanvasStart({ size, fill: "red" }, portrait), {
				size: portrait,
				fill: "#FFFFFF",
			});
		}
	});

	test("persists custom solid hex colors and linear gradients", () => {
		assert.equal(parseCanvasFill("#2f6bff"), "#2F6BFF");
		assert.deepEqual(parseCanvasFill(GRADIENT_PRESETS[3].background), {
			type: "linear",
			angle: 135,
			colors: ["#2F6BFF", "#38C6F4"],
		});
		assert.deepEqual(
			newCanvasStart(
				{
					size: { width: 1080, height: 1080 },
					fill: {
						type: "linear",
						angle: 495,
						colors: ["#ff6b6b", "#ff9f43", "#ffd166"],
					},
				},
				null,
			).fill,
			{
				type: "linear",
				angle: 135,
				colors: ["#FF6B6B", "#FF9F43", "#FFD166"],
			},
		);
		assert.equal(
			parseCanvasFill({ type: "linear", angle: 90, colors: ["#FFFFFF"] }),
			"#FFFFFF",
		);
	});
});
