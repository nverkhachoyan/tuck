/// <reference types="node" />
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, jest, test } from "@jest/globals";
import { Skia, type SkTypefaceFontProvider } from "react-native-skia";
import { createDocumentFromImage } from "../../../document/document";
import { createTextLayer, type TextLayer } from "../text";

let mockProvider: SkTypefaceFontProvider;

jest.mock("../../../render/fonts", () => ({
	getFontProvider: () => mockProvider,
}));

import {
	layoutTextLayer,
	textCaretRect,
	textHitTest,
	textLayerBounds,
	textSelectionRects,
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
		{ font: "sans", align: "left" },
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
