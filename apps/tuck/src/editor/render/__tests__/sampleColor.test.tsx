/// <reference types="node" />
import assert from "node:assert/strict";
import { afterAll, beforeAll, describe, jest, test } from "@jest/globals";
import { AlphaType, ColorType, type SkImage, Skia } from "react-native-skia";
import { averageColor, parseHex } from "@/ui/color/color";
import {
	createBlankDocument,
	type EditorDocument,
} from "../../document/document";
import type { Rect } from "../../document/geometry";
import type { Layer } from "../../layers/layer";
import { createLoupeLayer } from "../../layers/loupe/loupe";
import {
	createRedactionBox,
	type RedactionBox,
	type RedactionEffect,
} from "../../layers/redaction/redaction";
import { renderDocument, sampleColor } from "../renderDocument";

// Room around the scene, so a window is cut by the canvas's edges only where a
// case means it to be.
const WIDTH = 1600;
const HEIGHT = 1200;
const AT = { x: 601, y: 451 };
const blur: RedactionEffect = { type: "blur", radius: 24 };
const pixelate: RedactionEffect = { type: "pixelate", size: 32 };

const solid = (rect: Rect) =>
	createRedactionBox(rect, { type: "solid", color: "#FF00FF" });
// Bars of uneven widths and spacing, so no two places average alike.
const content = Array.from({ length: 40 }, (_, i) =>
	solid({
		x: 10 + i * 41 + (i % 4) * 7,
		y: 0,
		width: 8 + (i % 3) * 9,
		height: HEIGHT,
	}),
);
const bands = [14, AT.y + 140].map((y) =>
	solid({ x: 0, y, width: WIDTH, height: 22 }),
);

const at = (x: number, y: number): [number, number] => [AT.x + x, AT.y + y];
const placed = (x: number, y: number, width: number, height: number) => ({
	x: AT.x + x,
	y: AT.y + y,
	width,
	height,
});

function documentWith(...layers: Layer[]): EditorDocument {
	return {
		...createBlankDocument(WIDTH, HEIGHT, "#EEEEEE"),
		layers: [...content, ...bands, ...layers],
	};
}

async function colorAt(
	image: SkImage,
	point: { x: number; y: number },
): Promise<string | null> {
	const left = Math.max(0, point.x - 2);
	const top = Math.max(0, point.y - 2);
	const pixels = await image.readPixels(left, top, {
		width: Math.min(WIDTH, point.x + 3) - left,
		height: Math.min(HEIGHT, point.y + 3) - top,
		colorType: ColorType.RGBA_8888,
		alphaType: AlphaType.Unpremul,
	});
	assert.ok(pixels);
	return averageColor(pixels);
}

async function assertPicksExported(
	document: EditorDocument,
	points: [number, number][],
	{ spareSurface = 0 } = {},
) {
	const image = await renderDocument(document);
	if (spareSurface > 0) {
		const make = Skia.Surface.MakeOffscreen.bind(Skia.Surface);
		jest
			.spyOn(Skia.Surface, "MakeOffscreen")
			.mockImplementation((width, height) =>
				make(width + spareSurface, height + spareSurface),
			);
	}
	const wrong: string[] = [];
	for (const [x, y] of points) {
		const expected = await colorAt(image, { x, y });
		const picked = await sampleColor(document, { x, y });
		const [a, b] = [parseHex(expected ?? ""), parseHex(picked ?? "")];
		assert.ok(a && b);
		if (a.some((channel, i) => Math.abs(channel - b[i]) > 2)) {
			wrong.push(`(${x}, ${y}): exported ${expected}, picked ${picked}`);
		}
	}
	assert.deepEqual(wrong, []);
}

const inner = placed(40, 40, 320, 220);
// Middle, then just inside each side.
const inInner = [
	at(200, 150),
	at(66, 120),
	at(194, 43),
	at(357, 200),
	at(95, 257),
];
const full = { x: 0, y: 0, width: WIDTH, height: HEIGHT };
const atCanvasEdges: [number, number][] = [
	[0, 0],
	[12, 600],
	[WIDTH - 3, 600],
	[800, HEIGHT - 1],
	[WIDTH - 1, HEIGHT - 1],
];

// Turned, and enlarged unevenly from a small box.
function turned(effect: RedactionEffect): RedactionBox {
	const box = createRedactionBox(placed(160, 135, 80, 30), effect);
	return {
		...box,
		transform: { ...box.transform, rotation: 0.6, scaleX: 3, scaleY: 4 },
	};
}

describe("sampleColor", () => {
	// `drawAsPicture` renders through Skia's own reconciler, outside any `act`.
	beforeAll(() => {
		Object.assign(global, { IS_REACT_ACT_ENVIRONMENT: false });
	});

	// A redaction's effects outlive the render that mounted them.
	afterAll(() => new Promise((resolve) => setImmediate(resolve)));

	describe.each([blur, pixelate])("inside a $type box", (effect) => {
		test("picks the exported color in the middle and near its sides", async () => {
			await assertPicksExported(
				documentWith(createRedactionBox(inner, effect)),
				inInner,
			);
		});

		test("picks the exported color at the canvas's edges", async () => {
			await assertPicksExported(
				documentWith(createRedactionBox(full, effect)),
				atCanvasEdges,
			);
		});

		// Web draws into a shared surface that earlier drawings have grown.
		test("picks the exported color from a surface larger than it draws", async () => {
			await assertPicksExported(
				documentWith(createRedactionBox(full, effect)),
				atCanvasEdges,
				{ spareSurface: 500 },
			);
		});

		test("picks the exported color when turned and unevenly scaled", async () => {
			await assertPicksExported(documentWith(turned(effect)), [
				at(200, 150),
				at(170, 120),
				at(230, 180),
			]);
		});

		test("picks the exported color through a loupe", async () => {
			const loupe = createLoupeLayer(placed(230, 30, 150, 150), {
				source: { x: -200, y: 45 },
				zoom: 3,
				shadow: null,
			});
			const box = createRedactionBox(placed(40, 80, 130, 140), effect);
			await assertPicksExported(documentWith(box, loupe), [
				at(305, 105),
				at(270, 120),
				at(340, 80),
			]);
		});
	});

	test("picks the exported color under a redaction over a loupe", async () => {
		const loupe = createLoupeLayer(placed(230, 30, 150, 150), {
			source: { x: -200, y: 45 },
			zoom: 3,
			shadow: null,
		});
		await assertPicksExported(
			documentWith(loupe, createRedactionBox(inner, blur)),
			[at(305, 105), at(270, 120), at(357, 80)],
		);
	});

	test("picks the exported color under stacked redactions", async () => {
		await assertPicksExported(
			documentWith(
				createRedactionBox(inner, pixelate),
				createRedactionBox(inner, blur),
			),
			inInner,
		);
	});
});
