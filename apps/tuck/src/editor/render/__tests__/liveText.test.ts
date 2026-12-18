/// <reference types="node" />
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, jest, test } from "@jest/globals";
import {
	AlphaType,
	ColorType,
	Skia,
	type SkPicture,
	type SkTypeface,
} from "react-native-skia";
import { crispShadow, softShadow } from "../../layers/shadow";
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

	test("honors letterSpacing and textCase in wrapWorkletLines and measureLiveTextHalfHeight", () => {
		const font = Skia.Font(typeface, 40);
		try {
			const untrack = wrapWorkletLines(font, "HELLO WORLD", 1000, 0);
			const tracked = wrapWorkletLines(font, "HELLO WORLD", 1000, 10);
			assert.equal(untrack.length, 1);
			assert.equal(tracked.length, 1);
			assert.ok(
				tracked[0].width > untrack[0].width + 80,
				`expected positive tracking width (${tracked[0].width}) >> untracked (${untrack[0].width})`,
			);

			const wrapWidth = untrack[0].width + 10;
			const narrowTracked = wrapWorkletLines(
				font,
				"HELLO WORLD",
				wrapWidth,
				10,
			);
			const narrowUntracked = wrapWorkletLines(
				font,
				"HELLO WORLD",
				wrapWidth,
				0,
			);
			assert.equal(narrowUntracked.length, 1);
			assert.ok(narrowTracked.length > narrowUntracked.length);
		} finally {
			font.dispose();
		}

		// Uppercase "ßßßß ßßßß" expands to "SSSSSSSS SSSSSSSS" and wraps taller than lowercase.
		const baseMetrics = {
			text: "ßßßß ßßßß",
			fontSize: 40,
			padX: 8,
			padY: 8,
			lineHeight: 48,
			lineCount: 1,
			restingHeight: 48,
			typeface,
		};
		const lowerH = measureLiveTextHalfHeight(baseMetrics, 240);
		const upperH = measureLiveTextHalfHeight(
			{ ...baseMetrics, textCase: "uppercase" },
			240,
		);
		assert.ok(
			upperH > lowerH,
			`expected uppercase ß height (${upperH}) > lowercase (${lowerH})`,
		);

		const untrackedH = measureLiveTextHalfHeight(
			{ ...baseMetrics, text: "Hello World" },
			240,
		);
		const trackedH = measureLiveTextHalfHeight(
			{ ...baseMetrics, text: "Hello World", letterSpacing: 0.25 },
			240,
		);
		assert.ok(
			trackedH > untrackedH,
			`expected tracked height (${trackedH}) > untracked (${untrackedH})`,
		);
	});

	test("renders uppercase, tracking, block background, backgroundOpacity, outlineWidth, and shadow with zero leaked handles", async () => {
		const renderPixels = async (
			pic: SkPicture,
			size: number,
		): Promise<Uint8Array> => {
			const surface = Skia.Surface.MakeOffscreen(size, size);
			assert.ok(surface);
			const canvas = surface.getCanvas();
			canvas.clear(Skia.Color("transparent"));
			canvas.save();
			canvas.translate(size / 2, size / 2);
			canvas.drawPicture(pic);
			canvas.restore();
			surface.flush();
			const snap = surface.makeImageSnapshot();
			const pixels = await snap.readPixels(0, 0, {
				width: size,
				height: size,
				colorType: ColorType.RGBA_8888,
				alphaType: AlphaType.Unpremul,
			});
			snap.dispose();
			surface.dispose();
			assert.ok(pixels instanceof Uint8Array);
			return pixels;
		};
		const alphaAt = (pixels: Uint8Array, size: number, x: number, y: number) =>
			pixels[(Math.round(y) * size + Math.round(x)) * 4 + 3] ?? 0;

		const origFont = Skia.Font.bind(Skia);
		const origPaint = Skia.Paint.bind(Skia);
		const origDropShadow = Skia.ImageFilter.MakeDropShadow.bind(
			Skia.ImageFilter,
		);
		const origRecorder = Skia.PictureRecorder.bind(Skia);
		const origPathBuilder = Skia.PathBuilder.Make.bind(Skia.PathBuilder);

		let liveFonts = 0;
		let livePaints = 0;
		let liveFilters = 0;
		let liveRecorders = 0;
		let livePathBuilders = 0;

		const fontSpy = jest.spyOn(Skia, "Font").mockImplementation((tf, size) => {
			const f = origFont(tf, size);
			liveFonts++;
			const d = f.dispose.bind(f);
			f.dispose = () => {
				liveFonts--;
				d();
			};
			return f;
		});
		const paintSpy = jest.spyOn(Skia, "Paint").mockImplementation(() => {
			const p = origPaint();
			livePaints++;
			const d = p.dispose.bind(p);
			p.dispose = () => {
				livePaints--;
				d();
			};
			return p;
		});
		const filterSpy = jest
			.spyOn(Skia.ImageFilter, "MakeDropShadow")
			.mockImplementation((dx, dy, sx, sy, c, inp, crop) => {
				const fl = origDropShadow(dx, dy, sx, sy, c, inp, crop);
				liveFilters++;
				const d = fl.dispose.bind(fl);
				fl.dispose = () => {
					liveFilters--;
					d();
				};
				return fl;
			});
		const recorderSpy = jest
			.spyOn(Skia, "PictureRecorder")
			.mockImplementation(() => {
				const r = origRecorder();
				liveRecorders++;
				const d = r.dispose.bind(r);
				r.dispose = () => {
					liveRecorders--;
					d();
				};
				return r;
			});
		const builderSpy = jest
			.spyOn(Skia.PathBuilder, "Make")
			.mockImplementation(() => {
				const b = origPathBuilder();
				livePathBuilders++;
				const d = b.dispose.bind(b);
				b.dispose = () => {
					livePathBuilders--;
					d();
				};
				return b;
			});

		try {
			const farShadow = {
				color: "#FF0000",
				blur: 0.15,
				offsetX: 2,
				offsetY: 1.5,
				opacity: 0.9,
			};
			const styled = liveTextPicture({
				text: "aß\nHi",
				font: "sans",
				fontSize: 40,
				maxWidth: 180,
				color: "#FFFFFF",
				outlineColor: "#000000",
				outlineWidth: 0.3,
				backgroundColor: "#0000FF",
				backgroundStyle: "block",
				backgroundRadius: 0.1,
				backgroundOpacity: 0.5,
				shadow: farShadow,
				align: "left",
				lineHeight: 56,
				lineCount: 2,
				restingHeight: 112,
				ascent: 40,
				descent: 16,
				firstBaseline: 40,
				letterSpacing: 0.2,
				textCase: "uppercase",
				typeface,
			});
			assert.ok(styled);

			assert.equal(liveFonts, 0, "expected all SkFonts disposed");
			assert.equal(livePaints, 0, "expected all SkPaints disposed");
			assert.equal(liveFilters, 0, "expected all SkImageFilters disposed");
			assert.equal(
				liveRecorders,
				0,
				"expected all SkPictureRecorders disposed",
			);
			assert.equal(livePathBuilders, 0, "expected all SkPathBuilders disposed");

			const size = 440;
			const pixels = await renderPixels(styled, size);
			// Block background fills bottom-right beside short second line "HI".
			assert.ok(
				alphaAt(pixels, size, size / 2 + 80, size / 2 + 40) > 60,
				"expected block background fill beside short line",
			);
			// Far drop shadow renders unclipped at (+80, +60) past the block center.
			assert.ok(
				alphaAt(pixels, size, size / 2 + 80 + 80, size / 2 + 40 + 60) > 15,
				"expected unclipped drop shadow at far offset",
			);
			styled.dispose();

			// Negative tracking and crisp/soft presets also succeed with zero leaks.
			for (const shadow of [softShadow(), crispShadow(), null]) {
				const pic = liveTextPicture({
					text: "Tracking test",
					font: "sans",
					fontSize: 40,
					maxWidth: 260,
					color: "#FFFFFF",
					outlineColor: "#000000",
					backgroundColor: null,
					shadow,
					align: "center",
					lineHeight: 48,
					lineCount: 1,
					restingHeight: 48,
					ascent: 38,
					descent: 10,
					firstBaseline: 38,
					letterSpacing: -0.05,
					textCase: "uppercase",
					typeface,
				});
				assert.ok(pic);
				pic.dispose();
			}
			assert.equal(liveFonts, 0);
			assert.equal(livePaints, 0);
			assert.equal(liveFilters, 0);
			assert.equal(liveRecorders, 0);
			assert.equal(livePathBuilders, 0);
		} finally {
			fontSpy.mockRestore();
			paintSpy.mockRestore();
			filterSpy.mockRestore();
			recorderSpy.mockRestore();
			builderSpy.mockRestore();
		}
	});
});
