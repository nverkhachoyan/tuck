/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "@jest/globals";
import {
	type FontSlice,
	parseFontIndex,
	slicesFor,
	undrawnClusters,
} from "../fallbackSlices.ts";

const slices = parseFontIndex({
	sans: { "greek.woff2": "370-377,37a-3ff", "cyrillic.woff2": "400-45f" },
	thai: { "thai.woff2": "e01-e5b,200c-200d" },
	emoji: {
		"keycaps.woff2": "30-39,20e3,fe0f",
		"hearts.woff2": "2764,1f44d",
		"people.woff2": "200d,1f3fb-1f3ff,1f44d,1f466-1f469",
	},
	jp: { "jp-1.woff2": "65e5,672c", "jp-2.woff2": "3042-3093" },
	sc: { "sc-1.woff2": "65e5,6c49" },
});

const basicLatin = (codePoint: number) => codePoint < 0x7f;

function files(
	text: string,
	{
		languages = ["en-US"],
		lacks = () => false,
	}: {
		languages?: string[];
		lacks?: (slice: FontSlice, codePoint: number) => boolean;
	} = {},
) {
	const clusters = undrawnClusters(text, basicLatin);
	return slicesFor(clusters, slices, { text, languages, lacks }).map(
		({ file }) => file,
	);
}

test("asks for nothing the text's font can draw", () => {
	assert.deepEqual(undrawnClusters("Hi there,\nyou​!", basicLatin), []);
	assert.deepEqual(files("Hi there"), []);
});

test("asks for each file once, in the order they're tried", () => {
	assert.deepEqual(files("สวัสดี Привет Привет ไทย"), [
		"cyrillic.woff2",
		"thai.woff2",
	]);
	assert.deepEqual(files("ͰͷϿ"), ["greek.woff2"]);
	assert.deepEqual(files("ௐ"), []);
});

test("takes an emoji of several characters from one file", () => {
	assert.deepEqual(files("👍"), ["hearts.woff2"]);
	assert.deepEqual(files("👍🏽"), ["people.woff2"]);
	assert.deepEqual(files("👨‍👩‍👧"), ["people.woff2"]);
	assert.deepEqual(files("1️⃣"), ["keycaps.woff2"]);
	assert.deepEqual(files("❤️"), ["hearts.woff2"]);
});

test("draws Chinese characters as the text's language does", () => {
	assert.deepEqual(files("日"), ["sc-1.woff2"]);
	assert.deepEqual(files("日", { languages: ["en", "ja-JP"] }), ["jp-1.woff2"]);
	assert.deepEqual(files("日", { languages: ["zh-CN", "ja"] }), ["sc-1.woff2"]);
	assert.deepEqual(files("日ん"), ["jp-1.woff2", "jp-2.woff2"]);
	assert.deepEqual(files("汉本"), ["sc-1.woff2", "jp-1.woff2"]);
});

test("moves on from a file that lacks what it claims", () => {
	assert.deepEqual(files("日", { lacks: ({ family }) => family === "sc" }), [
		"jp-1.woff2",
	]);
});
