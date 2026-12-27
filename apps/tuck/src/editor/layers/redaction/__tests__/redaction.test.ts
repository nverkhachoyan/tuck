/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { createDocumentFromImage } from "../../../document/document";
import { assertNear, drawnAt } from "../../image/__tests__/drawnAt";
import type { ImageLayer } from "../../image/image";
import {
	appendedStrokeEffect,
	createMaskedRedaction,
	effectsEqual,
	flooredRedactionEffect,
	PIXEL_FLOOR_CAPS,
	PIXEL_FLOOR_FACTORS,
} from "../redaction";

const landscape = () =>
	createDocumentFromImage("file:///photo.jpg", 4000, 3000, true);

describe("createMaskedRedaction", () => {
	const image = (rotation: number): ImageLayer => ({
		...(landscape().layers[0] as ImageLayer),
		transform: { x: 500, y: 400, scaleX: 0.5, scaleY: 0.5, rotation },
	});

	test("lands on the part of the image it covers, scaled with it", () => {
		const redaction = createMaskedRedaction(
			image(0),
			"file:///selection.png",
			{ x: 0, y: 0, width: 1000, height: 600 },
			{ type: "blur", radius: 24 },
		);
		// The image's top left corner is at (500 - 1000, 400 - 750).
		assert.deepEqual(redaction.transform, {
			x: -500 + 250,
			y: -350 + 150,
			scaleX: 0.5,
			scaleY: 0.5,
			rotation: 0,
		});
		assert.equal(redaction.width, 1000);
		assert.equal(redaction.height, 600);
		assert.equal(redaction.mask, "file:///selection.png");
	});

	test("turns with the image", () => {
		const redaction = createMaskedRedaction(
			image(Math.PI / 2),
			"m",
			{ x: 2000, y: 0, width: 2000, height: 1500 },
			{ type: "blur", radius: 24 },
		);
		// Its center is 1000 right and 750 up of the image's, before scaling;
		// turned a quarter clockwise, that's 375 right and 500 down.
		assert.equal(redaction.transform.rotation, Math.PI / 2);
		assert.ok(Math.abs(redaction.transform.x - 875) < 1e-9);
		assert.ok(Math.abs(redaction.transform.y - 900) < 1e-9);
	});
});

describe("createMaskedRedaction on a framed photo", () => {
	const black = { type: "solid", color: "#000000" } as const;
	const crop = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 };
	const chrome = { style: "macos", theme: "light" } as const;
	const framed = (extra: Partial<ImageLayer> = {}): ImageLayer => ({
		...(createDocumentFromImage("file:///a.png", 1280, 800, true)
			.layers[0] as ImageLayer),
		...extra,
	});
	// Over the pixel (500, 300), given in the image as it shows.
	const redact = (image: ImageLayer) =>
		createMaskedRedaction(
			image,
			"file:///mask.png",
			{
				x: (image.flipped ? image.width - 500 : 500) - 20,
				y: (image.flippedY ? image.height - 300 : 300) - 10,
				width: 40,
				height: 20,
			},
			black,
		);

	test("lands below the window bar", () => {
		const redaction = createMaskedRedaction(
			framed({ chrome }),
			"file:///mask.png",
			{ x: 590, y: 380, width: 100, height: 40 },
			black,
		);
		assertNear(redaction.transform, { x: 640, y: 427 });
	});

	test("lies over its pixels, with a bar, a crop, flips, a turn and a scale", () => {
		const transform = { x: 700, y: 500, scaleX: 1.5, scaleY: 2, rotation: 0.4 };
		for (const frame of [{ chrome }, { crop }, { chrome, crop }]) {
			for (const flips of [
				{},
				{ flipped: true },
				{ flippedY: true },
				{ flipped: true, flippedY: true },
			]) {
				const image = framed({ ...frame, ...flips, transform });
				assertNear(redact(image).transform, drawnAt(image, { x: 500, y: 300 }));
			}
		}
	});
});

describe("effectsEqual", () => {
	const black = { type: "solid", color: "#000000" } as const;
	const blur = { type: "blur", radius: 16 } as const;
	const pixels = { type: "pixelate", size: 16 } as const;

	test("matches a copy of each effect", () => {
		for (const effect of [black, blur, pixels]) {
			assert.equal(effectsEqual(effect, { ...effect }), true);
		}
	});

	test("tells apart another setting or another effect", () => {
		assert.equal(effectsEqual(black, { ...black, color: "#FFFFFF" }), false);
		assert.equal(effectsEqual(blur, { ...blur, radius: 24 }), false);
		assert.equal(effectsEqual(pixels, { ...pixels, size: 8 }), false);
		assert.equal(effectsEqual(blur, pixels), false, "the same number");
		assert.equal(effectsEqual(pixels, blur), false);
		assert.equal(effectsEqual(black, blur), false);
	});
});

describe("flooredRedactionEffect and appendedStrokeEffect", () => {
	test("floors pixelate and blur effects above their crossover and leaves solid alone", () => {
		const small = { type: "pixelate" as const, size: 35 };
		assert.equal(flooredRedactionEffect(small, 1, 20), small);
		assert.deepEqual(flooredRedactionEffect(small, 1, 120), {
			type: "pixelate",
			size: PIXEL_FLOOR_FACTORS[1] * 120,
		});
		assert.deepEqual(flooredRedactionEffect(small, 1, 1000), {
			type: "pixelate",
			size: PIXEL_FLOOR_CAPS[1],
		});
		const solid = { type: "solid" as const, color: "#000000" };
		assert.equal(flooredRedactionEffect(solid, 1, 500), solid);
	});

	test("strengthens brushed pixelate and blur only for a wider matching pen stroke", () => {
		const base = { type: "pixelate" as const, size: 35 };
		const wider = { type: "pixelate" as const, size: 154 };
		assert.deepEqual(appendedStrokeEffect(base, "pen", wider), wider);
		assert.equal(
			appendedStrokeEffect(wider, "pen", base),
			wider,
			"narrower stroke keeps existing size",
		);
		assert.equal(
			appendedStrokeEffect(base, "eraser", wider),
			base,
			"eraser keeps existing size",
		);
		assert.equal(
			appendedStrokeEffect(base, "pen", { type: "blur", radius: 200 }),
			base,
			"other effect keeps existing size",
		);
	});
});
