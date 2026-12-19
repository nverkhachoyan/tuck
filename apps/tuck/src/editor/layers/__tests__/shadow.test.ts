/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	crispShadow,
	DEFAULT_SHADOW_COLOR,
	hasLayerShadow,
	isLayerShadow,
	type LayerShadow,
	matchingShadowPreset,
	normalizeLayerShadow,
	SHADOW_BLUR_RANGE,
	SHADOW_OFFSET_RANGE,
	SHADOW_OPACITY_RANGE,
	SHADOW_PRESETS,
	shadowOpacity,
	shadowPresets,
	shadowReach,
	shadowsEqual,
	softShadow,
} from "../shadow";

describe("SHADOW_PRESETS and preset constructors", () => {
	test("defines soft and crisp presets with independent fresh copies", () => {
		assert.deepEqual(shadowPresets, ["soft", "crisp"]);
		assert.equal(DEFAULT_SHADOW_COLOR, "#000000");
		assert.deepEqual(SHADOW_BLUR_RANGE, { min: 0, max: 2 });
		assert.deepEqual(SHADOW_OFFSET_RANGE, { min: -2, max: 2 });
		assert.deepEqual(SHADOW_OPACITY_RANGE, { min: 0, max: 1 });

		const soft = softShadow();
		const crisp = crispShadow();
		assert.deepEqual(soft, SHADOW_PRESETS.soft);
		assert.deepEqual(crisp, SHADOW_PRESETS.crisp);
		assert.notEqual(soft, SHADOW_PRESETS.soft);
		assert.notEqual(crisp, SHADOW_PRESETS.crisp);
		assert.equal(soft.blur > 0, true);
		assert.equal(crisp.blur, 0);

		const tintedSoft = softShadow("#18191A");
		const tintedCrisp = crispShadow("#0A84FF");
		assert.equal(tintedSoft.color, "#18191A");
		assert.equal(tintedSoft.blur, SHADOW_PRESETS.soft.blur);
		assert.equal(tintedCrisp.color, "#0A84FF");
		assert.equal(tintedCrisp.offsetX, SHADOW_PRESETS.crisp.offsetX);
	});

	test("matches presets regardless of custom shadow color and returns null for custom geometry", () => {
		assert.equal(matchingShadowPreset(null), null);
		assert.equal(matchingShadowPreset(undefined), null);
		assert.equal(matchingShadowPreset(softShadow()), "soft");
		assert.equal(matchingShadowPreset(softShadow("#FF3B30")), "soft");
		assert.equal(matchingShadowPreset(crispShadow()), "crisp");
		assert.equal(matchingShadowPreset(crispShadow("#FFD21F")), "crisp");
		assert.equal(
			matchingShadowPreset({
				color: "#000000",
				blur: 0.25,
				offsetX: 0.1,
				offsetY: 0.15,
				opacity: 0.5,
			}),
			null,
		);
	});
});

describe("isLayerShadow and normalizeLayerShadow", () => {
	test("validates well-formed shadows and rejects invalid values", () => {
		assert.equal(isLayerShadow(softShadow()), true);
		assert.equal(isLayerShadow(crispShadow()), true);
		assert.equal(
			isLayerShadow({
				color: "#18191A",
				blur: 0,
				offsetX: -0.5,
				offsetY: 0.5,
			}),
			true,
		);
		assert.equal(
			isLayerShadow({
				color: "#18191A",
				blur: 2,
				offsetX: -2,
				offsetY: 2,
				opacity: 0,
			}),
			true,
		);

		const invalid: unknown[] = [
			null,
			undefined,
			"soft",
			42,
			{},
			{ color: "", blur: 0.1, offsetX: 0, offsetY: 0 },
			{ color: 123, blur: 0.1, offsetX: 0, offsetY: 0 },
			{ color: "#000000", blur: -0.01, offsetX: 0, offsetY: 0 },
			{ color: "#000000", blur: 2.1, offsetX: 0, offsetY: 0 },
			{ color: "#000000", blur: Number.NaN, offsetX: 0, offsetY: 0 },
			{
				color: "#000000",
				blur: Number.POSITIVE_INFINITY,
				offsetX: 0,
				offsetY: 0,
			},
			{ color: "#000000", blur: 0.1, offsetX: -2.5, offsetY: 0 },
			{ color: "#000000", blur: 0.1, offsetX: 0, offsetY: 2.5 },
			{ color: "#000000", blur: 0.1, offsetX: 0, offsetY: 0, opacity: -0.1 },
			{ color: "#000000", blur: 0.1, offsetX: 0, offsetY: 0, opacity: 1.1 },
			{
				color: "#000000",
				blur: 0.1,
				offsetX: 0,
				offsetY: 0,
				opacity: Number.NaN,
			},
			{ color: "#000000", blur: 0.1, offsetX: 0, offsetY: 0, opacity: null },
		];
		for (const candidate of invalid) {
			assert.equal(isLayerShadow(candidate), false);
		}
	});

	test("normalizes ranges, omits default opacity 1, and resolves shadowOpacity", () => {
		assert.equal(normalizeLayerShadow(null), undefined);
		assert.equal(normalizeLayerShadow(undefined), undefined);

		const normalized = normalizeLayerShadow({
			color: "#000000",
			blur: 5,
			offsetX: -10,
			offsetY: 10,
			opacity: 1,
		});
		assert.deepEqual(normalized, {
			color: "#000000",
			blur: 2,
			offsetX: -2,
			offsetY: 2,
		});
		assert.ok(normalized);
		assert.equal("opacity" in normalized, false);
		assert.equal(shadowOpacity(normalized), 1);
		assert.equal(shadowOpacity({ opacity: 0.55 }), 0.55);
	});
});

describe("shadowsEqual and shadowReach", () => {
	test("treats null and undefined as equal no-shadow and compares fields deeply", () => {
		assert.equal(shadowsEqual(null, null), true);
		assert.equal(shadowsEqual(undefined, undefined), true);
		assert.equal(shadowsEqual(null, undefined), true);
		assert.equal(shadowsEqual(softShadow(), null), false);
		assert.equal(shadowsEqual(null, crispShadow()), false);
		assert.equal(shadowsEqual(softShadow(), softShadow()), true);
		assert.equal(
			shadowsEqual(softShadow("#000000"), softShadow("#18191A")),
			false,
		);

		const explicitFull: LayerShadow = {
			color: "#000000",
			blur: 0.1,
			offsetX: 0.04,
			offsetY: 0.04,
			opacity: 1,
		};
		const omittedFull: LayerShadow = {
			color: "#000000",
			blur: 0.1,
			offsetX: 0.04,
			offsetY: 0.04,
		};
		assert.equal(shadowsEqual(explicitFull, omittedFull), true);
	});

	test("computes directional reach in scaled pixels across blur and signed offsets", () => {
		assert.deepEqual(shadowReach(null, 100), {
			left: 0,
			top: 0,
			right: 0,
			bottom: 0,
		});
		assert.deepEqual(shadowReach(undefined, 100), {
			left: 0,
			top: 0,
			right: 0,
			bottom: 0,
		});
		assert.deepEqual(shadowReach(softShadow(), 0), {
			left: 0,
			top: 0,
			right: 0,
			bottom: 0,
		});

		// Soft: blur = 0.12 -> 3 * 12 = 36px; dx = 0, dy = 4px.
		const soft = shadowReach(softShadow(), 100);
		assert.ok(Math.abs(soft.left - 36) < 1e-9);
		assert.ok(Math.abs(soft.right - 36) < 1e-9);
		assert.ok(Math.abs(soft.top - 32) < 1e-9);
		assert.ok(Math.abs(soft.bottom - 40) < 1e-9);

		// Crisp: blur = 0; dx = 6px, dy = 6px.
		const crisp = shadowReach(crispShadow(), 100);
		assert.ok(Math.abs(crisp.left) < 1e-9);
		assert.ok(Math.abs(crisp.top) < 1e-9);
		assert.ok(Math.abs(crisp.right - 6) < 1e-9);
		assert.ok(Math.abs(crisp.bottom - 6) < 1e-9);

		// Negative offset past blur radius clamps opposite side to 0.
		const upLeft = shadowReach(
			{ color: "#000000", blur: 0.05, offsetX: -0.2, offsetY: -0.1 },
			100,
		);
		assert.ok(Math.abs(upLeft.left - 35) < 1e-9);
		assert.equal(upLeft.right, 0);
		assert.ok(Math.abs(upLeft.top - 25) < 1e-9);
		assert.ok(Math.abs(upLeft.bottom - 5) < 1e-9);
	});

	test("hasLayerShadow returns true only for non-null shadows with positive opacity", () => {
		assert.equal(hasLayerShadow(null), false);
		assert.equal(hasLayerShadow(undefined), false);
		assert.equal(hasLayerShadow({ ...softShadow(), opacity: 0 }), false);
		assert.equal(hasLayerShadow(softShadow()), true);
		assert.equal(hasLayerShadow(crispShadow()), true);
	});
});
