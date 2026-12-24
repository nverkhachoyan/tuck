/// <reference types="node" />
import assert from "node:assert/strict";
import { beforeAll, describe, expect, jest, test } from "@jest/globals";
import { AlphaType, ColorType, type SkImage, Skia } from "react-native-skia";
import { writeTemporaryPng } from "@/platform/temporaryFile";
import { layerVisualBounds } from "../../canvas/selection/layerBounds";
import { createBlankDocument } from "../../document/document";
import type { Size } from "../../document/geometry";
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

// Without a size, as the Cut tool draws its selection.
async function draw(layers: Layer[], size: Size | null = canvas) {
	const sticker = await drawSticker(
		layers,
		layerVisualBounds,
		size ?? undefined,
	);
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

	test("draws all of the photo's selection alone", async () => {
		expect(await draw([photo], null)).toMatchObject({ ...PHOTO, red: true });
	});

	test("keeps what was cropped off a photo alone out", async () => {
		expect(await draw([photo])).toMatchObject({
			width: 300,
			height: 200,
			red: false,
		});
	});

	test("crops a flipped, adjusted photo where the canvas does", async () => {
		const flipped = {
			...photo,
			flipped: true,
			adjustments: {
				brightness: 0,
				contrast: 0.1,
				saturation: 0,
				temperature: 0,
			},
			// Its red end is now on the left, past the canvas's edge.
			transform: { ...photo.transform, x: 100 },
		};
		expect(await draw([flipped])).toMatchObject({
			width: 300,
			height: 200,
			red: false,
		});
	});

	test("keeps the pixels of a photo shown smaller than it is", async () => {
		const small = {
			...photo,
			transform: {
				...photo.transform,
				x: 100,
				y: 50,
				scaleX: 0.5,
				scaleY: 0.5,
			},
		};
		expect(await draw([small], { width: 150, height: 100 })).toMatchObject({
			width: 300,
			height: 200,
			red: false,
		});
	});

	test("cuts a straightened photo's corners off at the canvas", async () => {
		const straightened = {
			...photo,
			transform: { ...photo.transform, x: 70, y: 50, rotation: 0.1 },
		};
		expect(
			await draw([straightened], { width: 150, height: 100 }),
		).toMatchObject({ width: 150, height: 100, red: false });
	});

	test("draws all of a photo the canvas is larger than", async () => {
		expect(await draw([photo], { width: 600, height: 300 })).toMatchObject(
			PHOTO,
		);
	});

	test("makes nothing of a photo that's all off the canvas", async () => {
		for (const x of [-300, 600]) {
			const gone = { ...photo, transform: { ...photo.transform, x } };
			await expect(draw([gone])).rejects.toThrow("nothing to see");
		}
	});

	test("leaves out a spotlight's dimming", async () => {
		const alone = await draw([photo, loupe]);
		expect(await draw([photo, loupe, spotlight])).toEqual(alone);
	});
});
