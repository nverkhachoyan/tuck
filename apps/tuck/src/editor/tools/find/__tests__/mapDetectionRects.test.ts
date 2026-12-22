/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import type { ImageLayer } from "../../../layers/image/image";
import { mapDetectionRects, mapWordRects } from "../mapDetectionRects";

const close = (actual: number, expected: number) =>
	assert.ok(
		Math.abs(actual - expected) < 1e-9,
		`expected ${actual} to be close to ${expected}`,
	);

function image(overrides: Partial<ImageLayer> = {}): ImageLayer {
	return {
		type: "image",
		id: "photo",
		uri: "file:///photo.jpg",
		width: 100,
		height: 80,
		flipped: false,
		opaque: true,
		transform: { x: 200, y: 100, scaleX: 2, scaleY: 3, rotation: 0 },
		hidden: false,
		locked: true,
		...overrides,
	};
}

describe("mapDetectionRects", () => {
	test("maps image pixels through move, nonuniform scale, and rotation", () => {
		const [mapped] = mapDetectionRects(
			image({
				transform: {
					x: 200,
					y: 100,
					scaleX: 2,
					scaleY: 3,
					rotation: Math.PI / 2,
				},
			}),
			[{ x: 20, y: 10, width: 20, height: 10 }],
			{ width: 500, height: 500 },
			"text",
		);
		close(mapped.transform.x, 275);
		close(mapped.transform.y, 60);
		close(mapped.width, 84);
		close(mapped.height, 42);
		close(mapped.transform.rotation, Math.PI / 2);
	});

	test("maps and clips detections inside a cropped, flipped and flippedY layer", () => {
		const cropped = image({
			width: 100,
			height: 80,
			crop: { x: 0.2, y: 0.25, width: 0.5, height: 0.5 },
			flipped: true,
			flippedY: true,
			transform: { x: 200, y: 100, scaleX: 2, scaleY: 2, rotation: 0 },
		});
		const [inside] = mapDetectionRects(
			cropped,
			[{ x: 40, y: 35, width: 10, height: 8 }],
			{ width: 500, height: 500 },
			"faces",
		);
		close(inside.transform.x, 200);
		close(inside.transform.y, 102);
		close(inside.width, 25.6);
		close(inside.height, 21.76);

		assert.deepEqual(
			mapDetectionRects(
				cropped,
				[{ x: 0, y: 0, width: 10, height: 10 }],
				{ width: 500, height: 500 },
				"faces",
			),
			[],
		);

		const [straddling] = mapDetectionRects(
			cropped,
			[{ x: 18, y: 18, width: 10, height: 10 }],
			{ width: 500, height: 500 },
			"faces",
		);
		// Padded to 16.6..29.4 by 16.2..29.8, then clipped to the crop 20..70 by 20..60.
		close(straddling.transform.x, 240.6);
		close(straddling.transform.y, 130.2);
		close(straddling.width, 18.8);
		close(straddling.height, 19.6);
	});

	test("mirrors the region with a flipped image", () => {
		const [mapped] = mapDetectionRects(
			image({
				height: 100,
				flipped: true,
				transform: { x: 50, y: 50, scaleX: 1, scaleY: 1, rotation: 0 },
			}),
			[{ x: 10, y: 20, width: 20, height: 20 }],
			{ width: 100, height: 100 },
			"faces",
		);
		close(mapped.transform.x, 80);
		close(mapped.transform.y, 30);
		close(mapped.width, 25.6);
		close(mapped.height, 27.2);
	});

	test("follows an arbitrary straighten angle", () => {
		const rotation = 0.23;
		const [mapped] = mapDetectionRects(
			image({
				transform: { x: 200, y: 100, scaleX: 2, scaleY: 3, rotation },
			}),
			[{ x: 20, y: 10, width: 20, height: 10 }],
			{ width: 500, height: 500 },
			"text",
		);
		close(mapped.width, 84);
		close(mapped.height, 42);
		close(mapped.transform.rotation, rotation);
	});

	test("trims a partly cropped region and drops one outside the canvas", () => {
		const cropped = image({
			height: 100,
			transform: { x: 50, y: 50, scaleX: 1, scaleY: 1, rotation: 0 },
		});
		const [mapped] = mapDetectionRects(
			cropped,
			[{ x: 80, y: 40, width: 20, height: 20 }],
			{ width: 90, height: 100 },
			"text",
		);
		close(mapped.transform.x, 74);
		close(mapped.width, 32);
		close(mapped.height, 25.6);

		assert.deepEqual(
			mapDetectionRects(
				image({
					transform: {
						x: 250,
						y: 250,
						scaleX: 1,
						scaleY: 1,
						rotation: 0,
					},
				}),
				[{ x: 20, y: 20, width: 20, height: 20 }],
				{ width: 100, height: 100 },
				"faces",
			),
			[],
		);
	});

	test("maps rotated and flipped photo regions accurately", () => {
		const transformed = image({
			width: 100,
			height: 100,
			flipped: true,
			transform: {
				x: 200,
				y: 200,
				scaleX: 1,
				scaleY: 1,
				rotation: Math.PI / 2,
			},
		});
		const [mapped] = mapDetectionRects(
			transformed,
			[{ x: 20, y: 30, width: 40, height: 20 }],
			{ width: 500, height: 500 },
			"faces",
		);
		close(mapped.transform.rotation, Math.PI / 2);
		assert.ok(mapped.width > 0 && mapped.height > 0);
	});

	test("text reaches a wide letter past each end of its line", () => {
		const flat = image({
			width: 1000,
			transform: { x: 500, y: 40, scaleX: 1, scaleY: 1, rotation: 0 },
		});
		// "Wendy: Wait for me at the gate" from ML Kit, which left out the W.
		const line = { x: 106, y: 20, width: 619, height: 47 };
		const [mapped] = mapDetectionRects(
			flat,
			[line],
			{ width: 1000, height: 80 },
			"text",
		);
		const left = mapped.transform.x - mapped.width / 2;
		const right = mapped.transform.x + mapped.width / 2;
		assert.ok(left <= 106 - 47, `left edge ${left} misses the W`);
		assert.ok(right >= 725 + 47, `right edge ${right} misses a last letter`);
	});

	test("ignores zero or negative size regions", () => {
		assert.deepEqual(
			mapDetectionRects(
				image(),
				[
					{ x: 10, y: 10, width: 0, height: 20 },
					{ x: 10, y: 10, width: 20, height: -5 },
				],
				{ width: 500, height: 500 },
				"text",
			),
			[],
		);
	});
});

describe("mapWordRects", () => {
	const flat = image({
		width: 1000,
		height: 80,
		transform: { x: 500, y: 40, scaleX: 1, scaleY: 1, rotation: 0 },
	});
	const document = { width: 1000, height: 80 };
	const edges = ({
		width,
		height,
		transform,
	}: {
		width: number;
		height: number;
		transform: { x: number; y: number };
	}) => ({
		left: transform.x - width / 2,
		right: transform.x + width / 2,
		top: transform.y - height / 2,
		bottom: transform.y + height / 2,
	});
	// "Gate code is 4471", the line a little taller than its words.
	const line = { x: 100, y: 20, width: 400, height: 40 };
	const words = [
		{ x: 100, y: 24, width: 100, height: 32 },
		{ x: 210, y: 24, width: 100, height: 32 },
		{ x: 320, y: 24, width: 60, height: 32 },
		{ x: 390, y: 24, width: 110, height: 32 },
	];

	test("reaches the line's top and bottom, padded as the line is", () => {
		const [, code] = mapWordRects(flat, line, words, document).map(edges);
		close(code.top, 20 - 40 * 0.14);
		close(code.bottom, 60 + 40 * 0.14);
	});

	test("pads like the line at its ends and meets its neighbors between", () => {
		const [gate, code, is, pin] = mapWordRects(flat, line, words, document).map(
			edges,
		);
		close(gate.left, 100 - 40 * 1.1);
		close(pin.right, 500 + 40 * 1.1);
		close(code.left, 210 - 8);
		close(code.right, 310 + 8);
		assert.ok(gate.right >= code.left - 1e-9, "a gap between words");
		assert.ok(is.right >= pin.left - 1e-9, "a gap between words");
		assert.ok(code.right < is.left + 10, "a word covers its neighbor");
	});

	test("keeps each word's index, dropping one outside the canvas", () => {
		const cropped = mapWordRects(flat, line, words, { width: 300, height: 80 });
		assert.deepEqual(
			cropped.map(({ sourceIndex }) => sourceIndex),
			[0, 1],
		);
	});
});

describe("mapDetectionRects on a photo with a window", () => {
	test("lands below the bar", () => {
		const [mapped] = mapDetectionRects(
			image({
				width: 1280,
				height: 800,
				chrome: { style: "macos", theme: "light" },
				transform: { x: 640, y: 400, scaleX: 1, scaleY: 1, rotation: 0 },
			}),
			[{ x: 600, y: 380, width: 80, height: 40 }],
			{ width: 1280, height: 800 },
			"faces",
		);
		close(mapped.transform.x, 640);
		close(mapped.transform.y, 427);
	});
});
