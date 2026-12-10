/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { cardBeside, editorFrame } from "../editorFrame.ts";

describe("editorFrame", () => {
	test("a phone keeps the dock", () => {
		assert.deepEqual(editorFrame(390), { layersBeside: false, wide: false });
	});

	test("a medium window puts the layers beside the canvas and keeps the dock", () => {
		assert.deepEqual(editorFrame(900), { layersBeside: true, wide: false });
	});

	test("a window 1024 points wide or more takes the wide layout, whatever its height", () => {
		// A 13-inch laptop's browser, an iPad Pro 13-inch in landscape, and a
		// desktop window.
		for (const width of [1024, 1280, 1376, 1470, 1680]) {
			assert.equal(editorFrame(width).wide, true, `${width}`);
		}
	});
});

describe("cardBeside", () => {
	const inset = { left: 100, right: 8, bottom: 0 };
	const card = { cardWidth: 320, gap: 8 };

	test("a tall screenshot on a wide window takes the card at its side", () => {
		const left = cardBeside({
			documentSize: { width: 1170, height: 2532 },
			stage: { width: 1440, height: 844 },
			inset,
			...card,
		});
		// Fitted 820 tall, so 820 * 1170 / 2532 wide, centered in 1332 from 100.
		const photoWidth = (820 * 1170) / 2532;
		const photoRight = 100 + (1332 - photoWidth) / 2 + photoWidth;
		assert.ok(left !== null);
		assert.ok(Math.abs(left - (photoRight + 8)) < 1e-9);
		assert.ok(left + 320 <= 100 + 1332);
	});

	test("a landscape photo keeps the card along the bottom", () => {
		assert.equal(
			cardBeside({
				documentSize: { width: 4000, height: 3000 },
				stage: { width: 1440, height: 844 },
				inset,
				...card,
			}),
			null,
		);
	});

	test("a side too narrow for the card keeps it along the bottom", () => {
		assert.equal(
			cardBeside({
				documentSize: { width: 1000, height: 1000 },
				stage: { width: 1440, height: 844 },
				inset: { ...inset, right: 368 },
				...card,
			}),
			null,
		);
	});

	test("an unmeasured stage keeps the card along the bottom", () => {
		assert.equal(
			cardBeside({
				documentSize: { width: 1000, height: 3000 },
				stage: { width: 0, height: 0 },
				inset,
				...card,
			}),
			null,
		);
	});
});
