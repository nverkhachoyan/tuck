/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { hasEmojiRun, splitEmojiRuns } from "../emojiRuns";

describe("emojiRuns", () => {
	test("ignores plain text, other scripts, and monochrome symbols", () => {
		for (const sample of [
			"",
			"Hello 123 #*",
			"A © B ® C ™ D ↔ E → F ♥ G ❤ H ☀",
			"日本語 العربية สวัสดี",
			// ZWJ in non-emoji scripts stays text.
			"می\u200Dخواهم",
			// Non-emoji SMP chess symbol (U+1FA00).
			"\u{1FA00}",
			// Explicit text presentation selector (U+FE0E).
			"😀\uFE0E",
		]) {
			assert.equal(hasEmojiRun(sample), false, sample);
			assert.deepEqual(
				splitEmojiRuns(sample),
				sample ? [{ text: sample, emoji: false }] : [],
				sample,
			);
		}
	});

	test("recognizes default, new, ZWJ, flag, skin-tone, keycap, and VS16 emoji", () => {
		for (const sample of [
			"😀",
			// Unicode 15, 16, 17, 18, and reserved future SMP pictograph slot.
			"\u{1FAE8}",
			"\u{1FAE9}",
			"\u{1FAEA}",
			"\u{1FAEB}",
			"\u{1F6D9}",
			"\u{1FAFF}",
			// ZWJ sequences built from older code points (Phoenix, Head Shaking).
			"🐦\u200D🔥",
			"🙂\u200D↔\uFE0F",
			// Flags, subdivision flag, skin-tone text-default, keycap, VS16 symbols.
			"🇺🇸",
			"🏴󠁧󠁢󠁳󠁣󠁴󠁿",
			"☝🏽",
			"1\uFE0F\u20E3",
			"❤\uFE0F",
			"™\uFE0F",
			"↔\uFE0F",
		]) {
			assert.equal(hasEmojiRun(sample), true, sample);
			assert.deepEqual(splitEmojiRuns(sample), [{ text: sample, emoji: true }]);
		}
	});

	test("coalesces adjacent runs and keeps monochrome symbols out of emoji runs", () => {
		assert.deepEqual(splitEmojiRuns("Hi 😀\u{1FAEA}😀 ↔ ™ 🐦\u200D🔥!"), [
			{ text: "Hi ", emoji: false },
			{ text: "😀\u{1FAEA}😀", emoji: true },
			{ text: " ↔ ™ ", emoji: false },
			{ text: "🐦\u200D🔥", emoji: true },
			{ text: "!", emoji: false },
		]);
	});
});
