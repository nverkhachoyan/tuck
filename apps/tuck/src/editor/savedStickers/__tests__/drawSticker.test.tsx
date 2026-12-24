/// <reference types="node" />
import assert from "node:assert/strict";
import { beforeAll, describe, expect, jest, test } from "@jest/globals";
import { AlphaType, ColorType, type SkImage, Skia } from "react-native-skia";
import { writeTemporaryPng } from "@/platform/temporaryFile";
import { layerVisualBounds } from "../../canvas/selection/layerBounds";
import { createBlankDocument } from "../../document/document";
import { createImageLayer } from "../../layers/image/image";
import type { Layer } from "../../layers/layer";
import { createLoupeLayer } from "../../layers/loupe/loupe";
import { createSpotlightLayer } from "../../layers/spotlight/spotlight";
import { drawSticker } from "../saveSticker";

jest.mock("@/platform/temporaryFile", () => ({
	writeTemporaryPng: jest.fn(() => "file:///sticker.png"),
}));
jest.mock("../../render/decodeImageLayers", () => ({
	decodeImageLayers: async () => ({
		images: new Map([["photo", mockPhoto()]]),
		release: () => {},
	}),
}));

// A canvas cropped from a photo, which is red past where it was cut.
const canvas = createBlankDocument(300, 200, null);
const PHOTO = { width: 400, height: 200 };

function mockPhoto(): SkImage {
	const { width, height } = PHOTO;
	const pixels = new Uint8Array(width * height * 4);
	for (let i = 0; i < width * height; i++) {
		const kept = i % width < canvas.width;
		pixels.set(kept ? [128, 128, 128, 255] : [255, 0, 0, 255], i * 4);
	}
	const image = Skia.Image.MakeRaster(
		{
			...PHOTO,
			colorType: ColorType.RGBA_8888,
			alphaType: AlphaType.Unpremul,
		},
		Skia.Data.fromBytes(pixels),
		width * 4,
	);
	assert.ok(image);
	return image;
}

const placed = createImageLayer(
	canvas,
	"photo",
	PHOTO.width,
	PHOTO.height,
	true,
);
const photo = {
	...placed,
	locked: true,
	transform: { ...placed.transform, x: 200, y: 100, scaleX: 1, scaleY: 1 },
};
// Its lens looks across the canvas's right edge.
const loupe = createLoupeLayer(
	{ x: 100, y: 50, width: 100, height: 100 },
	{ source: { x: 150, y: 0 }, connector: false, shadow: null },
);
const spotlight = createSpotlightLayer({
	x: 20,
	y: 20,
	width: 40,
	height: 40,
});

async function draw(layers: Layer[]) {
	const sticker = await drawSticker(layers, layerVisualBounds, canvas);
	const bytes = jest.mocked(writeTemporaryPng).mock.lastCall?.[0];
	assert.ok(bytes);
	const image = Skia.Image.MakeFromEncoded(Skia.Data.fromBytes(bytes));
	assert.ok(image);
	const pixels = await image.readPixels(0, 0, {
		width: sticker.width,
		height: sticker.height,
		colorType: ColorType.RGBA_8888,
		alphaType: AlphaType.Unpremul,
	});
	assert.ok(pixels instanceof Uint8Array);
	let red = false;
	for (let i = 0; i < pixels.length; i += 4) {
		red ||= pixels[i] - pixels[i + 1] > 200 && pixels[i + 3] > 0;
	}
	return { ...sticker, red };
}

describe("drawSticker", () => {
	// `drawAsPicture` renders through Skia's own reconciler, outside any `act`.
	beforeAll(() => {
		Object.assign(global, { IS_REACT_ACT_ENVIRONMENT: false });
	});

	test("keeps what was cropped off the photo out, lens included", async () => {
		const sticker = await draw([photo, loupe]);
		expect(sticker.red).toBe(false);
		expect(sticker.width / sticker.height).toBeCloseTo(300 / 200, 1);
	});

	test("draws all of a placed image that hangs off the canvas", async () => {
		const sticker = await draw([{ ...photo, locked: false }, loupe]);
		expect(sticker.red).toBe(true);
		expect(sticker.width / sticker.height).toBeCloseTo(400 / 200, 1);
	});

	// As the Cut tool draws it, moved off the canvas.
	test("draws all of the photo's selection alone", async () => {
		expect(await draw([photo])).toMatchObject(PHOTO);
	});

	test("leaves out a spotlight's dimming", async () => {
		const alone = await draw([photo, loupe]);
		expect(await draw([photo, loupe, spotlight])).toEqual(alone);
	});
});
