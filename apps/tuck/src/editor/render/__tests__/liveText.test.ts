/// <reference types="node" />
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, test } from "@jest/globals";
import { Skia, type SkTypeface } from "react-native-skia";
import {
	liveTextPicture,
	measureLiveTextHalfHeight,
	wrapWorkletLines,
} from "../liveText";

let typeface: SkTypeface;

beforeAll(() => {
	const bytes = new Uint8Array(
		readFileSync(
			resolve(__dirname, "../../../../assets/fonts/Inter-Regular.ttf"),
		),
	);
	const data = Skia.Data.fromBytes(bytes);
	const loaded = Skia.Typeface.MakeFromData(data);
	data.dispose();
	assert.ok(loaded, "expected Inter-Regular.ttf to load in CanvasKit");
	typeface = loaded;
});

describe("wrapWorkletLines", () => {
	test("wraps words at maxWidth, preserves newlines, and splits overly wide words safely", () => {
		const font = Skia.Font(typeface, 40);
		try {
			const wide = wrapWorkletLines(font, "Hello brave new world", 1000);
			assert.equal(wide.length, 1);
			assert.equal(wide[0].text, "Hello brave new world");

			const narrow = wrapWorkletLines(font, "Hello brave new world", 180);
			assert.ok(narrow.length >= 2, `expected wrapping, got ${narrow.length}`);
			assert.equal(
				narrow.map((line) => line.text).join(" "),
				"Hello brave new world",
			);

			const multiline = wrapWorkletLines(font, "First\n\nThird", 1000);
			assert.equal(multiline.length, 3);
			assert.equal(multiline[1].text, "");

			// Single word narrower than maxWidth breaks cleanly without dropping characters.
			const broken = wrapWorkletLines(font, "Supercalifragilistic", 90);
			assert.ok(broken.length >= 3);
			assert.equal(
				broken.map((line) => line.text).join(""),
				"Supercalifragilistic",
			);
		} finally {
			font.dispose();
		}
	});
});

describe("measureLiveTextHalfHeight & liveTextPicture", () => {
	test("tracks wrapped height as maxWidth narrows and returns resting height when line count matches", () => {
		const metrics = {
			text: "Hello brave new world",
			fontSize: 40,
			padX: 8,
			padY: 8,
			lineHeight: 48,
			lineCount: 1,
			restingHeight: 48.5,
			typeface,
		};

		const singleLine = measureLiveTextHalfHeight(metrics, 800);
		assert.equal(singleLine, 48.5 / 2 + 8);

		const wrapped = measureLiveTextHalfHeight(metrics, 160);
		assert.ok(
			wrapped > singleLine,
			`expected wrapped halfHeight (${wrapped}) > singleLine (${singleLine})`,
		);

		// Null typeface falls back to resting height safely.
		assert.equal(
			measureLiveTextHalfHeight({ ...metrics, typeface: null }, 160),
			48.5 / 2 + 8,
		);
	});

	test("renders a Paragraph-free SkPicture across alignments, outline, and background", () => {
		const base = {
			text: "Hello brave new world",
			font: "sans" as const,
			fontSize: 40,
			maxWidth: 180,
			color: "#FFFFFF",
			outlineColor: "#000000",
			backgroundColor: "#111111",
			align: "center" as const,
			lineHeight: 48,
			lineCount: 1,
			restingHeight: 48,
			ascent: 38,
			descent: 10,
			firstBaseline: 38,
			typeface,
		};

		for (const align of ["left", "center", "right"] as const) {
			const pic = liveTextPicture({ ...base, align });
			assert.ok(pic, `expected SkPicture for align=${align}`);
			pic.dispose();
		}

		const plain = liveTextPicture({
			...base,
			outlineColor: null,
			backgroundColor: null,
		});
		assert.ok(plain);
		plain.dispose();

		assert.equal(liveTextPicture({ ...base, typeface: null }), null);
	});
});
