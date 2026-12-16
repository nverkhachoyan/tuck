/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import type { SkImage } from "react-native-skia";
import { createDocumentFromImage } from "../../document/document.ts";
import type { ImageLayer } from "../../layers/image/image.ts";
import { withMask } from "../../layers/image/mask.ts";
import { duplicateLayer } from "../../layers/layer.ts";
import { decodeImageLayers } from "../decodeImageLayers.ts";
import { createImageCache } from "../imageCache.ts";

function fakeImage() {
	let disposals = 0;
	return {
		image: { dispose: () => disposals++ } as unknown as SkImage,
		disposals: () => disposals,
	};
}

// The cache frees released images on a timer.
const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("decodeImageLayers", () => {
	test("shares a decode between layers with the same URI", async () => {
		const document = createDocumentFromImage("photo.jpg", 100, 80, true);
		const photo = document.layers[0] as ImageLayer;
		const copy = duplicateLayer({ ...photo, locked: false });
		document.layers.push(copy);
		const decoded = fakeImage();
		let calls = 0;
		const cache = createImageCache(async () => {
			calls++;
			return decoded.image;
		});

		const result = await decodeImageLayers(document.layers, cache);

		assert.equal(calls, 1);
		assert.deepEqual([...result.images], [[photo.uri, decoded.image]]);
		assert.equal(copy.uri, photo.uri);
		result.release();
		result.release();
		await nextTask();
		assert.equal(decoded.disposals(), 1);
	});

	test("reuses an image another holder has decoded, and leaves it to them", async () => {
		const document = createDocumentFromImage("photo.jpg", 100, 80, true);
		const photo = document.layers[0] as ImageLayer;
		const decoded = fakeImage();
		let calls = 0;
		const cache = createImageCache(async () => {
			calls++;
			return decoded.image;
		});
		const editor = cache.acquire("photo.jpg");
		await editor.decoded;

		const result = await decodeImageLayers(document.layers, cache);
		result.release();
		await nextTask();

		assert.equal(calls, 1);
		assert.equal(result.images.get(photo.uri), decoded.image);
		assert.equal(decoded.disposals(), 0);
		editor.release();
		await nextTask();
		assert.equal(decoded.disposals(), 1);
	});

	test("decodes a cut-out's mask with its image", async () => {
		const document = createDocumentFromImage("photo.jpg", 100, 80, true);
		document.layers[0] = withMask(document.layers[0] as ImageLayer, "mask.png");
		const photo = fakeImage();
		const mask = fakeImage();
		const cache = createImageCache(async (uri) =>
			uri === "mask.png" ? mask.image : photo.image,
		);

		const result = await decodeImageLayers(document.layers, cache);
		assert.equal(result.images.get("photo.jpg"), photo.image);
		assert.equal(result.images.get("mask.png"), mask.image);
		result.release();
		await nextTask();
		assert.equal(mask.disposals(), 1);
	});

	test("takes photos from the photo cache and masks from the other", async () => {
		const document = createDocumentFromImage("photo.jpg", 100, 80, true);
		document.layers[0] = withMask(document.layers[0] as ImageLayer, "mask.png");
		const photo = fakeImage();
		const mask = fakeImage();
		const photoUris: string[] = [];
		const otherUris: string[] = [];
		const photos = createImageCache(async (uri) => {
			photoUris.push(uri);
			return photo.image;
		});
		const cache = createImageCache(async (uri) => {
			otherUris.push(uri);
			return mask.image;
		});

		const result = await decodeImageLayers(document.layers, cache, photos);
		assert.deepEqual(photoUris, ["photo.jpg"]);
		assert.deepEqual(otherUris, ["mask.png"]);
		assert.equal(result.images.get("photo.jpg"), photo.image);
		assert.equal(result.images.get("mask.png"), mask.image);
		result.release();
		await nextTask();
		assert.equal(photo.disposals(), 1);
		assert.equal(mask.disposals(), 1);
	});

	test("releases earlier images when a later decode fails", async () => {
		const document = createDocumentFromImage("first.jpg", 100, 80, true);
		const first = fakeImage();
		const second = {
			...(document.layers[0] as ImageLayer),
			id: "second",
			uri: "second.jpg",
			locked: false,
		};
		document.layers.push(second);
		const failure = new Error("decode failed");
		const cache = createImageCache(async (uri) => {
			if (uri === "first.jpg") return first.image;
			throw failure;
		});

		await assert.rejects(
			decodeImageLayers(document.layers, cache),
			(error) => error === failure,
		);
		await nextTask();
		assert.equal(first.disposals(), 1);
	});

	test("preview mapping resolves preview URIs without mutating original document layers", async () => {
		const document = createDocumentFromImage(
			"file:///projects/1/original.jpg",
			100,
			80,
			true,
		);
		const originalUri = (document.layers[0] as ImageLayer).uri;
		const previewResolver = (uri: string) =>
			uri === originalUri ? "file:///cache/previews/1/original.jpg" : null;

		const mappedLayers = document.layers.map((layer) =>
			layer.type === "image"
				? { ...layer, uri: previewResolver(layer.uri) ?? layer.uri }
				: layer,
		);

		const previewImage = fakeImage();
		const cache = createImageCache(async (uri) => {
			assert.equal(uri, "file:///cache/previews/1/original.jpg");
			return previewImage.image;
		});

		const result = await decodeImageLayers(mappedLayers, cache);
		assert.equal(
			result.images.get("file:///cache/previews/1/original.jpg"),
			previewImage.image,
		);
		assert.equal(
			(document.layers[0] as ImageLayer).uri,
			"file:///projects/1/original.jpg",
		);
		result.release();
	});
});
