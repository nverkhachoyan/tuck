/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
	graphemeAt,
	graphemeBoundaries,
	graphemeBoundariesFallback,
	isSimpleGraphemes,
	nextGrapheme,
	prevGrapheme,
	snapToGrapheme,
	strongDirection,
} from "../grapheme.ts";

describe("grapheme", () => {
	const cases: [string, string, number[]][] = [
		["empty", "", [0]],
		["ASCII", "abc", [0, 1, 2, 3]],
		["CRLF", "a\r\nb", [0, 1, 3, 4]],
		["surrogate emoji", "a😀b", [0, 1, 3, 4]],
		["combining acute", "ae\u0301b", [0, 1, 3, 4]],
		["stacked combining marks", "e\u0301\u0323x", [0, 3, 4]],
		["variation selector", "a\u2764\uFE0Fb", [0, 1, 3, 4]],
		["skin-tone modifier", "a👍🏽b", [0, 1, 5, 6]],
		["ZWJ family emoji", "a👨‍👩‍👧‍👦b", [0, 1, 12, 13]],
		["ZWJ profession emoji", "👩‍💻!", [0, 5, 6]],
		["ZWJ with skin tone", "👩🏽‍💻", [0, 7]],
		["ZWJ followed by non-emoji", "a\u200Db", [0, 2, 3]],
		["ZWJ followed by space", "a\u200D ", [0, 2, 3]],
		["ZWJ emoji followed by ASCII", "👨‍👩‍👧‍👦\u200Da", [0, 12, 13]],
		["ZWSP plus combining mark", "\u200B\u0301", [0, 1, 2]],
		["LRM plus combining mark", "\u200E\u0301", [0, 1, 2]],
		["Hangul L+V+T Jamo", "\u1100\u1161\u11A8", [0, 3]],
		["Hangul LV+T Jamo", "\uAC00\u11A8", [0, 2]],
		["Thai Sara Am with tone mark", "น้ำ", [0, 3]],
		["Thai word with Sara Am", "ทำงาน", [0, 2, 3, 4, 5]],
		["Thai Kam", "กำ", [0, 2]],
		["Lao Vowel Sign Am", "ກຳ", [0, 2]],
		["Hindi conjunct ksha", "aक्षb", [0, 1, 4, 5]],
		["Hindi conjunct broken by ZWNJ", "क\u094D\u200Cष", [0, 3, 4]],
		["Bengali conjunct", "ক্ত", [0, 3]],
		["GB11 stops at Mc spacing mark", "👨\u093E\u200D👩", [0, 4, 6]],
		["Myanmar non-joining Mc mark", "က\u102B", [0, 1, 2]],
		["flag pairs", "🇺🇸🇯🇵", [0, 4, 8]],
		["keycap sequence", "1\uFE0F\u20E32", [0, 3, 4]],
	];

	for (const [name, sample, expected] of cases) {
		test(`graphemeBoundaries matches expected for ${name}`, () => {
			assert.deepEqual(graphemeBoundaries(sample), expected);
		});

		test(`Hermes fallback matches Intl.Segmenter for ${name}`, () => {
			assert.deepEqual(graphemeBoundariesFallback(sample), expected);
		});
	}

	test("snapToGrapheme snaps mid-cluster offsets cleanly", () => {
		const text = "a👨‍👩‍👧‍👦b";
		assert.equal(snapToGrapheme(text, 0), 0);
		assert.equal(snapToGrapheme(text, 2, "backward"), 1);
		assert.equal(snapToGrapheme(text, 2, "forward"), 12);
		assert.equal(snapToGrapheme(text, 2, "nearest"), 1);
		assert.equal(snapToGrapheme(text, 10, "nearest"), 12);
		assert.equal(snapToGrapheme(text, 99), 13);
		assert.equal(snapToGrapheme(text, -5), 0);
	});

	test("prevGrapheme and nextGrapheme step by whole clusters", () => {
		const text = "a👨‍👩‍👧‍👦e\u0301";
		assert.equal(nextGrapheme(text, 0), 1);
		assert.equal(nextGrapheme(text, 1), 12);
		assert.equal(nextGrapheme(text, 12), 14);
		assert.equal(nextGrapheme(text, 14), 14);
		assert.equal(prevGrapheme(text, 14), 12);
		assert.equal(prevGrapheme(text, 12), 1);
		assert.equal(prevGrapheme(text, 1), 0);
		assert.equal(prevGrapheme(text, 0), 0);
	});

	test("graphemeAt returns the containing cluster", () => {
		const text = "a👍🏽b";
		assert.deepEqual(graphemeAt(text, 1), { start: 1, end: 5 });
		assert.deepEqual(graphemeAt(text, 3), { start: 1, end: 5 });
		assert.deepEqual(graphemeAt(text, 6), { start: 6, end: 6 });
	});

	test("strongDirection identifies LTR, RTL, CJK, and neutral clusters", () => {
		assert.equal(strongDirection("a"), "ltr");
		assert.equal(strongDirection("日本語"), "ltr");
		assert.equal(strongDirection("한국어"), "ltr");
		assert.equal(strongDirection("ש"), "rtl");
		assert.equal(strongDirection("م"), "rtl");
		assert.equal(strongDirection("١٢٣"), null);
		assert.equal(strongDirection("۱۲۳"), null);
		assert.equal(strongDirection("123! 😀"), null);
	});

	test("isSimpleGraphemes accepts U+200B blank-line fillers alongside simple text", () => {
		assert.equal(isSimpleGraphemes("hello\n\u200B\nworld"), true);
		assert.equal(isSimpleGraphemes("café\n\u200B\nnaïve"), true);
		assert.equal(isSimpleGraphemes("a\u200Bb"), true);
		assert.equal(isSimpleGraphemes("a\r\n\u200B\r\nb"), false);
		assert.equal(isSimpleGraphemes("e\u0301\n\u200B"), false);
		assert.equal(isSimpleGraphemes("😀\n\u200B"), false);
	});

	test("matches Intl.Segmenter on text mixing U+200B with ASCII, accents, emoji, prepend, and CRLF", () => {
		const segmenter = new Intl.Segmenter(undefined, {
			granularity: "grapheme",
		});
		const expectedFromIntl = (sample: string) => {
			const out: number[] = [];
			for (const { index } of segmenter.segment(sample)) out.push(index);
			out.push(sample.length);
			return out;
		};
		const mixed = [
			"a\u200Bb",
			"line 1\n\u200B\nline 3",
			"café\n\u200B\nnaïve",
			"a\u200Be\u0301\u200B",
			"\u200B\u0301a",
			"a\u200B👨‍👩‍👧‍👦\u200Bb",
			"line 1\r\n\u200B\r\nline 3",
			"\r\n\u200B\r\n",
			"\u0600123\u200Babc",
		];
		for (const sample of mixed) {
			const expected = expectedFromIntl(sample);
			assert.deepEqual(graphemeBoundaries(sample), expected, sample);
			assert.deepEqual(graphemeBoundariesFallback(sample), expected, sample);
		}
	});
});
