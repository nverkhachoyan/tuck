/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	BLUR_FLOOR_CAPS,
	BLUR_FLOOR_FACTORS,
	createRedactionBox,
	PIXEL_FLOOR_CAPS,
	PIXEL_FLOOR_FACTORS,
} from "../../layers/redaction/redaction";
import {
	BLUR_STRENGTHS,
	changeEffect,
	defaultRedactLook,
	PIXEL_SIZES,
	parseRedactLook,
	redactionEffect,
	sameEffect,
	sharedEffectForLayer,
	sharedRedactLook,
	withEffect,
} from "../redactLook";

const photo = { width: 4000, height: 3000 };
const screenshot = { width: 1600, height: 1000 };

describe("redactionEffect", () => {
	test("blurs at medium strength by default", () => {
		assert.deepEqual(redactionEffect(defaultRedactLook, photo), {
			type: "blur",
			radius: BLUR_STRENGTHS[1] * 3000,
		});
	});

	test("covers with the chosen solid color", () => {
		const look = { ...defaultRedactLook, effect: "solid" as const };
		assert.deepEqual(redactionEffect(look, photo), {
			type: "solid",
			color: "#000000",
		});
	});

	test("blurs by the canvas's shorter side for small lines and floors larger sizes", () => {
		const look = { ...defaultRedactLook, effect: "blur" as const };
		assert.deepEqual(redactionEffect({ ...look, strength: 2 }, photo), {
			type: "blur",
			radius: BLUR_STRENGTHS[2] * 3000,
		});
		// A small 20 px line on 1600×1000 keeps the exact canvas preset.
		assert.deepEqual(redactionEffect(look, screenshot, 20), {
			type: "blur",
			radius: BLUR_STRENGTHS[1] * 1000,
		});
		// A large 80 px box raises the blur radius to its size floor.
		assert.deepEqual(redactionEffect(look, screenshot, 80), {
			type: "blur",
			radius: BLUR_FLOOR_FACTORS[1] * 80,
		});
		// A huge 1000 px box hits each strength's GPU cap while keeping Light < Medium < Strong.
		const capped = [0, 1, 2].map((strength) =>
			redactionEffect({ ...look, strength }, screenshot, 1000),
		);
		assert.deepEqual(
			capped,
			BLUR_FLOOR_CAPS.map((radius) => ({ type: "blur", radius })),
		);
		assert.ok(BLUR_FLOOR_CAPS[0] < BLUR_FLOOR_CAPS[1]);
		assert.ok(BLUR_FLOOR_CAPS[1] < BLUR_FLOOR_CAPS[2]);
	});

	test("pixelates by the canvas's shorter side for small lines and floors larger sizes", () => {
		const look = { ...defaultRedactLook, effect: "pixelate" as const };
		assert.deepEqual(redactionEffect({ ...look, strength: 0 }, photo), {
			type: "pixelate",
			size: PIXEL_SIZES[0] * 3000,
		});
		// A small 20 px line on 1600×1000 keeps the exact canvas preset.
		assert.deepEqual(redactionEffect(look, screenshot, 20), {
			type: "pixelate",
			size: PIXEL_SIZES[1] * 1000,
		});
		// A large 80 px box raises the pixel size to its size floor.
		assert.deepEqual(redactionEffect(look, screenshot, 80), {
			type: "pixelate",
			size: PIXEL_FLOOR_FACTORS[1] * 80,
		});
		// A huge 1000 px box hits each strength's cap while keeping Light < Medium < Strong.
		const capped = [0, 1, 2].map((strength) =>
			redactionEffect({ ...look, strength }, screenshot, 1000),
		);
		assert.deepEqual(
			capped,
			PIXEL_FLOOR_CAPS.map((size) => ({ type: "pixelate", size })),
		);
		assert.ok(PIXEL_FLOOR_CAPS[0] < PIXEL_FLOOR_CAPS[1]);
		assert.ok(PIXEL_FLOOR_CAPS[1] < PIXEL_FLOOR_CAPS[2]);
	});
});

describe("withEffect", () => {
	test("shows a blur just short of a strength as that one, keeping the rest", () => {
		const look = { ...defaultRedactLook, color: "#FFD60A", tool: "brush" };
		const shown = withEffect(
			look,
			{ type: "blur", radius: BLUR_STRENGTHS[2] * 3000 * 0.95 },
			photo,
		);
		assert.deepEqual(shown, { ...look, effect: "blur", strength: 2 });
	});

	test("shows pixels as the strength they reach", () => {
		const shown = withEffect(
			defaultRedactLook,
			{ type: "pixelate", size: PIXEL_SIZES[1] * 3000 * 1.1 },
			photo,
		);
		assert.deepEqual(shown, {
			...defaultRedactLook,
			effect: "pixelate",
			strength: 1,
		});
	});

	test("keeps Light, Medium, and Strong distinct on large and capped boxes", () => {
		for (const effectType of ["blur", "pixelate"] as const) {
			for (const boxHeight of [20, 120, 800]) {
				for (const strength of [0, 1, 2]) {
					const effect = redactionEffect(
						{ ...defaultRedactLook, effect: effectType, strength },
						screenshot,
						boxHeight,
					);
					const shown = withEffect(
						defaultRedactLook,
						effect,
						screenshot,
						boxHeight,
					);
					assert.equal(shown.effect, effectType);
					assert.equal(shown.strength, strength);
				}
			}
		}
	});

	test("maps an old saved canvas-preset size on a large box to Light", () => {
		const oldBlur = { type: "blur" as const, radius: 16 };
		assert.equal(
			withEffect(defaultRedactLook, oldBlur, screenshot, 120).strength,
			0,
		);
		const oldPixels = { type: "pixelate" as const, size: 35 };
		assert.equal(
			withEffect(defaultRedactLook, oldPixels, screenshot, 120).strength,
			0,
		);
	});

	test("comes back to the same effect", () => {
		for (const effect of [
			{ type: "solid", color: "#FFD60A" },
			{ type: "blur", radius: BLUR_STRENGTHS[0] * 3000 },
			{ type: "pixelate", size: PIXEL_SIZES[2] * 3000 },
		] as const) {
			const shown = withEffect(defaultRedactLook, effect, photo);
			assert.deepEqual(redactionEffect(shown, photo), effect);
		}
	});
});

describe("sameEffect", () => {
	test("ignores the other effect's settings", () => {
		const solid = { ...defaultRedactLook, effect: "solid" as const };
		assert.ok(sameEffect(solid, { ...solid, strength: 0 }));
		assert.ok(!sameEffect(solid, { ...solid, color: "#FFFFFF" }));
		assert.ok(!sameEffect(solid, { ...solid, effect: "blur" }));
		const blur = defaultRedactLook;
		assert.ok(sameEffect(blur, { ...blur, color: "#FFFFFF" }));
		assert.ok(!sameEffect(blur, { ...blur, strength: 2 }));
		assert.ok(!sameEffect(blur, { ...blur, effect: "pixelate" }));
	});
});

describe("changeEffect", () => {
	const strong = BLUR_STRENGTHS[2] * 3000;
	const enlarged = { type: "blur", radius: strong * 4 } as const;
	const shown = withEffect(defaultRedactLook, enlarged, photo);

	test("shows an effect enlarged past Strong as Strong", () => {
		assert.equal(shown.strength, 2);
	});

	test("keeps it when the strength shown is picked, or something else changes", () => {
		for (const change of [{ strength: 2 }, { effect: "blur" as const }, {}]) {
			const next = { ...shown, tool: "brush", ...change };
			assert.equal(changeEffect(enlarged, shown, next, photo), enlarged);
		}
	});

	test("doesn't show one enlarged between two strengths as the stronger, which can still be picked", () => {
		const effect = {
			type: "blur",
			radius: BLUR_STRENGTHS[0] * 3000 * 1.6,
		} as const;
		const before = withEffect(defaultRedactLook, effect, photo);
		assert.equal(before.strength, 0);
		assert.deepEqual(
			changeEffect(effect, before, { ...before, strength: 1 }, photo),
			{ type: "blur", radius: BLUR_STRENGTHS[1] * 3000 },
		);
	});

	test("takes a weaker strength when one is picked", () => {
		assert.deepEqual(
			changeEffect(enlarged, shown, { ...shown, strength: 0 }, photo),
			{ type: "blur", radius: BLUR_STRENGTHS[0] * 3000 },
		);
	});

	test("applies the chosen strength's size floor on a large box", () => {
		const oldSavedBlur = { type: "blur" as const, radius: 16 };
		const beforeBlur = withEffect(
			defaultRedactLook,
			oldSavedBlur,
			screenshot,
			120,
		);
		assert.equal(beforeBlur.strength, 0);
		assert.deepEqual(
			changeEffect(
				oldSavedBlur,
				beforeBlur,
				{ ...beforeBlur, strength: 1 },
				screenshot,
				120,
			),
			{ type: "blur", radius: BLUR_FLOOR_FACTORS[1] * 120 },
		);

		const oldSavedPixels = { type: "pixelate" as const, size: 35 };
		const beforePixels = withEffect(
			defaultRedactLook,
			oldSavedPixels,
			screenshot,
			120,
		);
		assert.equal(beforePixels.strength, 0);
		assert.deepEqual(
			changeEffect(
				oldSavedPixels,
				beforePixels,
				{ ...beforePixels, strength: 1 },
				screenshot,
				120,
			),
			{ type: "pixelate", size: PIXEL_FLOOR_FACTORS[1] * 120 },
		);
	});

	test("goes as far past the strength in another effect", () => {
		const pixels = changeEffect(
			enlarged,
			shown,
			{ ...shown, effect: "pixelate" },
			photo,
		);
		assert.ok(pixels.type === "pixelate");
		assert.ok(Math.abs(pixels.size - PIXEL_SIZES[2] * 3000 * 4) < 1e-9);
	});

	test("takes the strength itself from an effect short of it, or from a color", () => {
		const next = { ...defaultRedactLook, effect: "pixelate" as const };
		const medium = { type: "pixelate", size: PIXEL_SIZES[1] * 3000 };
		for (const effect of [
			{ type: "blur", radius: BLUR_STRENGTHS[1] * 3000 * 0.95 },
			{ type: "solid", color: "#000000" },
		] as const) {
			const before = withEffect(defaultRedactLook, effect, photo);
			assert.deepEqual(changeEffect(effect, before, next, photo), medium);
		}
	});
});

describe("sharedRedactLook and sharedEffectForLayer", () => {
	const small = createRedactionBox(
		{ x: 0, y: 0, width: 200, height: 20 },
		redactionEffect(defaultRedactLook, screenshot, 20),
	);
	const tall = createRedactionBox(
		{ x: 0, y: 100, width: 600, height: 120 },
		redactionEffect(defaultRedactLook, screenshot, 120),
	);

	test("reports boxes of different heights at the same strength as shared", () => {
		assert.deepEqual(
			sharedRedactLook([small, tall], defaultRedactLook, screenshot),
			defaultRedactLook,
		);
	});

	test("applies each layer's own floor when changing strength on a group", () => {
		const all = [small, tall];
		assert.deepEqual(
			sharedEffectForLayer(
				small,
				all,
				defaultRedactLook,
				{ strength: 2 },
				screenshot,
			),
			{ type: "blur", radius: BLUR_STRENGTHS[2] * 1000 },
		);
		assert.deepEqual(
			sharedEffectForLayer(
				tall,
				all,
				defaultRedactLook,
				{ strength: 2 },
				screenshot,
			),
			{ type: "blur", radius: BLUR_FLOOR_FACTORS[2] * 120 },
		);
	});

	test("unifies a mix of strengths to the strongest without weakening an enlarged layer", () => {
		const light = createRedactionBox(
			{ x: 0, y: 0, width: 100, height: 20 },
			{ type: "blur", radius: BLUR_STRENGTHS[0] * 3000 },
		);
		const enlarged = createRedactionBox(
			{ x: 0, y: 0, width: 100, height: 20 },
			{ type: "blur", radius: 400 },
		);
		const all = [light, enlarged];
		assert.equal(sharedRedactLook(all, defaultRedactLook, photo), null);
		assert.deepEqual(
			sharedEffectForLayer(
				light,
				all,
				defaultRedactLook,
				{ effect: "blur" },
				photo,
			),
			{ type: "blur", radius: BLUR_STRENGTHS[2] * 3000 },
		);
		assert.equal(
			sharedEffectForLayer(
				enlarged,
				all,
				defaultRedactLook,
				{ effect: "blur" },
				photo,
			),
			enlarged.effect,
		);
	});

	test("reports pixelated boxes of different heights at the same strength as shared and floors each independently", () => {
		const pixelLook = { ...defaultRedactLook, effect: "pixelate" as const };
		const smallPx = createRedactionBox(
			{ x: 0, y: 0, width: 200, height: 20 },
			redactionEffect(pixelLook, screenshot, 20),
		);
		const tallPx = createRedactionBox(
			{ x: 0, y: 100, width: 600, height: 120 },
			redactionEffect(pixelLook, screenshot, 120),
		);
		const all = [smallPx, tallPx];
		assert.deepEqual(sharedRedactLook(all, pixelLook, screenshot), pixelLook);
		assert.deepEqual(
			sharedEffectForLayer(
				smallPx,
				all,
				pixelLook,
				{ strength: 2 },
				screenshot,
			),
			{ type: "pixelate", size: PIXEL_SIZES[2] * 1000 },
		);
		assert.deepEqual(
			sharedEffectForLayer(tallPx, all, pixelLook, { strength: 2 }, screenshot),
			{ type: "pixelate", size: PIXEL_FLOOR_FACTORS[2] * 120 },
		);
	});

	test("handles a mixed blur and pixelate selection, giving each layer its own floor", () => {
		const pixelTall = createRedactionBox(
			{ x: 0, y: 100, width: 600, height: 120 },
			redactionEffect(
				{ ...defaultRedactLook, effect: "pixelate", strength: 2 },
				screenshot,
				120,
			),
		);
		const all = [small, pixelTall];
		assert.equal(sharedRedactLook(all, defaultRedactLook, screenshot), null);
		assert.deepEqual(
			sharedEffectForLayer(
				small,
				all,
				defaultRedactLook,
				{ effect: "pixelate" },
				screenshot,
			),
			{ type: "pixelate", size: PIXEL_SIZES[2] * 1000 },
		);
		assert.equal(
			sharedEffectForLayer(
				pixelTall,
				all,
				defaultRedactLook,
				{ effect: "pixelate" },
				screenshot,
			),
			pixelTall.effect,
		);
	});
});

describe("parseRedactLook", () => {
	test("reads back a look saved as it is", () => {
		const look = { effect: "blur" as const, color: "#6B2FA0", strength: 2 };
		assert.deepEqual(parseRedactLook(JSON.parse(JSON.stringify(look))), look);
	});

	test("is the default when nothing, or nothing like a look, was saved", () => {
		for (const saved of [undefined, null, "blur", 3, []]) {
			assert.deepEqual(parseRedactLook(saved), defaultRedactLook);
		}
	});
});
