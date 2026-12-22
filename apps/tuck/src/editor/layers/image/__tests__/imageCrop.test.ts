/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import type { ImageLayer } from "../image";
import { imageLocalToPixel, imagePixelToLocal } from "../image";
import {
	clampImageCrop,
	coverCrop,
	imageContentOffset,
	imageCrop,
	imageVisibleSize,
	isFullCrop,
	isImageCrop,
	MIN_IMAGE_CROP_PIXELS,
} from "../imageCrop";

type CropLayer = Pick<
	ImageLayer,
	"width" | "height" | "crop" | "sticker" | "mask" | "maskStrokes"
>;
type OrientedLayer = CropLayer & Pick<ImageLayer, "flipped" | "flippedY">;

const base = (): CropLayer => ({ width: 400, height: 300 });
const crop = { x: 0.25, y: 0.5, width: 0.5, height: 0.25 };
const cropped = (): CropLayer => ({ ...base(), crop });
const oriented = (
	flipped: boolean,
	flippedY: boolean | undefined,
): OrientedLayer => ({
	...cropped(),
	flipped,
	flippedY,
});

describe("isImageCrop", () => {
	test("accepts crops inside the image, including slack at the edge", () => {
		assert.equal(isImageCrop({ x: 0, y: 0, width: 1, height: 1 }), true);
		assert.equal(isImageCrop(crop), true);
		assert.equal(isImageCrop({ x: 0, y: 0, width: 1 + 1e-7, height: 1 }), true);
		assert.equal(
			isImageCrop({ x: 0.5 - 1e-7, y: 0, width: 0.5 + 1e-7, height: 1 }),
			true,
		);
	});

	test("rejects non-objects, non-finite, negative, zero, and past-edge crops", () => {
		for (const bad of [
			null,
			42,
			"crop",
			[],
			{ x: 0, y: 0, width: 1 },
			{ x: Number.NaN, y: 0, width: 1, height: 1 },
			{ x: 0, y: Number.POSITIVE_INFINITY, width: 1, height: 1 },
			{ x: 0, y: 0, width: Number.NaN, height: 1 },
			{ x: 0, y: 0, width: Number.POSITIVE_INFINITY, height: 1 },
			{ x: -0.1, y: 0, width: 1, height: 1 },
			{ x: 0, y: -0.1, width: 1, height: 1 },
			{ x: 0, y: 0, width: 0, height: 1 },
			{ x: 0, y: 0, width: 1, height: 0 },
			{ x: 0, y: 0, width: 1 + 2e-6, height: 1 },
			{ x: 0, y: 0, width: 1, height: 1 + 2e-6 },
			{ x: 0.5, y: 0, width: 0.5 + 2e-6, height: 1 },
			{ x: 0, y: 0.5, width: 1, height: 0.5 + 2e-6 },
		]) {
			assert.equal(isImageCrop(bad), false, JSON.stringify(bad));
		}
	});
});

describe("isFullCrop", () => {
	test("is true within slack of the whole image", () => {
		assert.equal(isFullCrop({ x: 0, y: 0, width: 1, height: 1 }), true);
		assert.equal(
			isFullCrop({ x: 1e-7, y: -1e-7, width: 1 - 1e-7, height: 1 + 1e-7 }),
			true,
		);
	});

	test("is false for any real crop", () => {
		assert.equal(isFullCrop(crop), false);
		assert.equal(isFullCrop({ x: 2e-6, y: 0, width: 1, height: 1 }), false);
		assert.equal(isFullCrop({ x: 0, y: 0, width: 1 - 2e-6, height: 1 }), false);
	});
});

describe("imageCrop", () => {
	test("returns absent, invalid, full, or unframeable crops as null", () => {
		assert.equal(imageCrop(base()), null);
		assert.equal(imageCrop({ ...base(), crop: { ...crop, width: -1 } }), null);
		assert.equal(
			imageCrop({ ...base(), crop: { x: 0, y: 0, width: 1, height: 1 } }),
			null,
		);
		assert.equal(imageCrop({ ...cropped(), sticker: true }), null);
		assert.equal(imageCrop({ ...cropped(), mask: "file:///m.png" }), null);
		assert.equal(
			imageCrop({
				...cropped(),
				maskStrokes: [{ type: "eraser", width: 4, points: [1, 2] }],
			}),
			null,
		);
	});

	test("returns a real crop", () => {
		assert.deepEqual(imageCrop(cropped()), crop);
	});
});

describe("imageVisibleSize and imageContentOffset", () => {
	test("uncropped images use their full size and exact zero offset", () => {
		assert.deepEqual(imageVisibleSize(base()), { width: 400, height: 300 });
		const offset = imageContentOffset(base());
		assert.deepEqual(offset, { x: 0, y: 0 });
		assert.equal(Object.is(offset.x, 0), true);
		assert.equal(Object.is(offset.y, 0), true);
	});

	test("cropped images use the visible pixels and shifted content center", () => {
		assert.deepEqual(imageVisibleSize(cropped()), { width: 200, height: 75 });
		assert.deepEqual(imageContentOffset(cropped()), { x: 0, y: -37.5 });
	});
});

describe("imageLocalToPixel and imagePixelToLocal", () => {
	const local = { x: 10, y: 20 };

	test("maps each flip combination on a cropped layer", () => {
		assert.deepEqual(imageLocalToPixel(oriented(false, undefined), local), {
			x: 210,
			y: 207.5,
		});
		assert.deepEqual(imageLocalToPixel(oriented(true, false), local), {
			x: 190,
			y: 207.5,
		});
		assert.deepEqual(imageLocalToPixel(oriented(false, true), local), {
			x: 210,
			y: 167.5,
		});
		assert.deepEqual(imageLocalToPixel(oriented(true, true), local), {
			x: 190,
			y: 167.5,
		});
	});

	test("round-trips in each flip combination", () => {
		for (const [flipped, flippedY] of [
			[false, undefined],
			[true, false],
			[false, true],
			[true, true],
		] as const) {
			const layer = oriented(flipped, flippedY);
			const pixel = imageLocalToPixel(layer, local);
			const roundTrip = imagePixelToLocal(layer, pixel);
			assert.ok(Math.abs(roundTrip.x - local.x) < 1e-9);
			assert.ok(Math.abs(roundTrip.y - local.y) < 1e-9);
		}
	});

	test("maps the uncropped origin to the image center", () => {
		assert.deepEqual(
			imageLocalToPixel({ ...base(), flipped: false }, { x: 0, y: 0 }),
			{ x: 200, y: 150 },
		);
	});
});

describe("coverCrop", () => {
	test("crops a wide image into a tall frame", () => {
		assert.deepEqual(
			coverCrop(
				{ width: 4000, height: 2000 },
				{ width: 1000, height: 2000 },
				{ x: 0.5, y: 0.5 },
			),
			{ x: 0.375, y: 0, width: 0.25, height: 1 },
		);
	});

	test("crops a tall image into a wide frame", () => {
		assert.deepEqual(
			coverCrop(
				{ width: 2000, height: 4000 },
				{ width: 2000, height: 1000 },
				{ x: 0.5, y: 0.5 },
			),
			{ x: 0, y: 0.375, width: 1, height: 0.25 },
		);
	});

	test("keeps equal aspects at exactly the whole image", () => {
		assert.deepEqual(
			coverCrop(
				{ width: 400, height: 200 },
				{ width: 800, height: 400 },
				{ x: 0.5, y: 0.5 },
			),
			{ x: 0, y: 0, width: 1, height: 1 },
		);
	});

	test("clamps focus at the edges", () => {
		const image = { width: 4000, height: 2000 };
		const frame = { width: 1000, height: 2000 };
		assert.equal(coverCrop(image, frame, { x: 0, y: 0 }).x, 0);
		assert.equal(coverCrop(image, frame, { x: 1, y: 0 }).x, 0.75);
	});

	test("returns the whole image for invalid sizes", () => {
		assert.deepEqual(
			coverCrop(
				{ width: 0, height: 100 },
				{ width: 10, height: 10 },
				{
					x: 0.5,
					y: 0.5,
				},
			),
			{ x: 0, y: 0, width: 1, height: 1 },
		);
		assert.deepEqual(
			coverCrop(
				{ width: 100, height: 100 },
				{ width: 10, height: Number.NaN },
				{
					x: 0.5,
					y: 0.5,
				},
			),
			{ x: 0, y: 0, width: 1, height: 1 },
		);
	});
});

describe("clampImageCrop", () => {
	test("returns an in-range crop bit for bit", () => {
		const crop = { x: 0.1, y: 0.7, width: 0.3, height: 0.1 };
		assert.deepEqual(clampImageCrop(crop, { width: 4032, height: 3024 }), crop);
	});

	test("keeps the crop inside the image", () => {
		assert.deepEqual(
			clampImageCrop(
				{ x: -0.2, y: 0.9, width: 0.5, height: 0.5 },
				{ width: 400, height: 300 },
			),
			{ x: 0, y: 0.5, width: 0.5, height: 0.5 },
		);
	});

	test("enforces the minimum crop side in pixels, preserving center when there is room", () => {
		const clamped = clampImageCrop(
			{ x: 0.4, y: 0.4, width: 0, height: 0.001 },
			{ width: 400, height: 300 },
		);
		assert.equal(clamped.width, MIN_IMAGE_CROP_PIXELS / 400);
		assert.equal(clamped.height, MIN_IMAGE_CROP_PIXELS / 300);
		assert.ok(Math.abs(clamped.x + clamped.width / 2 - 0.4) < 1e-9);
		assert.ok(Math.abs(clamped.y + clamped.height / 2 - 0.4005) < 1e-9);
	});

	test("uses the whole image when it is smaller than the minimum", () => {
		assert.deepEqual(
			clampImageCrop(
				{ x: 0.2, y: 0.2, width: 0.5, height: 0.5 },
				{
					width: 4,
					height: 4,
				},
			),
			{ x: 0, y: 0, width: 1, height: 1 },
		);
	});

	test("returns the whole image for non-finite fields or invalid image sizes", () => {
		assert.deepEqual(
			clampImageCrop(
				{ x: Number.NaN, y: 0, width: 1, height: 1 },
				{ width: 400, height: 300 },
			),
			{ x: 0, y: 0, width: 1, height: 1 },
		);
		assert.deepEqual(
			clampImageCrop(
				{ x: 0, y: 0, width: 1, height: 1 },
				{ width: 0, height: 300 },
			),
			{ x: 0, y: 0, width: 1, height: 1 },
		);
	});
});
