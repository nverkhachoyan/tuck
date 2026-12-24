/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	BLUR_STRENGTHS,
	changeEffect,
	changeSharedEffect,
	defaultRedactLook,
	PIXEL_SIZES,
	parseRedactLook,
	redactionEffect,
	sameEffect,
	withEffect,
} from "../redactLook";

const photo = { width: 4000, height: 3000 };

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

	test("blurs by the canvas's shorter side", () => {
		const look = { ...defaultRedactLook, effect: "blur" as const };
		assert.deepEqual(redactionEffect({ ...look, strength: 2 }, photo), {
			type: "blur",
			radius: BLUR_STRENGTHS[2] * 3000,
		});
	});

	test("pixelates by the canvas's shorter side", () => {
		const look = { ...defaultRedactLook, effect: "pixelate" as const };
		assert.deepEqual(redactionEffect({ ...look, strength: 0 }, photo), {
			type: "pixelate",
			size: PIXEL_SIZES[0] * 3000,
		});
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

describe("changeSharedEffect", () => {
	const light = { type: "blur", radius: BLUR_STRENGTHS[0] * 3000 } as const;
	const enlarged = { type: "blur", radius: 400 } as const;

	test("gives a mix of strengths the strongest", () => {
		const change = { effect: "blur" as const };
		for (const effects of [
			[light, enlarged],
			[enlarged, light],
		]) {
			assert.equal(
				changeSharedEffect(effects, defaultRedactLook, change, photo),
				enlarged,
			);
		}
	});

	test("gives all of them the strength that's picked", () => {
		assert.deepEqual(
			changeSharedEffect(
				[enlarged, enlarged],
				defaultRedactLook,
				{ strength: 0 },
				photo,
			),
			light,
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
