/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
	type ClipboardAdapter,
	computeCutEdit,
	computeEditMenuPosition,
	computePasteEdit,
	type EditMenuStateSnapshot,
	runClipboardCopy,
	runClipboardCut,
	runClipboardPaste,
} from "../editMenuLogic.ts";
import type { TextSelection } from "../selection.ts";

describe("editMenuLogic", () => {
	test("computePasteEdit clips at grapheme boundaries for maxLength without splitting surrogates or ZWJ", () => {
		// "a" + "😀" (len 2) + "b", maxLength = 2 -> only "a" fits (doesn't split surrogate pair)
		const surrogate = computePasteEdit("", { start: 0, end: 0 }, "a😀b", {
			multiline: true,
			maxLength: 2,
		});
		assert.deepEqual(surrogate, {
			nextText: "a",
			nextSelection: { start: 1, end: 1, direction: "none" },
		});

		// ZWJ family emoji is 11 UTF-16 units; available = 6 clips cleanly before the cluster
		const zwj = computePasteEdit("hi ", { start: 3, end: 3 }, "x👨‍👩‍👧‍👦y", {
			multiline: true,
			maxLength: 9,
		});
		assert.deepEqual(zwj, {
			nextText: "hi x",
			nextSelection: { start: 4, end: 4, direction: "none" },
		});

		// Combining mark cluster "e\u0301" (len 2) is not split when available = 1
		const combining = computePasteEdit("", { start: 0, end: 0 }, "e\u0301x", {
			multiline: true,
			maxLength: 1,
		});
		assert.deepEqual(combining, {
			nextText: "",
			nextSelection: { start: 0, end: 0, direction: "none" },
		});
	});

	test("computePasteEdit strips newlines in single-line mode and expands past previous value length", () => {
		const res = computePasteEdit(
			"hi",
			{ start: 0, end: 2 },
			"hello\r\n world",
			{
				multiline: false,
			},
		);
		assert.deepEqual(res, {
			nextText: "hello world",
			nextSelection: { start: 11, end: 11, direction: "none" },
		});
	});

	test("computeCutEdit removes selected range and collapses caret to start", () => {
		const res = computeCutEdit("hello world", { start: 0, end: 6 });
		assert.deepEqual(res, {
			selectedText: "hello ",
			nextText: "world",
			nextSelection: { start: 0, end: 0, direction: "none" },
		});
		assert.equal(computeCutEdit("hello", { start: 2, end: 2 }), null);
	});

	test("runClipboardCut aborts without deleting text when clipboard write rejects or returns false", async () => {
		const state: EditMenuStateSnapshot = {
			value: "hello world",
			selection: { start: 0, end: 5 },
			editable: true,
			multiline: true,
		};
		let edited = false;
		const rejecting: ClipboardAdapter = {
			readText: () => null,
			writeText: () => Promise.reject(new Error("denied")),
		};
		const ok1 = await runClipboardCut(
			() => state,
			rejecting,
			() => {
				edited = true;
			},
		);
		assert.equal(ok1, false);
		assert.equal(edited, false);

		const returningFalse: ClipboardAdapter = {
			readText: () => null,
			writeText: async () => false,
		};
		const ok2 = await runClipboardCut(
			() => state,
			returningFalse,
			() => {
				edited = true;
			},
		);
		assert.equal(ok2, false);
		assert.equal(edited, false);
	});

	test("runClipboardCopy and runClipboardPaste catch adapter rejections cleanly", async () => {
		const state: EditMenuStateSnapshot = {
			value: "hello",
			selection: { start: 0, end: 5 },
			editable: true,
			multiline: true,
		};
		const broken: ClipboardAdapter = {
			readText: () => Promise.reject(new Error("no permission")),
			writeText: () => Promise.reject(new Error("no permission")),
		};
		assert.equal(await runClipboardCopy(() => state, broken), false);
		assert.equal(
			await runClipboardPaste(
				() => state,
				broken,
				() => {
					assert.fail("should not edit");
				},
			),
			false,
		);
	});

	test("runClipboardCut and runClipboardPaste use latest state across async clipboard awaits", async () => {
		let state: EditMenuStateSnapshot = {
			value: "hello",
			selection: { start: 0, end: 5 },
			editable: true,
			multiline: true,
		};
		let applied: { text: string; selection: TextSelection } | null = null;

		// Cut aborts if user edited text while awaiting clipboard permission
		const slowCutClipboard: ClipboardAdapter = {
			readText: () => null,
			writeText: async () => {
				state = { ...state, value: "hello world" };
			},
		};
		const cutOk = await runClipboardCut(
			() => state,
			slowCutClipboard,
			(text, selection) => {
				applied = { text, selection };
			},
		);
		assert.equal(cutOk, false);
		assert.equal(applied, null);

		// Paste applies against the latest value and selection after await
		state = {
			value: "abc",
			selection: { start: 1, end: 2 },
			editable: true,
			multiline: true,
		};
		const slowPasteClipboard: ClipboardAdapter = {
			readText: async () => {
				state = {
					...state,
					value: "abcdef",
					selection: { start: 6, end: 6 },
				};
				return "!";
			},
			writeText: () => {},
		};
		const pasteOk = await runClipboardPaste(
			() => state,
			slowPasteClipboard,
			(text, selection) => {
				applied = { text, selection };
			},
		);
		assert.equal(pasteOk, true);
		assert.deepEqual(applied, {
			text: "abcdef!",
			selection: { start: 7, end: 7, direction: "none" },
		});
	});

	test("computeEditMenuPosition uses belowAnchor.x when placed below and honors topInset and leftInset", () => {
		const below = computeEditMenuPosition({
			anchor: { x: 100, y: 20 },
			belowAnchor: { x: 240, y: 80 },
			menuWidth: 120,
			containerSize: { width: 400, height: 300 },
			topInset: 24,
			leftInset: 30,
			offset: 12,
		});
		assert.equal(below.placeBelow, true);
		assert.equal(below.top, 92);
		assert.equal(below.left, 180); // centered on belowAnchor.x (240 - 60)

		const clampedLeft = computeEditMenuPosition({
			anchor: { x: 10, y: 120 },
			menuWidth: 100,
			containerSize: { width: 400, height: 300 },
			topInset: 24,
			leftInset: 48,
			offset: 12,
		});
		assert.equal(clampedLeft.placeBelow, false);
		assert.equal(clampedLeft.left, 48);
	});
});
