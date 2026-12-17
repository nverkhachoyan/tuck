/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, jest, test } from "@jest/globals";

type LoadedModule = {
	fallbackFonts: typeof import("../fallbackFonts").fallbackFonts;
	loadFallbackFonts: typeof import("../fallbackFonts").loadFallbackFonts;
	fallbackFontsVersion: typeof import("../fallbackFonts").fallbackFontsVersion;
	onFallbackFonts: typeof import("../fallbackFonts").onFallbackFonts;
};

function loadModule({
	os,
	loadAndroidEmojiFont,
	typeface = { id: "emoji-typeface" },
}: {
	os: "ios" | "android";
	loadAndroidEmojiFont: () => Promise<Uint8Array | null>;
	typeface?: object | null;
}) {
	const registerFont = jest.fn();
	const dispose = jest.fn();
	const fromBytes = jest.fn(() => ({ dispose }));
	const makeFromData = jest.fn(() => typeface);
	const loadNative = jest.fn(loadAndroidEmojiFont);
	let mod!: LoadedModule;

	jest.isolateModules(() => {
		jest.doMock("react-native", () => ({ Platform: { OS: os } }));
		jest.doMock("emoji-font", () => ({ loadAndroidEmojiFont: loadNative }));
		jest.doMock("react-native-skia", () => ({
			Skia: {
				Data: { fromBytes },
				Typeface: { MakeFromData: makeFromData },
			},
		}));
		jest.doMock("../fonts", () => ({
			getFontProvider: () => ({ registerFont }),
		}));
		mod = require("../fallbackFonts") as LoadedModule;
	});

	return { mod, loadNative, registerFont, dispose, fromBytes, makeFromData };
}

describe("native fallbackFonts", () => {
	test("is a no-op on iOS", () => {
		const { mod, loadNative } = loadModule({
			os: "ios",
			loadAndroidEmojiFont: async () => new Uint8Array([1, 2, 3]),
		});
		const result = mod.fallbackFonts({
			text: "😀\u{1FAEA}😀",
			font: "classic",
		});
		assert.deepEqual(result, {
			families: [],
			emojiFamily: null,
			loading: null,
		});
		assert.equal(loadNative.mock.calls.length, 0);
	});

	test("does not load the Android emoji font for non-emoji text or monochrome symbols", () => {
		const { mod, loadNative } = loadModule({
			os: "android",
			loadAndroidEmojiFont: async () => new Uint8Array([1, 2, 3]),
		});
		const result = mod.fallbackFonts({ text: "A ↔ B ™ ©", font: "marker" });
		assert.deepEqual(result, {
			families: [],
			emojiFamily: null,
			loading: null,
		});
		assert.equal(loadNative.mock.calls.length, 0);
	});

	test("loads once on Android when emoji appear, registers it, and notifies listeners", async () => {
		let resolveBytes!: (bytes: Uint8Array | null) => void;
		const { mod, loadNative, registerFont, dispose, fromBytes } = loadModule({
			os: "android",
			loadAndroidEmojiFont: () =>
				new Promise((resolve) => {
					resolveBytes = resolve;
				}),
		});

		const onChange = jest.fn();
		const unsubscribe = mod.onFallbackFonts(onChange);

		const first = mod.fallbackFonts({ text: "😀\u{1FAEA}😀", font: "classic" });
		const second = mod.fallbackFonts({ text: "🐦\u200D🔥", font: "marker" });
		assert.equal(first.emojiFamily, null);
		assert.ok(first.loading);
		assert.equal(second.loading, first.loading);
		assert.equal(loadNative.mock.calls.length, 1);

		const bytes = new Uint8Array([0, 1, 0, 0]);
		resolveBytes(bytes);
		await mod.loadFallbackFonts([{ text: "😀\u{1FAEA}😀", font: "classic" }]);

		assert.equal(fromBytes.mock.calls.length, 1);
		assert.equal(dispose.mock.calls.length, 1);
		assert.equal(registerFont.mock.calls.length, 1);
		assert.equal(mod.fallbackFontsVersion(), 1);
		assert.equal(onChange.mock.calls.length, 1);

		const loaded = mod.fallbackFonts({
			text: "😀\u{1FAEA}😀",
			font: "classic",
		});
		assert.equal(loaded.emojiFamily, "AndroidEmojiCompat");
		assert.equal(loaded.loading, null);

		// Non-emoji layers still do not receive the emoji family.
		const plain = mod.fallbackFonts({ text: "Hello ™", font: "marker" });
		assert.equal(plain.emojiFamily, null);
		assert.equal(plain.loading, null);

		unsubscribe();
	});

	test("falls back cleanly when Play services has no emoji font", async () => {
		const { mod, registerFont } = loadModule({
			os: "android",
			loadAndroidEmojiFont: async () => null,
		});
		const onChange = jest.fn();
		mod.onFallbackFonts(onChange);

		await mod.loadFallbackFonts([{ text: "\u{1FAEA}", font: "classic" }]);

		assert.equal(registerFont.mock.calls.length, 0);
		assert.equal(mod.fallbackFontsVersion(), 0);
		assert.equal(onChange.mock.calls.length, 0);
		assert.deepEqual(
			mod.fallbackFonts({ text: "\u{1FAEA}", font: "classic" }),
			{
				families: [],
				emojiFamily: null,
				loading: null,
			},
		);
	});
});
