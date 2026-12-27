/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, jest, test } from "@jest/globals";
import { handleEscapeKeyPress, isComposingKey } from "../interaction";

describe("isComposingKey", () => {
	test("detects standard isComposing and IME keyCode 229", () => {
		assert.equal(isComposingKey({ isComposing: true }), true);
		assert.equal(isComposingKey({ keyCode: 229 }), true);
		assert.equal(isComposingKey({ isComposing: false, keyCode: 27 }), false);
		assert.equal(isComposingKey({}), false);
	});
});

describe("handleEscapeKeyPress", () => {
	test("marks Escape prevented and runs the callback", () => {
		const preventDefault = jest.fn();
		const onEscape = jest.fn();
		const handled = handleEscapeKeyPress(
			{ nativeEvent: { key: "Escape", isComposing: false }, preventDefault },
			onEscape,
		);
		assert.equal(handled, true);
		assert.equal(preventDefault.mock.calls.length, 1);
		assert.equal(onEscape.mock.calls.length, 1);
	});

	test("ignores non-Escape keys and IME composition Escape", () => {
		const preventDefault = jest.fn();
		const onEscape = jest.fn();
		for (const nativeEvent of [
			{ key: "Enter" },
			{ key: "Escape", isComposing: true },
			{ key: "Escape", keyCode: 229 },
		]) {
			assert.equal(
				handleEscapeKeyPress({ nativeEvent, preventDefault }, onEscape),
				false,
			);
		}
		assert.equal(preventDefault.mock.calls.length, 0);
		assert.equal(onEscape.mock.calls.length, 0);
	});
});
