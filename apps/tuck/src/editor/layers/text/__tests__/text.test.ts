/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { createDocumentFromImage } from "../../../document/document";
import { crispShadow, softShadow } from "../../shadow";
import {
	createTextLayer,
	defaultTextFontWeight,
	defaultTextStyle,
	displayToSourceIndex,
	formatDisplayText,
	initialFontSize,
	isTextBackgroundStyle,
	isTextCase,
	isTextFontWeight,
	isTextLayer,
	isTextWidthMode,
	MIN_TEXT_WIDTH_EM,
	mapDisplayText,
	minTextWidth,
	resolveTextFontWeight,
	sourceToDisplayIndex,
	supportsFontWeight,
	TEXT_BG_OPACITY_RANGE,
	TEXT_BG_RADIUS_RANGE,
	TEXT_BOX_RADIUS,
	TEXT_FONT_FAMILIES,
	TEXT_FONT_LABELS,
	TEXT_LETTER_SPACING_RANGE,
	TEXT_LINE_HEIGHT_RANGE,
	TEXT_OUTLINE_WIDTH,
	TEXT_OUTLINE_WIDTH_RANGE,
	TEXT_PLACEHOLDER,
	textBackgroundOpacity,
	textBackgroundRadius,
	textBackgroundStyle,
	textBackgroundStyles,
	textCaseOf,
	textCases,
	textFontFamily,
	textFonts,
	textFontWeights,
	textLetterSpacing,
	textLineHeight,
	textMaxWidthFromHalfWidth,
	textOutlineWidth,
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
	test("starts centered, in the Clean default style, wrapping at 90% width", () => {
		const document = landscape();
		const layer = createTextLayer(document, "hello", { align: "left" });
		assert.equal(layer.transform.x, 2000);
		assert.equal(layer.transform.y, 1500);
		assert.equal(layer.font, "sans");
		assert.equal(layer.fontWeight, "bold");
		assert.equal(layer.color, defaultTextStyle.color);
		assert.equal(layer.outlineColor, null);
		assert.equal(layer.backgroundColor, null);
		assert.deepEqual(layer.shadow, softShadow());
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
			font: "sans",
			fontWeight: "bold",
			color: "#FFFFFF",
			outlineColor: null,
			backgroundColor: null,
			shadow: softShadow(),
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
		const plain = createTextLayer(document, "Note", {
			font: "sans",
			fontWeight: undefined,
		});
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

describe("Phase 3 style fields, resolvers, normalization, and validation", () => {
	test("exposes expected ranges, enum tuples, and fallback resolvers for legacy layers", () => {
		assert.deepEqual(textBackgroundStyles, ["lines", "block"]);
		assert.deepEqual(textCases, ["none", "uppercase"]);
		assert.deepEqual(TEXT_OUTLINE_WIDTH_RANGE, { min: 0.05, max: 0.4 });
		assert.deepEqual(TEXT_BG_RADIUS_RANGE, { min: 0, max: 0.6 });
		assert.deepEqual(TEXT_BG_OPACITY_RANGE, { min: 0.1, max: 1 });
		assert.deepEqual(TEXT_LINE_HEIGHT_RANGE, { min: 0.85, max: 2.2 });
		assert.deepEqual(TEXT_LETTER_SPACING_RANGE, { min: -0.05, max: 0.3 });

		assert.equal(isTextBackgroundStyle("lines"), true);
		assert.equal(isTextBackgroundStyle("block"), true);
		assert.equal(isTextBackgroundStyle("pill"), false);
		assert.equal(isTextCase("none"), true);
		assert.equal(isTextCase("uppercase"), true);
		assert.equal(isTextCase("lowercase"), false);

		const legacy = createTextLayer(landscape(), "Caption", { font: "serif" });
		assert.equal(textOutlineWidth(legacy), TEXT_OUTLINE_WIDTH.serif);
		assert.equal(textBackgroundStyle(legacy), "lines");
		assert.equal(textBackgroundRadius(legacy), TEXT_BOX_RADIUS);
		assert.equal(textBackgroundOpacity(legacy), 1);
		assert.equal(textLineHeight(legacy), undefined);
		assert.equal(textLetterSpacing(legacy), 0);
		assert.equal(textCaseOf(legacy), "none");
	});

	test("omits default values and clamps out-of-range overrides in createTextLayer", () => {
		const document = landscape();
		const atDefaults = createTextLayer(document, "Clean JSON", {
			font: "classic",
			shadow: null,
			outlineWidth: TEXT_OUTLINE_WIDTH.classic,
			backgroundStyle: "lines",
			backgroundRadius: TEXT_BOX_RADIUS,
			backgroundOpacity: 1,
			lineHeight: undefined,
			letterSpacing: 0,
			textCase: "none",
		});
		for (const key of [
			"shadow",
			"outlineWidth",
			"backgroundStyle",
			"backgroundRadius",
			"backgroundOpacity",
			"lineHeight",
			"letterSpacing",
			"textCase",
		]) {
			assert.equal(key in atDefaults, false, `${key} should be omitted`);
		}
		assert.equal(isTextLayer(atDefaults), true);

		const clamped = createTextLayer(document, "Styled", {
			font: "sans",
			fontWeight: "bold",
			shadow: softShadow(),
			outlineWidth: 0.9,
			backgroundColor: "#18191A",
			backgroundStyle: "block",
			backgroundRadius: 1.5,
			backgroundOpacity: 0.02,
			lineHeight: 0.4,
			letterSpacing: -0.5,
			textCase: "uppercase",
		});
		assert.deepEqual(clamped.shadow, softShadow());
		assert.equal(clamped.outlineWidth, TEXT_OUTLINE_WIDTH_RANGE.max);
		assert.equal(clamped.backgroundStyle, "block");
		assert.equal(clamped.backgroundRadius, TEXT_BG_RADIUS_RANGE.max);
		assert.equal(clamped.backgroundOpacity, TEXT_BG_OPACITY_RANGE.min);
		assert.equal(clamped.lineHeight, TEXT_LINE_HEIGHT_RANGE.min);
		assert.equal(clamped.letterSpacing, TEXT_LETTER_SPACING_RANGE.min);
		assert.equal(clamped.textCase, "uppercase");
		assert.equal(clamped.text, "Styled");
		assert.equal(isTextLayer(clamped), true);
	});

	test("isTextLayer validates every Phase 3 optional field and rejects invalid values", () => {
		const base = createTextLayer(landscape(), "Valid");
		assert.equal(
			isTextLayer({
				...base,
				shadow: crispShadow(),
				outlineWidth: 0.05,
				backgroundStyle: "block",
				backgroundRadius: 0,
				backgroundOpacity: 0.85,
				lineHeight: 1.35,
				letterSpacing: 0.08,
				textCase: "uppercase",
			}),
			true,
		);
		assert.equal(isTextLayer({ ...base, shadow: null }), true);

		const invalidPatches: Record<string, unknown>[] = [
			{ shadow: "soft" },
			{ shadow: { color: "#000000", blur: -1, offsetX: 0, offsetY: 0 } },
			{
				shadow: { color: "#000000", blur: Number.NaN, offsetX: 0, offsetY: 0 },
			},
			{ outlineWidth: 0.04 },
			{ outlineWidth: 0.41 },
			{ outlineWidth: Number.NaN },
			{ outlineWidth: Number.POSITIVE_INFINITY },
			{ outlineWidth: null },
			{ backgroundStyle: "pill" },
			{ backgroundStyle: null },
			{ backgroundRadius: -0.01 },
			{ backgroundRadius: 0.61 },
			{ backgroundRadius: Number.NaN },
			{ backgroundRadius: null },
			{ backgroundOpacity: 0.05 },
			{ backgroundOpacity: 1.01 },
			{ backgroundOpacity: Number.NaN },
			{ backgroundOpacity: null },
			{ lineHeight: 0.84 },
			{ lineHeight: 2.21 },
			{ lineHeight: Number.NEGATIVE_INFINITY },
			{ lineHeight: null },
			{ letterSpacing: -0.06 },
			{ letterSpacing: 0.31 },
			{ letterSpacing: Number.NaN },
			{ letterSpacing: null },
			{ textCase: "capitalize" },
			{ textCase: null },
		];
		for (const patch of invalidPatches) {
			assert.equal(
				isTextLayer({ ...base, ...patch }),
				false,
				JSON.stringify(patch),
			);
		}
	});
});

describe("Unicode uppercase display text and bidirectional UTF-16 index mapping", () => {
	test("leaves text unchanged in none mode with identity index mapping", () => {
		const source = "straße 😀 café i\u0301";
		assert.equal(formatDisplayText(source), source);
		assert.equal(formatDisplayText(source, "none"), source);
		const map = mapDisplayText(source, "none");
		assert.equal(map.text, source);
		for (let i = 0; i <= source.length; i++) {
			assert.equal(sourceToDisplayIndex(map, i), i);
			assert.equal(displayToSourceIndex(map, i), i);
			assert.equal(sourceToDisplayIndex(source, i, "none"), i);
			assert.equal(displayToSourceIndex(source, i, "none"), i);
		}
	});

	test("maps UTF-16 expansion cleanly for German ß -> SS", () => {
		// "straße": s(0) t(1) r(2) a(3) ß(4) e(5), end=6
		// "STRASSE": S(0) T(1) R(2) A(3) S(4) S(5) E(6), end=7
		const source = "straße";
		assert.equal(formatDisplayText(source, "uppercase"), "STRASSE");
		const map = mapDisplayText(source, "uppercase");
		assert.equal(map.text, "STRASSE");
		assert.deepEqual(map.toDisplay, [0, 1, 2, 3, 4, 6, 7]);
		assert.deepEqual(map.toSource, [0, 1, 2, 3, 4, 4, 5, 6]);

		// Selecting "ß" [4, 5) highlights "SS" [4, 6).
		assert.equal(
			map.text.slice(
				sourceToDisplayIndex(map, 4),
				sourceToDisplayIndex(map, 5),
			),
			"SS",
		);
		// Every source boundary round-trips through displayToSourceIndex.
		for (let s = 0; s <= source.length; s++) {
			assert.equal(displayToSourceIndex(map, sourceToDisplayIndex(map, s)), s);
		}
		// Tapping between the two S's (display index 5) snaps safely to source index 4.
		assert.equal(displayToSourceIndex(source, 5), 4);
		assert.equal(displayToSourceIndex(source, 6), 5);
	});

	test("preserves surrogate-pair emoji, ZWJ sequences, accented é, combining marks, and locale-neutral i", () => {
		const source = "ß😀é e\u0301 i i\u0301 ☀️ 👨‍👩‍👧‍👦\nok";
		const expected = "SS😀É E\u0301 I I\u0301 ☀️ 👨‍👩‍👧‍👦\nOK";
		assert.equal(formatDisplayText(source, "uppercase"), expected);

		const map = mapDisplayText(source, "uppercase");
		assert.equal(map.text, expected);
		assert.equal(sourceToDisplayIndex(map, 0), 0);
		// After "ß" (source 1 -> display 2, before "😀").
		assert.equal(sourceToDisplayIndex(map, 1), 2);
		// After "😀" (2 UTF-16 units: source 3 -> display 4, before "É").
		assert.equal(sourceToDisplayIndex(map, 3), 4);
		assert.equal(map.text.slice(2, 4), "😀");
		// Precomposed "é" -> "É" (source 3..4 -> display 4..5).
		assert.equal(
			map.text.slice(
				sourceToDisplayIndex(map, 3),
				sourceToDisplayIndex(map, 4),
			),
			"É",
		);
		// Decomposed "e\u0301" -> "E\u0301" (source 5..7 -> display 6..8).
		assert.equal(
			map.text.slice(
				sourceToDisplayIndex(map, 5),
				sourceToDisplayIndex(map, 7),
			),
			"E\u0301",
		);
		// Plain "i" -> locale-independent "I" (1 UTF-16 unit, never dotted İ).
		assert.equal(
			map.text.slice(
				sourceToDisplayIndex(map, 8),
				sourceToDisplayIndex(map, 9),
			),
			"I",
		);
		// End of string maps to display end and back.
		assert.equal(sourceToDisplayIndex(map, source.length), expected.length);
		assert.equal(displayToSourceIndex(map, expected.length), source.length);

		// Clamps out-of-range and NaN indices safely without throwing.
		assert.equal(sourceToDisplayIndex(map, -5), 0);
		assert.equal(sourceToDisplayIndex(map, 999), expected.length);
		assert.equal(sourceToDisplayIndex(map, Number.NaN), 0);
		assert.equal(displayToSourceIndex(map, -5), 0);
		assert.equal(displayToSourceIndex(map, 999), source.length);
		assert.equal(displayToSourceIndex(map, Number.NaN), 0);
	});
});
