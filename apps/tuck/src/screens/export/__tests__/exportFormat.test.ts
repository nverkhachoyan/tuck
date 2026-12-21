/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, jest, test } from "@jest/globals";
import { ImageFormat, type SkImage } from "react-native-skia";
import { createBlankDocument } from "@/editor/core";
import {
	encodeImage,
	exportFormatFor,
	exportFormats,
	supportedExportFormats,
} from "../exportFormat";

describe("exportFormats", () => {
	test("includes WebP metadata", () => {
		assert.deepEqual(exportFormats.webp, {
			label: "WebP",
			extension: "webp",
			mimeType: "image/webp",
			uti: "public.webp",
		});
	});

	test("reports all supported formats", () => {
		assert.deepEqual(supportedExportFormats(), ["jpeg", "png", "webp"]);
	});
});

describe("exportFormatFor", () => {
	test("keeps the default JPEG for opaque documents and PNG for transparent ones", () => {
		const opaque = createBlankDocument(100, 100, "#FFFFFF");
		const transparent = createBlankDocument(100, 100, null);
		assert.equal(exportFormatFor(opaque), "jpeg");
		assert.equal(exportFormatFor(transparent), "png");
	});
});

describe("encodeImage", () => {
	function fakeImage() {
		const encodeToBytes = jest.fn(
			(_format: ImageFormat, _quality?: number) => new Uint8Array([1, 2, 3]),
		);
		return {
			encodeToBytes,
			image: { encodeToBytes } as unknown as SkImage,
		};
	}

	test("encodes PNG without a quality argument", () => {
		const { encodeToBytes, image } = fakeImage();
		const bytes = encodeImage(image, "png", 40);
		assert.deepEqual(bytes, new Uint8Array([1, 2, 3]));
		assert.equal(encodeToBytes.mock.calls.length, 1);
		assert.equal(encodeToBytes.mock.calls[0][0], ImageFormat.PNG);
		assert.equal(encodeToBytes.mock.calls[0].length, 1);
	});

	test("encodes JPEG with clamped quality", () => {
		const { encodeToBytes, image } = fakeImage();
		const bytes = encodeImage(image, "jpeg");
		assert.deepEqual(bytes, new Uint8Array([1, 2, 3]));
		assert.equal(encodeToBytes.mock.calls.length, 1);
		assert.equal(encodeToBytes.mock.calls[0][0], ImageFormat.JPEG);
		assert.equal(encodeToBytes.mock.calls[0][1], 95);

		encodeToBytes.mockClear();
		encodeImage(image, "jpeg", 120);
		encodeImage(image, "jpeg", 40);
		encodeImage(image, "jpeg", 72.6);
		assert.equal(encodeToBytes.mock.calls.length, 3);
		assert.equal(encodeToBytes.mock.calls[0][1], 100);
		assert.equal(encodeToBytes.mock.calls[1][1], 60);
		assert.equal(encodeToBytes.mock.calls[2][1], 73);
	});

	test("encodes WebP with clamped quality", () => {
		const { encodeToBytes, image } = fakeImage();
		const bytes = encodeImage(image, "webp");
		assert.deepEqual(bytes, new Uint8Array([1, 2, 3]));
		assert.equal(encodeToBytes.mock.calls.length, 1);
		assert.equal(encodeToBytes.mock.calls[0][0], ImageFormat.WEBP);
		assert.equal(encodeToBytes.mock.calls[0][1], 95);

		encodeToBytes.mockClear();
		encodeImage(image, "webp", 120);
		encodeImage(image, "webp", 40);
		encodeImage(image, "webp", 82.4);
		assert.equal(encodeToBytes.mock.calls.length, 3);
		assert.equal(encodeToBytes.mock.calls[0][1], 100);
		assert.equal(encodeToBytes.mock.calls[1][1], 60);
		assert.equal(encodeToBytes.mock.calls[2][1], 82);
	});
});
