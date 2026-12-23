/// <reference types="node" />
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, beforeEach, describe, jest, test } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import { Skia, type SkTypefaceFontProvider } from "react-native-skia";
import { readPreference, writePreference } from "@/platform/preferenceStore";
import type { DocumentBackground } from "../../../document/background";
import {
	createBlankDocument,
	createDocumentFromImage,
	type EditorDocument,
} from "../../../document/document";
import { createDrawingLayer } from "../../../layers/drawing/drawing";
import type { Layer } from "../../../layers/layer";
import { createLoupeLayer } from "../../../layers/loupe/loupe";
import { softShadow } from "../../../layers/shadow";
import { createShapeLayer } from "../../../layers/shape/shape";
import { createSpotlightLayer } from "../../../layers/spotlight/spotlight";
import {
	createTextLayer,
	defaultTextStyle,
	type TextLayer,
	type TextLayerEdit,
	type TextLayerStyle,
	textFontFamily,
	textFonts,
	textFontWeights,
	textLayerStylePatch,
} from "../../../layers/text/text";
import { addTextLayer } from "../../../layers/text/textEdits";
import { useStore } from "../../../store";
import { newTextStyle } from "../newTextStyle";
import { textPresetEdit } from "../textPresets";
import { parseTextStyle } from "../textSettings";
import { useSelectedTextStyle, useTextTool } from "../useTextTool";

let mockProvider: SkTypefaceFontProvider;

jest.mock("../../../render/fonts", () => ({
	getFontProvider: () => mockProvider,
}));

// One face under every family: nothing here depends on how the glyphs look.
beforeAll(() => {
	const data = Skia.Data.fromBytes(
		new Uint8Array(
			readFileSync(
				resolve(__dirname, "../../../../../assets/fonts/Inter-Regular.ttf"),
			),
		),
	);
	const typeface = Skia.Typeface.MakeFromData(data);
	assert.ok(typeface);
	mockProvider = Skia.TypefaceFontProvider.Make();
	for (const font of textFonts) {
		for (const weight of textFontWeights) {
			mockProvider.registerFont(typeface, textFontFamily(font, weight));
		}
	}
});

const INK = "#18191A";
const remembered = textLayerStylePatch(defaultTextStyle);
// The middle of the canvas, where text starts with all of it in view.
const whole = { x: 0, y: 0, width: 1000, height: 1000 };

function canvas(
	background: DocumentBackground,
	...layers: Layer[]
): EditorDocument {
	return { ...createBlankDocument(1000, 1000, background), layers };
}

function assertDark(style: TextLayerStyle) {
	assert.equal(style.color, INK);
	assert.equal(style.shadow, null);
}

function assertAsRemembered(style: TextLayerStyle, from = remembered) {
	assert.deepEqual(style, textLayerStylePatch(from));
}

const startOn = (document: EditorDocument) =>
	newTextStyle(document, remembered, whole);

const gradient = (...colors: [string, string]) => ({
	type: "linear" as const,
	angle: 0,
	colors,
});

function rectangle(
	fillMode: "outline" | "filled",
	size = 400,
	center = { x: 500, y: 500 },
) {
	return createShapeLayer(
		"rectangle",
		{ ...center, rotation: 0, width: size, height: size },
		{ color: "#FF0000", strokeWidth: 10, fillMode },
	);
}

const line = (y: number) =>
	createDrawingLayer({
		type: "pen",
		color: "#000000",
		width: 40,
		points: [100, y, 900, y],
	});

describe("newTextStyle on an empty canvas", () => {
	test("starts dark with no shadow on white and other light colors", () => {
		assertDark(startOn(canvas("#FFFFFF")));
		assertDark(startOn(canvas("#f0f0e0")));
		assertDark(startOn(canvas("#FFD60A")));
	});

	test("starts as remembered on a dark color", () => {
		assertAsRemembered(startOn(canvas("#000000")));
		assertAsRemembered(startOn(canvas("#2F6BFF")));
	});

	test("goes by the average of a gradient's stops", () => {
		assertDark(startOn(canvas(gradient("#E6EBF2", "#C7D2E2"))));
		assertDark(startOn(canvas(gradient("#FFFFFF", "#AAAAAA"))));
		assertAsRemembered(startOn(canvas(gradient("#333942", "#171A20"))));
		assertAsRemembered(startOn(canvas(gradient("#FFFFFF", "#000000"))));
	});

	test("starts as remembered on a see-through canvas", () => {
		assertAsRemembered(startOn(canvas(null)));
	});

	test("keeps everything but the color and shadow", () => {
		const style = {
			...remembered,
			font: "mono" as const,
			fontWeight: "bold" as const,
			align: "left" as const,
			letterSpacing: 0.1,
			shadow: softShadow("#FF0000"),
		};
		assert.deepEqual(newTextStyle(canvas("#FFFFFF"), style, whole), {
			...textLayerStylePatch(style),
			color: INK,
			shadow: null,
		});
	});

	test("leaves a remembered color, outline or box alone", () => {
		for (const patch of [
			{ color: "#FF0000" },
			{ outlineColor: "#000000" },
			{ backgroundColor: "#000000" },
		]) {
			const style = { ...remembered, ...patch };
			assertAsRemembered(newTextStyle(canvas("#FFFFFF"), style, whole), style);
		}
	});

	test("commits without the default shadow", () => {
		const document = canvas("#FFFFFF");
		const style = startOn(document);
		const draft = createTextLayer(document, "", style, whole);
		assert.equal(draft.shadow, undefined);
		const [added] = addTextLayer(
			document,
			"Hi",
			textLayerStylePatch(draft),
			whole,
		).layers;
		assert.ok(added.type === "text");
		assert.equal(added.color, INK);
		assert.equal(added.shadow, undefined);
	});
});

describe("newTextStyle over layers", () => {
	const assertCovered = (layer: Layer) =>
		assertAsRemembered(startOn(canvas("#FFFFFF", layer)));
	const assertUncovered = (layer: Layer) =>
		assertDark(startOn(canvas("#FFFFFF", layer)));

	test("counts a locked photo", () => {
		const photo = createDocumentFromImage("file:///a.jpg", 1000, 1000, true);
		assertAsRemembered(startOn({ ...photo, background: "#FFFFFF" }));
	});

	test("counts a filled shape under the center, unless it's hidden", () => {
		assertCovered(rectangle("filled"));
		assertCovered({ ...rectangle("filled"), locked: true });
		assertUncovered({ ...rectangle("filled"), hidden: true });
		assertUncovered(rectangle("filled", 100, { x: 100, y: 100 }));
	});

	test("counts only the ink of hollow shapes and drawings", () => {
		assertUncovered(rectangle("outline"));
		assertCovered(line(500));
		assertUncovered(line(300));
	});

	test("counts text", () => {
		assertCovered(createTextLayer({ width: 1000, height: 1000 }, "Hello"));
	});

	test("counts a spotlight's dimming, not what it lights", () => {
		const around = createSpotlightLayer({
			x: 300,
			y: 300,
			width: 400,
			height: 400,
		});
		const aside = createSpotlightLayer({
			x: 0,
			y: 0,
			width: 200,
			height: 200,
		});
		assertUncovered(around);
		assertCovered(aside);
		assertUncovered({ ...aside, hidden: true });
	});

	test("counts a loupe's lens", () => {
		assertCovered(
			createLoupeLayer({ x: 300, y: 300, width: 400, height: 400 }),
		);
		assertUncovered(createLoupeLayer({ x: 0, y: 0, width: 200, height: 200 }));
	});

	test("looks at the center of the area the text is placed in", () => {
		const document = canvas("#FFFFFF", rectangle("filled", 200));
		assertAsRemembered(newTextStyle(document, remembered, whole));
		assertDark(
			newTextStyle(document, remembered, {
				x: 0,
				y: 0,
				width: 400,
				height: 400,
			}),
		);
		assertAsRemembered(newTextStyle(document, remembered));
	});
});

const WHITE = defaultTextStyle.color;

const blank = () => createBlankDocument(1000, 1000, "#FFFFFF");
const photo = () => createDocumentFromImage("file:///a.jpg", 1000, 1000, true);

const saved = () => parseTextStyle(readPreference("textStyle"));

function texts() {
	return (useStore.getState().document?.layers ?? []).filter(
		(layer): layer is TextLayer => layer.type === "text",
	);
}

async function startText(document: EditorDocument) {
	useStore.getState().actions.openDocument(document, null);
	const { result } = await renderHook(() =>
		useTextTool({
			document,
			close: jest.fn(),
			view: {
				zoomToArea: jest.fn(),
				fit: jest.fn(),
				visibleArea: () => undefined,
			},
		}),
	);
	const draft = () => {
		const { target } = result.current.edit;
		assert.ok(target.kind === "text");
		return target.layer;
	};
	const style = (patch: TextLayerEdit) =>
		act(() => result.current.style(patch));
	const typeAndCommit = async () => {
		await act(() => result.current.changeText("Hello"));
		await act(() => result.current.commit());
		return texts().at(-1) as TextLayer;
	};
	return { result, draft, style, typeAndCommit };
}

beforeEach(() => {
	writePreference("textStyle", undefined);
});

describe("new text", () => {
	test("is dark on a white canvas, as typed and as committed", async () => {
		const tool = await startText(blank());
		assert.equal(tool.draft().color, INK);
		assert.equal(tool.draft().shadow, undefined);
		const added = await tool.typeAndCommit();
		assert.equal(added.color, INK);
		assert.equal(added.shadow, undefined);
		assert.equal(saved().color, WHITE);
	});

	test("on a photo is white again after dark text", async () => {
		await (await startText(blank())).typeAndCommit();
		const tool = await startText(photo());
		assert.equal(tool.draft().color, WHITE);
		assert.ok(tool.draft().shadow);
	});

	test("doesn't have its dark color remembered when restyled", async () => {
		const tool = await startText(blank());
		await tool.style({ font: "mono" });
		await tool.style({ align: "left" });
		await tool.style({ fontWeight: "regular" });
		await tool.style({ shadow: softShadow() });
		await tool.style({ shadow: { ...softShadow(), color: "#FF0000" } });
		assert.equal(tool.draft().color, INK);
		assert.equal(saved().color, WHITE);
		await tool.typeAndCommit();
		assert.equal(saved().color, WHITE);
		assert.equal(saved().font, "mono");
	});

	test("doesn't have its dark color remembered when restyled later", async () => {
		const added = await (await startText(blank())).typeAndCommit();
		const { result } = await renderHook(() => useSelectedTextStyle(added));
		await act(() => result.current.style({ font: "serif" }));
		assert.equal(texts()[0].color, INK);
		assert.equal(saved().color, WHITE);
	});

	test("keeps a picked white, and a preset's color", async () => {
		const tool = await startText(blank());
		await tool.style({ color: WHITE });
		assert.equal((await tool.typeAndCommit()).color, WHITE);

		const preset = await startText(blank());
		await preset.style(textPresetEdit("clean"));
		assert.equal(preset.draft().color, WHITE);
		assert.ok(preset.draft().shadow);
	});

	test("stays in a picked color everywhere", async () => {
		await (await startText(blank())).style({ color: "#FF0000" });
		assert.equal((await startText(blank())).draft().color, "#FF0000");
		assert.equal((await startText(photo())).draft().color, "#FF0000");
	});
});
