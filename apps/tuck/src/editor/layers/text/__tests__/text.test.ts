/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { createDocumentFromImage } from "../../../document/document";
import {
	createTextLayer,
	defaultTextFontWeight,
	defaultTextStyle,
	initialFontSize,
	isTextFontWeight,
	isTextLayer,
	isTextWidthMode,
	MIN_TEXT_WIDTH_EM,
	minTextWidth,
	resolveTextFontWeight,
	supportsFontWeight,
	TEXT_FONT_FAMILIES,
	TEXT_FONT_LABELS,
	TEXT_PLACEHOLDER,
	textFontFamily,
	textFonts,
	textFontWeights,
	textMaxWidthFromHalfWidth,
	textSelectionPadding,
	textWidthMode,
	textWidthModes,
	withPlaceholder,
} from "../text";

const landscape = () =>
	createDocumentFromImage("file:///photo.jpg", 4000, 3000, true);

describe("initialFontSize", () => {
	test("scales with the photo's shorter side", () => {
		const small = initialFontSize(
			createDocumentFromImage("a", 1000, 2000, true),
		);
		const large = initialFontSize(
			createDocumentFromImage("b", 4000, 3000, true),
		);
		assert.equal(large / small, 3);
	});
});

describe("placing new text in the part of the photo in view", () => {
	// A quarter of the photo either way, zoomed into near its top-left.
	const area = { x: 400, y: 300, width: 1000, height: 750 };

	test("centers text on it, sized and wrapped to it", () => {
		const layer = createTextLayer(landscape(), "hi", {}, area);
		assert.equal(layer.transform.x, 900);
		assert.equal(layer.transform.y, 675);
		assert.equal(layer.fontSize, initialFontSize(area));
		assert.equal(layer.maxWidth, 900);
	});

	test("never makes text smaller than a pixel", () => {
		assert.equal(initialFontSize({ width: 4, height: 4 }), 1);
	});
});

describe("createTextLayer", () => {
	test("starts centered, in the meme style, wrapping at 90% width", () => {
		const document = landscape();
		const layer = createTextLayer(document, "hello", { align: "left" });
		assert.equal(layer.transform.x, 2000);
		assert.equal(layer.transform.y, 1500);
		assert.equal(layer.font, "classic");
		assert.equal(layer.color, defaultTextStyle.color);
		assert.equal(layer.outlineColor, defaultTextStyle.outlineColor);
		assert.equal(layer.backgroundColor, null);
		assert.equal(layer.align, "left");
		assert.equal(layer.maxWidth, 3600);
		assert.equal(layer.hidden, false);
	});

	test("gives every layer a unique id", () => {
		const document = landscape();
		const ids = new Set(
			Array.from({ length: 50 }, () => createTextLayer(document, "x").id),
		);
		assert.equal(ids.size, 50);
	});
});

describe("withPlaceholder", () => {
	test("fills empty text with the placeholder", () => {
		const layer = { id: "a", text: "" };
		assert.deepEqual(withPlaceholder(layer), {
			id: "a",
			text: TEXT_PLACEHOLDER,
		});
		assert.equal(layer.text, "");
	});

	test("leaves text that has something, and keeps the same layer", () => {
		const layer = { id: "a", text: " " };
		assert.equal(withPlaceholder(layer), layer);
	});
});

describe("font roster and static weight resolution", () => {
	test("preserves the 5 legacy font keys in order and appends sans, rounded, mono", () => {
		assert.deepEqual(textFonts, [
			"classic",
			"modern",
			"serif",
			"marker",
			"typewriter",
			"sans",
			"rounded",
			"mono",
		]);
		assert.deepEqual(textFontWeights, ["regular", "bold"]);
		assert.deepEqual(defaultTextStyle, {
			font: "classic",
			color: "#FFFFFF",
			outlineColor: "#000000",
			backgroundColor: null,
			align: "center",
		});
		assert.equal(TEXT_FONT_FAMILIES.classic, "Anton");
		assert.equal(TEXT_FONT_FAMILIES.modern, "Montserrat-ExtraBold");
		assert.equal(TEXT_FONT_FAMILIES.serif, "PlayfairDisplay-Bold");
		assert.equal(TEXT_FONT_FAMILIES.marker, "PermanentMarker");
		assert.equal(TEXT_FONT_FAMILIES.typewriter, "CourierPrime-Bold");
		assert.equal(TEXT_FONT_FAMILIES.sans, "Inter-Regular");
		assert.equal(TEXT_FONT_FAMILIES.rounded, "Nunito-Regular");
		assert.equal(TEXT_FONT_FAMILIES.mono, "JetBrainsMono-Medium");
		assert.equal(TEXT_FONT_LABELS.sans, "Sans");
		assert.equal(TEXT_FONT_LABELS.rounded, "Rounded");
		assert.equal(TEXT_FONT_LABELS.mono, "Mono");
	});

	test("supportsFontWeight is true only for dual-weight markup fonts", () => {
		for (const legacy of [
			"classic",
			"modern",
			"serif",
			"marker",
			"typewriter",
		] as const) {
			assert.equal(supportsFontWeight(legacy), false);
		}
		for (const markup of ["sans", "rounded", "mono"] as const) {
			assert.equal(supportsFontWeight(markup), true);
		}
	});

	test("resolves exact static family names without synthesizing bold on single-weight fonts", () => {
		assert.equal(textFontFamily("sans"), "Inter-Regular");
		assert.equal(textFontFamily("sans", "regular"), "Inter-Regular");
		assert.equal(textFontFamily("sans", "bold"), "Inter-Bold");

		assert.equal(textFontFamily("rounded"), "Nunito-Regular");
		assert.equal(textFontFamily("rounded", "regular"), "Nunito-Regular");
		assert.equal(textFontFamily("rounded", "bold"), "Nunito-Bold");

		assert.equal(textFontFamily("mono"), "JetBrainsMono-Medium");
		assert.equal(textFontFamily("mono", "regular"), "JetBrainsMono-Medium");
		assert.equal(textFontFamily("mono", "bold"), "JetBrainsMono-Bold");

		for (const legacy of [
			"classic",
			"modern",
			"serif",
			"marker",
			"typewriter",
		] as const) {
			assert.equal(textFontFamily(legacy), TEXT_FONT_FAMILIES[legacy]);
			assert.equal(
				textFontFamily(legacy, "regular"),
				TEXT_FONT_FAMILIES[legacy],
			);
			assert.equal(textFontFamily(legacy, "bold"), TEXT_FONT_FAMILIES[legacy]);
		}
	});

	test("defaultTextFontWeight and resolveTextFontWeight reflect each font's natural face", () => {
		assert.equal(defaultTextFontWeight("classic"), "regular");
		assert.equal(defaultTextFontWeight("modern"), "bold");
		assert.equal(defaultTextFontWeight("serif"), "bold");
		assert.equal(defaultTextFontWeight("marker"), "regular");
		assert.equal(defaultTextFontWeight("typewriter"), "bold");
		assert.equal(defaultTextFontWeight("sans"), "regular");
		assert.equal(defaultTextFontWeight("rounded"), "regular");
		assert.equal(defaultTextFontWeight("mono"), "regular");

		assert.equal(resolveTextFontWeight("classic", "bold"), "regular");
		assert.equal(resolveTextFontWeight("modern", "regular"), "bold");
		assert.equal(resolveTextFontWeight("sans"), "regular");
		assert.equal(resolveTextFontWeight("sans", "bold"), "bold");
		assert.equal(resolveTextFontWeight("mono", "regular"), "regular");
	});
});

describe("isTextLayer and fontWeight validation", () => {
	test("accepts legacy 5-font layers with omitted fontWeight", () => {
		const document = landscape();
		for (const font of [
			"classic",
			"modern",
			"serif",
			"marker",
			"typewriter",
		] as const) {
			const layer = createTextLayer(document, "Legacy", { font });
			assert.equal("fontWeight" in layer, false);
			assert.equal(isTextLayer(JSON.parse(JSON.stringify(layer))), true);
		}
	});

	test("accepts new fonts with omitted, regular, or bold fontWeight and rejects unknown weights", () => {
		const document = landscape();
		const plain = createTextLayer(document, "Note", { font: "sans" });
		const regular = createTextLayer(document, "Note", {
			font: "rounded",
			fontWeight: "regular",
		});
		const bold = createTextLayer(document, "code()", {
			font: "mono",
			fontWeight: "bold",
		});
		assert.equal("fontWeight" in plain, false);
		assert.equal(regular.fontWeight, "regular");
		assert.equal(bold.fontWeight, "bold");
		assert.equal(isTextLayer(plain), true);
		assert.equal(isTextLayer(regular), true);
		assert.equal(isTextLayer(bold), true);

		assert.equal(isTextFontWeight("regular"), true);
		assert.equal(isTextFontWeight("bold"), true);
		assert.equal(isTextFontWeight("semibold"), false);
		assert.equal(isTextLayer({ ...plain, fontWeight: null }), false);
		assert.equal(isTextLayer({ ...plain, fontWeight: "semibold" }), false);
		assert.equal(isTextLayer({ ...plain, fontWeight: 700 }), false);
		assert.equal(isTextLayer({ ...plain, font: "unknown" }), false);
	});
});

describe("widthMode validation, defaults, and minTextWidth", () => {
	test("defaults omitted widthMode to auto for legacy layers and validates auto/fixed", () => {
		const document = landscape();
		const legacy = createTextLayer(document, "Legacy caption");
		assert.equal("widthMode" in legacy, false);
		assert.equal(textWidthMode(legacy), "auto");
		assert.deepEqual(textWidthModes, ["auto", "fixed"]);

		const legacyJson = JSON.parse(JSON.stringify(legacy));
		assert.equal(isTextLayer(legacyJson), true);
		assert.equal(isTextLayer({ ...legacy, widthMode: "auto" }), true);
		assert.equal(isTextLayer({ ...legacy, widthMode: "fixed" }), true);
		assert.equal(textWidthMode({ widthMode: "auto" }), "auto");
		assert.equal(textWidthMode({ widthMode: "fixed" }), "fixed");

		assert.equal(isTextWidthMode("auto"), true);
		assert.equal(isTextWidthMode("fixed"), true);
		assert.equal(isTextWidthMode("stretch"), false);
		assert.equal(isTextWidthMode(undefined), false);
		assert.equal(isTextLayer({ ...legacy, widthMode: null }), false);
		assert.equal(isTextLayer({ ...legacy, widthMode: "stretch" }), false);
		assert.equal(isTextLayer({ ...legacy, widthMode: 100 }), false);
	});

	test("computes minimum text wrap width at 1.5x fontSize", () => {
		assert.equal(MIN_TEXT_WIDTH_EM, 1.5);
		assert.equal(minTextWidth(40), 60);
		assert.equal(minTextWidth(240), 360);
	});

	test("converts selection halfWidth to maxWidth without padding inflation", () => {
		assert.deepEqual(textSelectionPadding(40, false), { x: 8, y: 8 });
		const withBg = textSelectionPadding(40, true);
		assert.ok(Math.abs(withBg.x - 20) < 1e-9);
		assert.ok(Math.abs(withBg.y - 11.2) < 1e-9);

		// Selection halfWidth = 400 / 2 + 8 = 208 -> maxWidth = 400 (no +16 inflation).
		assert.equal(textMaxWidthFromHalfWidth(208, 40, false), 400);
		// With background: halfWidth = 400 / 2 + 20 = 220 -> maxWidth = 400.
		assert.equal(textMaxWidthFromHalfWidth(220, 40, true), 400);
		// Below minimum clamps to minTextWidth(40) = 60.
		assert.equal(textMaxWidthFromHalfWidth(20, 40, false), 60);
	});
});
