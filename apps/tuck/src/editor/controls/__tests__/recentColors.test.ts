/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	MAX_RECENT_COLORS,
	parseCustomColor,
	parseRecentColors,
	recordRecentColor,
	resolveRecentColors,
	visibleRecentColors,
} from "../recentColors";

describe("parseCustomColor", () => {
	test("normalizes valid hex strings and rejects invalid saved values", () => {
		assert.equal(parseCustomColor("#bf5af2"), "#BF5AF2");
		assert.equal(parseCustomColor("#123456"), "#123456");
		assert.equal(parseCustomColor(null), null);
		assert.equal(parseCustomColor(undefined), null);
		assert.equal(parseCustomColor("#fff"), null);
		assert.equal(parseCustomColor(123), null);
	});
});

describe("parseRecentColors", () => {
	test("returns empty for non-array or corrupt values", () => {
		assert.deepEqual(parseRecentColors(undefined), []);
		assert.deepEqual(parseRecentColors(null), []);
		assert.deepEqual(parseRecentColors("#BF5AF2"), []);
		assert.deepEqual(parseRecentColors({ a: "#BF5AF2" }), []);
	});

	test("normalizes hexes, drops invalid and built-in swatches, deduplicates MRU, and caps at 6", () => {
		const saved = [
			"#bf5af2",
			"#FFFFFF",
			"#ff3b30",
			"not-a-color",
			42,
			"#BF5AF2",
			"#111111",
			"#222222",
			"#333333",
			"#444444",
			"#555555",
			"#666666",
		];
		const parsed = parseRecentColors(saved);
		assert.equal(parsed.length, MAX_RECENT_COLORS);
		assert.deepEqual(parsed, [
			"#BF5AF2",
			"#111111",
			"#222222",
			"#333333",
			"#444444",
			"#555555",
		]);
	});
});

describe("resolveRecentColors (legacy customColor fallback)", () => {
	test("falls back to legacy customColor when recentColors is empty", () => {
		assert.deepEqual(resolveRecentColors([], "#bf5af2"), ["#BF5AF2"]);
	});

	test("ignores built-in or null legacy customColor", () => {
		assert.deepEqual(resolveRecentColors([], null), []);
		assert.deepEqual(resolveRecentColors([], "#FFFFFF"), []);
		assert.deepEqual(resolveRecentColors([], "#0a84ff"), []);
	});

	test("prefers populated recentColors over legacy customColor", () => {
		const recent = ["#111111", "#222222"];
		assert.equal(resolveRecentColors(recent, "#BF5AF2"), recent);
	});
});

describe("recordRecentColor", () => {
	test("prepends new custom colors and moves duplicates to the front (MRU)", () => {
		let recent: string[] = [];
		recent = recordRecentColor(recent, "#111111");
		recent = recordRecentColor(recent, "#222222");
		recent = recordRecentColor(recent, "#333333");
		assert.deepEqual(recent, ["#333333", "#222222", "#111111"]);

		// Case-insensitive bump to front.
		recent = recordRecentColor(recent, "#111111".toLowerCase());
		assert.deepEqual(recent, ["#111111", "#333333", "#222222"]);
	});

	test("caps at 6 and evicts the oldest entry", () => {
		let recent: string[] = [];
		for (const hex of [
			"#111111",
			"#222222",
			"#333333",
			"#444444",
			"#555555",
			"#666666",
			"#777777",
		]) {
			recent = recordRecentColor(recent, hex);
		}
		assert.deepEqual(recent, [
			"#777777",
			"#666666",
			"#555555",
			"#444444",
			"#333333",
			"#222222",
		]);
	});

	test("ignores built-in swatches and invalid strings", () => {
		const start = ["#BF5AF2"];
		assert.deepEqual(recordRecentColor(start, "#FFFFFF"), start);
		assert.deepEqual(recordRecentColor(start, "#ff3b30"), start);
		assert.deepEqual(recordRecentColor(start, "invalid"), start);
	});

	test("preserves migrated legacy customColor when recording the first new color", () => {
		const migrated = resolveRecentColors([], "#BF5AF2");
		const next = recordRecentColor(migrated, "#FF8800");
		assert.deepEqual(next, ["#FF8800", "#BF5AF2"]);
	});
});

describe("visibleRecentColors", () => {
	test("excludes colors already shown in documentColors or built-in swatches", () => {
		const recent = ["#BF5AF2", "#112233", "#445566", "#FF3B30", "#112233"];
		const project = ["#bf5af2", "#999999"];
		assert.deepEqual(visibleRecentColors(recent, project), [
			"#112233",
			"#445566",
		]);
	});
});
