/// <reference types="node" />
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, jest, test } from "@jest/globals";
import {
	AlphaType,
	ColorType,
	PaintStyle,
	Skia,
	type SkPicture,
	type SkTypefaceFontProvider,
} from "react-native-skia";
import { createDocumentFromImage } from "../../../document/document";
import { crispShadow, shadowReach, softShadow } from "../../shadow";
import { createTextLayer, type TextLayer } from "../text";

let mockProvider: SkTypefaceFontProvider;

jest.mock("../../../render/fonts", () => ({
	getFontProvider: () => mockProvider,
}));

import {
	layoutTextLayer,
	textCaretLayout,
	textCaretRect,
	textHitTest,
	textLayerBounds,
	textSelectionRects,
	textVisualLineRange,
} from "../textLayerLayout";

beforeAll(() => {
	const bytes = new Uint8Array(
		readFileSync(
			resolve(__dirname, "../../../../../assets/fonts/Inter-Regular.ttf"),
		),
	);
	const data = Skia.Data.fromBytes(bytes);
	const typeface = Skia.Typeface.MakeFromData(data);
	data.dispose();
	assert.ok(typeface, "expected Inter-Regular.ttf to load in CanvasKit");
	mockProvider = Skia.TypefaceFontProvider.Make();
	mockProvider.registerFont(typeface, "Inter-Regular");
});

const baseLayer = (overrides: Partial<TextLayer> = {}): TextLayer => ({
	...createTextLayer(
		createDocumentFromImage("file:///photo.jpg", 1000, 800, true),
		"Hi",
		{ font: "sans", fontWeight: undefined, shadow: null, align: "left" },
	),
	fontSize: 40,
	maxWidth: 400,
	...overrides,
});

describe("layoutTextLayer auto vs fixed widthMode", () => {
	test("keeps omitted widthMode pixel-identical to explicit auto shrink-to-fit", () => {
		const legacy = baseLayer({ text: "Short line" });
		const explicitAuto = baseLayer({ text: "Short line", widthMode: "auto" });

		const legacyLayout = layoutTextLayer(legacy);
		const autoLayout = layoutTextLayer(explicitAuto);

		assert.ok(legacyLayout.width < legacy.maxWidth);
		assert.equal(legacyLayout.width, autoLayout.width);
		assert.equal(legacyLayout.height, autoLayout.height);
		assert.deepEqual(textLayerBounds(legacy), textLayerBounds(explicitAuto));
		assert.deepEqual(textCaretRect(legacy, 2), textCaretRect(explicitAuto, 2));
	});

	test("lays out fixed widthMode at exact maxWidth across bounds, alignments, caret, selection, and hit-testing", () => {
		const leftFixed = baseLayer({
			text: "Hi",
			align: "left",
			maxWidth: 400,
			widthMode: "fixed",
		});
		const centerFixed = baseLayer({
			text: "Hi",
			align: "center",
			maxWidth: 400,
			widthMode: "fixed",
		});
		const rightFixed = baseLayer({
			text: "Hi",
			align: "right",
			maxWidth: 400,
			widthMode: "fixed",
		});

		const layout = layoutTextLayer(leftFixed);
		assert.equal(layout.width, 400);

		// SELECTION_GAP = 0.2 -> padX = 0.2 * 40 = 8 -> halfWidth = 200 + 8 = 208.
		const bounds = textLayerBounds(leftFixed);
		assert.ok(Math.abs(bounds.halfWidth - 208) < 1e-6);

		//With box background: BOX_PADDING.x = 0.3 + SELECTION_GAP = 0.5 -> padX = 20 -> halfWidth = 220.
		const boxedFixed = baseLayer({
			text: "Hi",
			align: "left",
			maxWidth: 400,
			widthMode: "fixed",
			backgroundColor: "#000000",
		});
		assert.ok(layoutTextLayer(boxedFixed).background !== null);
		assert.ok(Math.abs(textLayerBounds(boxedFixed).halfWidth - 220) < 1e-6);

		// Caret at start aligns to -maxWidth/2 for left, near 0-centered glyph start for center,
		// and end caret aligns to +maxWidth/2 for right.
		const leftStart = textCaretRect(leftFixed, 0);
		const centerStart = textCaretRect(centerFixed, 0);
		const rightEnd = textCaretRect(rightFixed, 2);

		assert.ok(
			Math.abs(leftStart.x - -200) < 1,
			`expected left start caret near -200, got ${leftStart.x}`,
		);
		assert.ok(
			centerStart.x > -100 && centerStart.x < 0,
			`expected centered start caret near center, got ${centerStart.x}`,
		);
		assert.ok(
			Math.abs(rightEnd.x - 200) < 1,
			`expected right end caret near +200, got ${rightEnd.x}`,
		);

		// Selection rects and hit-testing operate in the same [-200, +200] layer coordinate frame.
		const rects = textSelectionRects(leftFixed, { start: 0, end: 2 });
		assert.equal(rects.length, 1);
		assert.ok(Math.abs(rects[0].x - -200) < 1);

		assert.equal(textHitTest(leftFixed, { x: -199, y: 0 }).index, 0);
		assert.equal(textHitTest(leftFixed, { x: 180, y: 0 }).index, 2);
		assert.equal(textHitTest(rightFixed, { x: -180, y: 0 }).index, 0);
	});
});

async function renderPicturePixels(
	picture: SkPicture,
	width: number,
	height: number,
	originX = width / 2,
	originY = height / 2,
): Promise<Uint8Array> {
	const surface = Skia.Surface.MakeOffscreen(width, height);
	assert.ok(surface, "expected offscreen SkSurface");
	const canvas = surface.getCanvas();
	canvas.clear(Skia.Color("transparent"));
	canvas.save();
	canvas.translate(originX, originY);
	canvas.drawPicture(picture);
	canvas.restore();
	surface.flush();
	const snapshot = surface.makeImageSnapshot();
	const pixels = await snapshot.readPixels(0, 0, {
		width,
		height,
		colorType: ColorType.RGBA_8888,
		alphaType: AlphaType.Unpremul,
	});
	snapshot.dispose();
	surface.dispose();
	assert.ok(pixels instanceof Uint8Array, "expected RGBA Uint8Array pixels");
	return pixels;
}

function alphaAt(
	pixels: Uint8Array,
	width: number,
	x: number,
	y: number,
): number {
	const ix = Math.round(x);
	const iy = Math.round(y);
	return pixels[(iy * width + ix) * 4 + 3] ?? 0;
}

function countNonTransparentPixels(pixels: Uint8Array): number {
	let count = 0;
	for (let i = 3; i < pixels.length; i += 4) {
		if (pixels[i] > 0) count++;
	}
	return count;
}

describe("Phase 3 text styling layout and rendering", () => {
	test("keeps legacy TextLayer pixel-identical when all Phase 3 fields are omitted", async () => {
		const legacy = baseLayer({
			text: "Hello world",
			color: "#FFFFFF",
			outlineColor: "#000000",
			backgroundColor: "#222222",
			align: "center",
		});
		const explicitDefaults = baseLayer({
			text: "Hello world",
			color: "#FFFFFF",
			outlineColor: "#000000",
			outlineWidth: 0.15,
			backgroundColor: "#222222",
			backgroundStyle: "lines",
			backgroundRadius: 0.2,
			backgroundOpacity: 1,
			shadow: null,
			align: "center",
			letterSpacing: 0,
			textCase: "none",
		});

		const a = layoutTextLayer(legacy);
		const b = layoutTextLayer(explicitDefaults);

		assert.equal(a.width, b.width);
		assert.equal(a.height, b.height);
		assert.equal(a.lineHeight, b.lineHeight);
		assert.deepEqual(
			textLayerBounds(legacy),
			textLayerBounds(explicitDefaults),
		);
		assert.deepEqual(
			textCaretRect(legacy, 5),
			textCaretRect(explicitDefaults, 5),
		);

		const pixelsA = await renderPicturePixels(a.text, 400, 200);
		const pixelsB = await renderPicturePixels(b.text, 400, 200);
		assert.deepEqual(pixelsA, pixelsB);
	});

	test("renders shadow with expanded recording bounds and disposes every transient handle", async () => {
		const origPaint = Skia.Paint.bind(Skia);
		const origMakeDropShadow = Skia.ImageFilter.MakeDropShadow.bind(
			Skia.ImageFilter,
		);
		const origRecorder = Skia.PictureRecorder.bind(Skia);
		const origBuilderMake = Skia.ParagraphBuilder.Make.bind(
			Skia.ParagraphBuilder,
		);

		let livePaints = 0;
		let liveFilters = 0;
		let liveRecorders = 0;
		let liveBuilders = 0;

		const paintSpy = jest.spyOn(Skia, "Paint").mockImplementation(() => {
			const paint = origPaint();
			livePaints++;
			const origDispose = paint.dispose.bind(paint);
			paint.dispose = () => {
				livePaints--;
				origDispose();
			};
			return paint;
		});
		const filterSpy = jest
			.spyOn(Skia.ImageFilter, "MakeDropShadow")
			.mockImplementation((dx, dy, sx, sy, color, input, crop) => {
				const filter = origMakeDropShadow(dx, dy, sx, sy, color, input, crop);
				liveFilters++;
				const origDispose = filter.dispose.bind(filter);
				filter.dispose = () => {
					liveFilters--;
					origDispose();
				};
				return filter;
			});
		const recorderSpy = jest
			.spyOn(Skia, "PictureRecorder")
			.mockImplementation(() => {
				const rec = origRecorder();
				liveRecorders++;
				const origDispose = rec.dispose.bind(rec);
				rec.dispose = () => {
					liveRecorders--;
					origDispose();
				};
				return rec;
			});
		const builderSpy = jest
			.spyOn(Skia.ParagraphBuilder, "Make")
			.mockImplementation((style, provider) => {
				const builder = origBuilderMake(style, provider);
				liveBuilders++;
				const origDispose = builder.dispose?.bind(builder);
				builder.dispose = () => {
					liveBuilders--;
					origDispose?.();
				};
				return builder;
			});

		try {
			// Large offset pushes shadow well beyond the default fontSize * 2 recording margin.
			const farShadow = {
				color: "#FF0000",
				blur: 0.2,
				offsetX: 2,
				offsetY: 1.5,
				opacity: 0.9,
			};
			const shadowed = baseLayer({
				text: "Hi",
				color: "#FFFFFF",
				outlineColor: "#000000",
				backgroundColor: "#000000",
				shadow: farShadow,
			});
			const layout = layoutTextLayer(shadowed);

			assert.equal(livePaints, 0, "expected all SkPaints disposed");
			assert.equal(liveFilters, 0, "expected all SkImageFilters disposed");
			assert.equal(
				liveRecorders,
				0,
				"expected all SkPictureRecorders disposed",
			);
			assert.equal(
				liveBuilders,
				0,
				"expected all SkParagraphBuilders disposed",
			);

			// Selection bounds remain aligned to text/background without shadow bloat.
			const unshadowed = baseLayer({
				text: "Hi",
				color: "#FFFFFF",
				outlineColor: "#000000",
				backgroundColor: "#000000",
			});
			assert.deepEqual(textLayerBounds(shadowed), textLayerBounds(unshadowed));

			// Verify shadow pixels actually land at the far offset (80px right, 60px down).
			const size = 400;
			const reach = shadowReach(farShadow, shadowed.fontSize);
			assert.ok(reach.right > 80 && reach.bottom > 60);
			const pixels = await renderPicturePixels(layout.text, size, size);
			const dx = Math.round(farShadow.offsetX * shadowed.fontSize);
			const dy = Math.round(farShadow.offsetY * shadowed.fontSize);
			assert.ok(
				alphaAt(pixels, size, size / 2 + dx, size / 2 + dy) > 20,
				"expected unclipped shadow pixels at far offset",
			);

			// Crisp shadow (blur = 0) and soft shadow preset also render cleanly with 0 leaks.
			const crisp = layoutTextLayer(
				baseLayer({ text: "Hi", shadow: crispShadow("#000000") }),
			);
			const soft = layoutTextLayer(
				baseLayer({ text: "Hi", shadow: softShadow("#000000") }),
			);
			assert.ok(
				countNonTransparentPixels(
					await renderPicturePixels(crisp.text, 200, 200),
				) > 0,
			);
			assert.ok(
				countNonTransparentPixels(
					await renderPicturePixels(soft.text, 200, 200),
				) > 0,
			);
			assert.equal(livePaints, 0);
			assert.equal(liveFilters, 0);
			assert.equal(liveRecorders, 0);
			assert.equal(liveBuilders, 0);
		} finally {
			paintSpy.mockRestore();
			filterSpy.mockRestore();
			recorderSpy.mockRestore();
			builderSpy.mockRestore();
		}
	});

	test("applies outlineWidth, backgroundStyle block vs lines, backgroundRadius, and backgroundOpacity", async () => {
		const thin = layoutTextLayer(
			baseLayer({
				text: "O",
				color: "#FFFFFF",
				outlineColor: "#000000",
				outlineWidth: 0.05,
			}),
		);
		const thick = layoutTextLayer(
			baseLayer({
				text: "O",
				color: "#FFFFFF",
				outlineColor: "#000000",
				outlineWidth: 0.4,
			}),
		);
		assert.ok(
			countNonTransparentPixels(
				await renderPicturePixels(thick.text, 200, 200),
			) >
				countNonTransparentPixels(
					await renderPicturePixels(thin.text, 200, 200),
				),
			"expected thicker outlineWidth to paint more pixels",
		);

		// Multi-line text with one wide line and one narrow line: "block" fills the full
		// width behind the short line while "lines" wraps tightly around the short line.
		const multiLines = layoutTextLayer(
			baseLayer({
				text: "A very wide first line\nHi",
				align: "left",
				backgroundColor: "#000000",
				backgroundStyle: "lines",
				backgroundRadius: 0,
			}),
		);
		const multiBlock = layoutTextLayer(
			baseLayer({
				text: "A very wide first line\nHi",
				align: "left",
				backgroundColor: "#000000",
				backgroundStyle: "block",
				backgroundRadius: 0,
			}),
		);
		assert.ok(multiLines.background && multiBlock.background);
		const sampleX = multiBlock.width / 2 - 4;
		const sampleY = multiBlock.height / 2 - 4;
		assert.equal(
			multiLines.background.contains(sampleX, sampleY),
			false,
			"lines background should not fill empty space beside short second line",
		);
		assert.equal(
			multiBlock.background.contains(sampleX, sampleY),
			true,
			"block background should cover the full laid-out block",
		);

		// backgroundRadius: 0 keeps sharp corners, 0.6 rounds them away.
		const sharp = layoutTextLayer(
			baseLayer({
				text: "Box",
				backgroundColor: "#000000",
				backgroundStyle: "block",
				backgroundRadius: 0,
			}),
		);
		const pill = layoutTextLayer(
			baseLayer({
				text: "Box",
				backgroundColor: "#000000",
				backgroundStyle: "block",
				backgroundRadius: 0.6,
			}),
		);
		assert.ok(sharp.background && pill.background);
		const sharpBounds = sharp.background.computeTightBounds();
		const cornerX = sharpBounds.x + 1;
		const cornerY = sharpBounds.y + 1;
		assert.equal(sharp.background.contains(cornerX, cornerY), true);
		assert.equal(pill.background.contains(cornerX, cornerY), false);

		// Shadowed background respects backgroundOpacity cleanly without double-darkening.
		const opaqueBg = layoutTextLayer(
			baseLayer({
				text: " ",
				widthMode: "fixed",
				maxWidth: 120,
				backgroundColor: "#000000",
				backgroundStyle: "block",
				backgroundOpacity: 1,
				shadow: crispShadow("#000000"),
			}),
		);
		const fadedBg = layoutTextLayer(
			baseLayer({
				text: " ",
				widthMode: "fixed",
				maxWidth: 120,
				backgroundColor: "#000000",
				backgroundStyle: "block",
				backgroundOpacity: 0.3,
				shadow: {
					color: "#000000",
					blur: 0,
					offsetX: 1,
					offsetY: 1,
					opacity: 0.5,
				},
			}),
		);
		const opaquePixels = await renderPicturePixels(opaqueBg.text, 300, 300);
		const fadedPixels = await renderPicturePixels(fadedBg.text, 300, 300);
		const opaqueAlpha = alphaAt(opaquePixels, 300, 150, 150);
		const fadedAlpha = alphaAt(fadedPixels, 300, 150, 150);
		assert.equal(opaqueAlpha, 255);
		assert.ok(
			fadedAlpha > 50 && fadedAlpha < 110,
			`expected faded block alpha near 76 (0.3 * 255), got ${fadedAlpha}`,
		);

		// Direct Path paint sanity check for non-shadowed lines background.
		const surface = Skia.Surface.MakeOffscreen(100, 100);
		assert.ok(surface);
		const paint = Skia.Paint();
		paint.setStyle(PaintStyle.Fill);
		paint.setColor(Skia.Color("#000000"));
		paint.setAlphaf(0.4);
		surface.getCanvas().drawPath(sharp.background, paint);
		paint.dispose();
		surface.dispose();
	});

	test("applies lineHeight and letterSpacing across layout and caret geometry", () => {
		const tight = baseLayer({ text: "Line 1\nLine 2", lineHeight: 0.9 });
		const loose = baseLayer({ text: "Line 1\nLine 2", lineHeight: 2.0 });
		const tightLayout = layoutTextLayer(tight);
		const looseLayout = layoutTextLayer(loose);

		assert.ok(
			looseLayout.height > tightLayout.height * 1.6,
			`expected loose height (${looseLayout.height}) >> tight height (${tightLayout.height})`,
		);
		assert.ok(looseLayout.lineHeight > tightLayout.lineHeight * 1.6);

		const tightLine2Caret = textCaretRect(tight, 7);
		const looseLine2Caret = textCaretRect(loose, 7);
		assert.ok(
			looseLine2Caret.y - textCaretRect(loose, 0).y >
				tightLine2Caret.y - textCaretRect(tight, 0).y,
		);

		const normalTrack = baseLayer({ text: "HELLO" });
		const wideTrack = baseLayer({ text: "HELLO", letterSpacing: 0.25 });
		const tightTrack = baseLayer({ text: "HELLO", letterSpacing: -0.05 });

		assert.ok(
			layoutTextLayer(wideTrack).width > layoutTextLayer(normalTrack).width,
		);
		assert.ok(
			layoutTextLayer(tightTrack).width < layoutTextLayer(normalTrack).width,
		);

		const normalSpan =
			textCaretRect(normalTrack, 5).x - textCaretRect(normalTrack, 0).x;
		const wideSpan =
			textCaretRect(wideTrack, 5).x - textCaretRect(wideTrack, 0).x;
		assert.ok(
			wideSpan > normalSpan + 20,
			`expected tracked caret span (${wideSpan}) > normal (${normalSpan})`,
		);
	});

	test("maintains caret, selection, visualLineRange, and hitTest parity for textCase uppercase including ß, emoji, é, and i", () => {
		// "ß" -> "SS" expands UTF-16 length from 1 to 2; "👋🏽" (4 UTF-16 units) and
		// "👨‍👩‍👧‍👦" (11 UTF-16 units) stay intact; "é" -> "É" and "i" -> "I".
		const text = "aßb 👋🏽 é i\n👨‍👩‍👧‍👦 ß";
		const upper = baseLayer({
			text,
			align: "left",
			widthMode: "fixed",
			maxWidth: 600,
			textCase: "uppercase",
		});
		const plain = baseLayer({
			text,
			align: "left",
			widthMode: "fixed",
			maxWidth: 600,
		});

		// Caret rects across every grapheme boundary on line 1 stay monotonic and finite.
		// Line 1: "a"(0) "ß"(1) "b"(2) " "(3) "👋🏽"(4..8) " "(8) "é"(9) " "(10) "i"(11) "\n"(12)
		const line1Boundaries = [0, 1, 2, 3, 4, 8, 9, 10, 11, 12];
		let prevX = -Infinity;
		for (const idx of line1Boundaries) {
			const rect = textCaretRect(upper, idx);
			assert.ok(Number.isFinite(rect.x) && Number.isFinite(rect.y));
			assert.ok(
				rect.x >= prevX,
				`caret x regressed at index ${idx}: ${rect.x} < ${prevX}`,
			);
			prevX = rect.x;
		}

		// Selecting "ß" (source [1, 2]) highlights BOTH "S" glyphs ("SS"), wider than "ß" or a single "S".
		const eszettRects = textSelectionRects(upper, { start: 1, end: 2 });
		assert.equal(eszettRects.length, 1);
		const singleS = baseLayer({
			text: "S",
			align: "left",
			widthMode: "fixed",
			maxWidth: 600,
		});
		const singleSRects = textSelectionRects(singleS, { start: 0, end: 1 });
		assert.ok(
			eszettRects[0].width > singleSRects[0].width * 1.5,
			`expected uppercase ß selection (${eszettRects[0].width}) to cover both S glyphs (single S = ${singleSRects[0].width})`,
		);

		// Caret after "ß" (index 2) sits at the right edge of the "SS" selection rect.
		const afterEszett = textCaretRect(upper, 2);
		assert.ok(
			Math.abs(afterEszett.x - (eszettRects[0].x + eszettRects[0].width)) < 1,
			`caret at 2 (${afterEszett.x}) should match right edge of SS selection (${eszettRects[0].x + eszettRects[0].width})`,
		);

		// Visual line ranges return exact source UTF-16 indices on both lines.
		assert.deepEqual(textVisualLineRange(upper, 0), { start: 0, end: 12 });
		assert.deepEqual(textVisualLineRange(upper, 2), { start: 0, end: 12 });
		assert.deepEqual(textVisualLineRange(upper, 13), {
			start: 13,
			end: text.length,
		});
		assert.deepEqual(textVisualLineRange(upper, text.length), {
			start: 13,
			end: text.length,
		});

		// Hit-testing across the entire width never returns an out-of-bounds source index.
		const line1Y =
			textCaretRect(upper, 0).y + textCaretRect(upper, 0).height / 2;
		const line2Y =
			textCaretRect(upper, 13).y + textCaretRect(upper, 13).height / 2;
		for (const x of [-300, -295, -280, -260, -200, 0, 280, 300]) {
			const h1 = textHitTest(upper, { x, y: line1Y });
			const h2 = textHitTest(upper, { x, y: line2Y });
			assert.ok(h1.index >= 0 && h1.index <= text.length);
			assert.ok(h2.index >= 0 && h2.index <= text.length);
		}
		// Tapping far right of line 2 hits source end (`text.length`), not expanded display length.
		assert.equal(textHitTest(upper, { x: 290, y: line2Y }).index, text.length);
		assert.equal(textHitTest(upper, { x: -299, y: line1Y }).index, 0);

		// Caret layout vertical navigation returns valid source indices across lines.
		const caretLayout = textCaretLayout(upper);
		const down = caretLayout.moveVertical(2, 1);
		assert.ok(down.index >= 13 && down.index <= text.length);
		const up = caretLayout.moveVertical(text.length, -1);
		assert.ok(up.index >= 0 && up.index <= 12);

		// Auto-width layout reflects uppercased "ß" -> "SS" expansion.
		const autoLower = layoutTextLayer(baseLayer({ text: "ßßß" }));
		const autoUpper = layoutTextLayer(
			baseLayer({ text: "ßßß", textCase: "uppercase" }),
		);
		assert.ok(autoUpper.width > autoLower.width);
		assert.ok(layoutTextLayer(plain).height > 0);
	});
});
