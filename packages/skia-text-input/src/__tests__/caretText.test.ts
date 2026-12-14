/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { caretText, EMPTY_LINE_FILLER } from "../caretText.ts";

describe("caretText", () => {
	test("leaves text without empty lines as it is", () => {
		const { caretText: text, toCaret, fromCaret } = caretText("ab\ncd");
		assert.equal(text, "ab\ncd");
		assert.deepEqual(toCaret, [0, 1, 2, 3, 4, 5]);
		assert.deepEqual(fromCaret, [0, 1, 2, 3, 4, 5]);
	});

	test("gives empty text a zero-width filler", () => {
		const { caretText: text, toCaret, fromCaret } = caretText("");
		assert.equal(text, EMPTY_LINE_FILLER);
		assert.deepEqual(toCaret, [0]);
		assert.deepEqual(fromCaret, [0, 0]);
	});

	test("puts a filler on each empty line, with the caret before it", () => {
		const { caretText: text, toCaret, fromCaret } = caretText("a\n\nb\n");
		assert.equal(text, `a\n${EMPTY_LINE_FILLER}\nb\n${EMPTY_LINE_FILLER}`);
		assert.deepEqual(toCaret, [0, 1, 2, 4, 5, 6]);
		assert.equal(fromCaret.length, text.length + 1);
		assert.equal(fromCaret[2], 2);
		assert.equal(fromCaret[3], 2);
		assert.equal(fromCaret[6], 5);
		assert.equal(fromCaret[7], 5);
	});

	test("handles CRLF and bare CR empty lines without splitting CRLF", () => {
		const { caretText: text, toCaret, fromCaret } = caretText("a\r\n\r\nb");
		assert.equal(text, `a\r\n${EMPTY_LINE_FILLER}\r\nb`);
		for (let i = 0; i <= 6; i++) {
			assert.equal(fromCaret[toCaret[i]], i);
		}

		const bareCr = caretText("a\r\rb");
		assert.equal(bareCr.caretText, `a\r${EMPTY_LINE_FILLER}\rb`);
		for (let i = 0; i <= 4; i++) {
			assert.equal(bareCr.fromCaret[bareCr.toCaret[i]], i);
		}
	});

	test("round-trips every index of the text", () => {
		const text = "\nhello\n\n\nworld\n";
		const { toCaret, fromCaret } = caretText(text);
		for (let i = 0; i <= text.length; i++) {
			assert.equal(fromCaret[toCaret[i]], i);
		}
	});
});
