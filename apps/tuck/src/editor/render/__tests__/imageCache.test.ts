/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import type { SkImage } from "react-native-skia";
import { createImageCache } from "../imageCache";

function fakeDecoder() {
	const decodes: string[] = [];
	const disposed: string[] = [];
	const decode = async (uri: string) => {
		decodes.push(uri);
		return { dispose: () => disposed.push(uri) } as unknown as SkImage;
	};
	return { decode, decodes, disposed };
}

// Released images are freed on a timer, unless the cache is given another.
const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("createImageCache", () => {
	test("shares one decode between holders and frees it after the last release", async () => {
		const { decode, decodes, disposed } = fakeDecoder();
		const cache = createImageCache(decode);
		const first = cache.acquire("photo.jpg");
		const second = cache.acquire("photo.jpg");

		assert.equal(await first.decoded, await second.decoded);
		assert.deepEqual(decodes, ["photo.jpg"]);
		first.release();
		await nextTask();
		assert.deepEqual(disposed, []);
		second.release();
		await nextTask();
		assert.deepEqual(disposed, ["photo.jpg"]);
	});

	test("keeps an image taken straight back after its release", async () => {
		const { decode, decodes, disposed } = fakeDecoder();
		const cache = createImageCache(decode);
		const unmounted = cache.acquire("photo.jpg");
		await unmounted.decoded;

		unmounted.release();
		const remounted = cache.acquire("photo.jpg");
		await nextTask();

		assert.deepEqual(decodes, ["photo.jpg"]);
		assert.deepEqual(disposed, []);
		remounted.release();
		await nextTask();
		assert.deepEqual(disposed, ["photo.jpg"]);
	});

	test("a peek gives only a decoded image, and keeps it as a release would", async () => {
		const { decode, disposed } = fakeDecoder();
		const pending: (() => void)[] = [];
		const cache = createImageCache(decode, (free) => pending.push(free));
		assert.equal(cache.peek("photo.jpg"), undefined);
		const held = cache.acquire("photo.jpg");
		assert.equal(cache.peek("photo.jpg"), undefined);
		const image = await held.decoded;
		held.release();

		assert.equal(cache.peek("photo.jpg"), image);
		// The release from before the peek no longer frees it.
		pending[0]();
		await nextTask();
		assert.deepEqual(disposed, []);
		pending[1]();
		await nextTask();
		assert.deepEqual(disposed, ["photo.jpg"]);
		assert.equal(cache.peek("photo.jpg"), undefined);
	});

	test("frees a released image only when `later` says so", async () => {
		const { decode, disposed } = fakeDecoder();
		const pending: (() => void)[] = [];
		const cache = createImageCache(decode, (free) => pending.push(free));
		const held = cache.acquire("mask.png");
		await held.decoded;

		held.release();
		await nextTask();
		assert.deepEqual(disposed, [], "still drawn by an older recording");
		for (const free of pending.splice(0)) free();
		await nextTask();
		assert.deepEqual(disposed, ["mask.png"]);
	});

	test("waits from the last release, not an earlier one that ends after it", async () => {
		const { decode, disposed } = fakeDecoder();
		const pending: (() => void)[] = [];
		const cache = createImageCache(decode, (free) => pending.push(free));
		const drawn = cache.acquire("mask.png");
		const read = cache.acquire("mask.png");
		await drawn.decoded;

		read.release();
		drawn.release();
		const [readsWait, drawnsWait] = pending.splice(0);
		readsWait();
		await nextTask();
		assert.deepEqual(disposed, [], "still drawn by an older recording");
		drawnsWait();
		await nextTask();
		assert.deepEqual(disposed, ["mask.png"]);
	});

	test("decodes again after a failure, and the failed holder's release leaves the retry alone", async () => {
		const { decode, disposed } = fakeDecoder();
		let attempts = 0;
		const cache = createImageCache(async (uri) => {
			attempts++;
			if (attempts === 1) throw new Error("decode failed");
			return decode(uri);
		});
		const failed = cache.acquire("photo.jpg");
		await assert.rejects(failed.decoded);

		const retry = cache.acquire("photo.jpg");
		await retry.decoded;
		failed.release();
		await nextTask();

		assert.equal(attempts, 2);
		assert.deepEqual(disposed, []);
		retry.release();
		await nextTask();
		assert.deepEqual(disposed, ["photo.jpg"]);
	});

	test("reports count and estimated bytes through snapshot", async () => {
		const cache = createImageCache(async (uri) => {
			const size =
				uri === "large.jpg" ? { w: 1000, h: 500 } : { w: 100, h: 80 };
			return {
				width: () => size.w,
				height: () => size.h,
				dispose: () => {},
			} as unknown as SkImage;
		});

		assert.deepEqual(cache.snapshot(), { count: 0, bytes: 0 });

		const first = cache.acquire("small.jpg");
		await first.decoded;

		// 100 * 80 * 4 = 32,000 bytes
		assert.deepEqual(cache.snapshot(), { count: 1, bytes: 32_000 });

		const second = cache.acquire("large.jpg");
		await second.decoded;

		// 32,000 + (1000 * 500 * 4 = 2,000,000) = 2,032,000 bytes
		assert.deepEqual(cache.snapshot(), { count: 2, bytes: 2_032_000 });

		first.release();
		await nextTask();
		assert.deepEqual(cache.snapshot(), { count: 1, bytes: 2_000_000 });

		second.release();
		await nextTask();
		assert.deepEqual(cache.snapshot(), { count: 0, bytes: 0 });
	});
});
