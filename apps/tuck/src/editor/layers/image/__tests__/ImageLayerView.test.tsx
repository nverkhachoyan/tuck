/// <reference types="node" />
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "@jest/globals";
import {
	AlphaType,
	ColorType,
	drawAsPicture,
	Group,
	type SkImage,
	Skia,
} from "react-native-skia";
import { createBlankDocument } from "../../../document/document";
import { CHROME_PALETTE, TRAFFIC_LIGHTS } from "../chromePalette";
import { ImageLayerView } from "../ImageLayerView";
import {
	createImageLayer,
	type ImageLayer,
	imageFrameBounds,
	withImageStyle,
} from "../image";

const PHOTO = "#0000FF";
const BORDER = "#00FF00";
const NOTHING = "#000000/0";
const BAR = CHROME_PALETTE.light.bar;

function solidImage(width: number, height: number): SkImage {
	const pixels = new Uint8Array(width * height * 4);
	for (let i = 0; i < pixels.length; i += 4) pixels.set([0, 0, 255, 255], i);
	const image = Skia.Image.MakeRaster(
		{
			width,
			height,
			colorType: ColorType.RGBA_8888,
			alphaType: AlphaType.Unpremul,
		},
		Skia.Data.fromBytes(pixels),
		width * 4,
	);
	assert.ok(image);
	return image;
}

function windowed(
	width: number,
	height: number,
	style: Parameters<typeof withImageStyle>[1] = {},
): ImageLayer {
	const canvas = createBlankDocument(width, height, "#FFFFFF");
	const layer = createImageLayer(canvas, "x", width, height, true);
	return withImageStyle(layer, {
		chrome: { style: "macos", theme: "light", title: "" },
		...style,
	});
}

// Draws the layer alone, its card's top left at (margin, margin), and reads
// colors by card coordinates.
async function draw(layer: ImageLayer, { margin = 0, scale = 1 } = {}) {
	const card = imageFrameBounds(layer);
	const width = Math.ceil((card.width + margin * 2) * scale);
	const height = Math.ceil((card.height + margin * 2) * scale);
	const picture = await drawAsPicture(
		<Group
			transform={[
				{ scale },
				{ translateX: card.width / 2 + margin },
				{ translateY: card.height / 2 + margin },
			]}
		>
			<ImageLayerView
				layer={layer}
				image={solidImage(layer.width, layer.height)}
			/>
		</Group>,
	);
	const surface = Skia.Surface.MakeOffscreen(width, height);
	assert.ok(surface);
	surface.getCanvas().drawPicture(picture);
	surface.flush();
	const pixels = await surface.makeImageSnapshot().readPixels(0, 0, {
		width,
		height,
		colorType: ColorType.RGBA_8888,
		alphaType: AlphaType.Unpremul,
	});
	assert.ok(pixels);
	return (x: number, y: number) => {
		const i =
			(Math.floor((y + margin) * scale) * width +
				Math.floor((x + margin) * scale)) *
			4;
		const hex = `#${[0, 1, 2]
			.map((channel) => pixels[i + channel].toString(16).padStart(2, "0"))
			.join("")}`.toUpperCase();
		return pixels[i + 3] === 255 ? hex : `${hex}/${pixels[i + 3]}`;
	};
}

describe("a window bar on a photo", () => {
	// `drawAsPicture` renders through Skia's own reconciler, outside any `act`.
	beforeAll(() => {
		Object.assign(global, { IS_REACT_ACT_ENVIRONMENT: false });
	});

	// 540 px wide, so the bar is 28 px tall and its first light sits 13 px in.
	test("is drawn inside a wide border, over the top of the photo", async () => {
		const at = await draw(
			windowed(540, 300, { borderColor: BORDER, borderWidth: 26 }),
		);
		assert.equal(at(270, 13), BORDER);
		assert.equal(at(13, 40), BORDER);
		assert.equal(at(270, 27), BAR);
		assert.equal(at(270, 52), BAR);
		assert.equal(at(26 + 12, 26 + 14), TRAFFIC_LIGHTS[0]);
		assert.equal(at(270, 55), PHOTO);
		assert.equal(at(13, 150), BORDER);
	});

	test("keeps its place inside the border when the bar is scaled", async () => {
		const at = await draw(
			windowed(1080, 600, {
				borderColor: BORDER,
				borderWidth: 52,
				chrome: { style: "macos", theme: "light", title: "", scale: 2 },
			}),
		);
		assert.equal(at(540, 26), BORDER);
		assert.equal(at(52 + 24, 52 + 28), TRAFFIC_LIGHTS[0]);
		assert.equal(at(540, 52 + 52), BAR);
		assert.equal(at(540, 52 + 58), PHOTO);
	});

	test("runs across the whole card without a border", async () => {
		const at = await draw(windowed(540, 300));
		assert.equal(at(270, 1), BAR);
		assert.equal(at(12, 14), TRAFFIC_LIGHTS[0]);
		assert.equal(at(538, 26), BAR);
		assert.equal(at(270, 29), PHOTO);
	});

	test("lets nothing through where it meets the border", async () => {
		for (const cornerRadius of [0, 40]) {
			const layer = windowed(540, 300, {
				borderColor: BORDER,
				borderWidth: 25,
				cornerRadius,
			});
			// Zoomed out, so the border's inner edge splits a pixel.
			const at = await draw(layer, { scale: 0.3 });
			assert.ok(!at(25.5, 40).includes("/"), at(25.5, 40));
			assert.ok(!at(270, 25.5).includes("/"), at(270, 25.5));
		}
	});

	test("keeps its lights inside a card too narrow for them", async () => {
		// The border leaves 10 px for a bar whose lights reach past 30.
		const at = await draw(
			windowed(50, 400, {
				borderColor: BORDER,
				borderWidth: 20,
				// A rounded card would hide them by itself.
				cornerRadius: 0,
			}),
			{ margin: 20 },
		);
		for (let x = 50; x < 70; x++) assert.equal(at(x, 34), NOTHING);
	});

	test("is left out when the border fills the card's width", async () => {
		const at = await draw(
			windowed(40, 400, { borderColor: BORDER, borderWidth: 20 }),
			{ margin: 20 },
		);
		assert.equal(at(20, 34), BORDER);
		assert.equal(at(45, 34), NOTHING);
	});
});
