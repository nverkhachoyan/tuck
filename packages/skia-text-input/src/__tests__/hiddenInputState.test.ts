/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
	resolvePendingSelectionSync,
	stripNewlinesWithSelection,
} from "../hiddenInputState.ts";

describe("hiddenInputState", () => {
	test("stripNewlinesWithSelection adjusts caret and range across LF and CRLF", () => {
		assert.deepEqual(stripNewlinesWithSelection("ab\ncd", 4, 4), {
			text: "abcd",
			start: 3,
			end: 3,
		});
		assert.deepEqual(stripNewlinesWithSelection("ab\r\ncd", 4, 6), {
			text: "abcd",
			start: 2,
			end: 4,
		});
		// Caret between \r and \n collapses to the position before CRLF
		assert.deepEqual(stripNewlinesWithSelection("ab\r\ncd", 3, 3), {
			text: "abcd",
			start: 2,
			end: 2,
		});
		assert.deepEqual(stripNewlinesWithSelection("hello", 1, 5), {
			text: "hello",
			start: 1,
			end: 5,
		});
	});

	test("resolvePendingSelectionSync applies post-commit paste/cut selection and clamps if parent transformed text", () => {
		// Paste expanded "hi" (len 2) to "hello world" (len 11): caret stays at 11 once committed
		const pasted = resolvePendingSelectionSync(
			{
				expectedValue: "hello world",
				selection: { start: 11, end: 11, direction: "none" },
			},
			"hello world",
		);
		assert.deepEqual(pasted, { start: 11, end: 11, direction: "none" });

		// Cut shrank "hello world" to "world" with caret at 0
		const cut = resolvePendingSelectionSync(
			{
				expectedValue: "world",
				selection: { start: 0, end: 0, direction: "none" },
			},
			"world",
		);
		assert.deepEqual(cut, { start: 0, end: 0, direction: "none" });

		// Parent truncated text on commit -> selection clamps cleanly to grapheme boundary
		const truncated = resolvePendingSelectionSync(
			{
				expectedValue: "a😀bc",
				selection: { start: 5, end: 5, direction: "none" },
			},
			"a😀",
		);
		assert.deepEqual(truncated, { start: 3, end: 3, direction: "none" });
	});
});
