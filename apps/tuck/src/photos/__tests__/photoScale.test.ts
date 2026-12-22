/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, jest, test } from "@jest/globals";
import {
	allAlphaOpaque,
	MAX_PHOTO_PIXELS,
	PREVIEW_LONG_SIDE,
	photoScale,
	previewSize,
	scaledPhotoSize,
} from "../photoScale";

const MP = 1_000_000;

describe("photoScale", () => {
	test("leaves a photo within both limits as it is", () => {
		assert.equal(photoScale({ width: 4032, height: 3024 }, 24 * MP), 1);
		assert.equal(photoScale({ width: 4032, height: 3024 }, 24 * MP, 3024), 1);
	});

	test("shrinks a photo to the pixel limit", () => {
		assert.equal(
			photoScale({ width: 8000, height: 6000 }, 24 * MP),
			Math.sqrt(0.5),
		);
	});

	test("shrinks the shorter side to its limit, either way round", () => {
		assert.equal(photoScale({ width: 4000, height: 3000 }, 24 * MP, 1500), 0.5);
		assert.equal(photoScale({ width: 3000, height: 4000 }, 24 * MP, 1500), 0.5);
	});

	test("keeps iPhone's 12MP and 24MP photos as they are, and shrinks 48MP ones", () => {
		for (const [width, height] of [
			[4032, 3024],
			[5712, 4284],
		]) {
			assert.equal(photoScale({ width, height }, MAX_PHOTO_PIXELS), 1);
			assert.equal(
				photoScale({ width: height, height: width }, MAX_PHOTO_PIXELS),
				1,
			);
		}
		assert.ok(photoScale({ width: 8064, height: 6048 }, MAX_PHOTO_PIXELS) < 1);
	});

	test("shrinks the longer side to its limit, either way round", () => {
		assert.equal(
			photoScale({ width: 4096, height: 1024 }, 24 * MP, 5000, 1024),
			0.25,
		);
		assert.equal(
			photoScale({ width: 1024, height: 2048 }, 24 * MP, 5000, 1024),
			0.5,
		);
		assert.equal(
			photoScale({ width: 512, height: 512 }, 24 * MP, 5000, 1024),
			1,
		);
	});

	test("takes whichever limit shrinks the photo more", () => {
		const camera = { width: 8000, height: 6000 };
		assert.equal(photoScale(camera, 24 * MP, 3000), 0.5);
		assert.equal(photoScale(camera, 24 * MP, 5000), Math.sqrt(0.5));
	});

	test("caps preview size to PREVIEW_LONG_SIDE without shrinking smaller photos", () => {
		assert.equal(
			photoScale(
				{ width: 5712, height: 4284 },
				Number.POSITIVE_INFINITY,
				Number.POSITIVE_INFINITY,
				PREVIEW_LONG_SIDE,
			),
			PREVIEW_LONG_SIDE / 5712,
		);
		assert.equal(
			photoScale(
				{ width: 4284, height: 5712 },
				Number.POSITIVE_INFINITY,
				Number.POSITIVE_INFINITY,
				PREVIEW_LONG_SIDE,
			),
			PREVIEW_LONG_SIDE / 5712,
		);
		assert.equal(
			photoScale(
				{ width: 1200, height: 900 },
				Number.POSITIVE_INFINITY,
				Number.POSITIVE_INFINITY,
				PREVIEW_LONG_SIDE,
			),
			1,
		);
		assert.equal(
			photoScale(
				{ width: PREVIEW_LONG_SIDE, height: 960 },
				Number.POSITIVE_INFINITY,
				Number.POSITIVE_INFINITY,
				PREVIEW_LONG_SIDE,
			),
			1,
		);
	});

	test("scaledPhotoSize and previewSize apply the import and preview limits", () => {
		assert.deepEqual(scaledPhotoSize({ width: 5712, height: 4284 }), {
			width: 5712,
			height: 4284,
		});
		assert.deepEqual(scaledPhotoSize({ width: 4000, height: 3000 }, 1500), {
			width: 2000,
			height: 1500,
		});
		assert.deepEqual(previewSize({ width: 5712, height: 4284 }), {
			width: 1280,
			height: 960,
		});
		assert.deepEqual(previewSize({ width: 4284, height: 5712 }), {
			width: 960,
			height: 1280,
		});
		assert.equal(previewSize({ width: 1280, height: 960 }), null);
		assert.equal(previewSize({ width: 1000, height: 750 }), null);
	});

	test.each([
		["ios", 1280],
		["android", 1280],
		["web", 4096],
	])("previews on %s are at most %i px long", (os, longSide) => {
		jest.isolateModules(() => {
			jest.doMock("react-native", () => ({ Platform: { OS: os } }));
			const photos = require("../photoScale") as typeof import("../photoScale");
			assert.equal(photos.PREVIEW_LONG_SIDE, longSide);
			assert.deepEqual(photos.previewSize({ width: 5120, height: 2560 }), {
				width: longSide,
				height: longSide / 2,
			});
		});
		jest.dontMock("react-native");
	});
});

describe("allAlphaOpaque", () => {
	test("accepts empty and fully opaque buffers of any length", () => {
		for (const len of [0, 1, 2, 3, 4, 5, 7, 8, 15, 16, 1025]) {
			const buf = new Uint8Array(len).fill(255);
			assert.equal(allAlphaOpaque(buf), true);
		}
	});

	test("detects a single see-through pixel at every position, including the last byte", () => {
		for (const len of [1, 2, 3, 4, 5, 11, 16, 19]) {
			for (let pos = 0; pos < len; pos++) {
				const buf = new Uint8Array(len).fill(255);
				buf[pos] = 254;
				assert.equal(allAlphaOpaque(buf), false);
			}
		}
	});

	test("handles unaligned subarrays without throwing", () => {
		const backing = new Uint8Array(24).fill(255);
		for (const offset of [1, 2, 3]) {
			const slice = backing.subarray(offset, offset + 13);
			assert.equal(allAlphaOpaque(slice), true);
			backing[offset + 12] = 0;
			assert.equal(allAlphaOpaque(slice), false);
			backing[offset + 12] = 255;
		}
	});
});
