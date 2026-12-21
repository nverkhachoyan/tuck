/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	cacheEncodedBytes,
	cacheEncodeFailure,
	clampJpegQuality,
	DEFAULT_JPEG_QUALITY,
	decodedBase64Length,
	estimatePngBytes,
	exportFileName,
	exportFileStem,
	formatFileSize,
	MAX_CACHED_PNG_PIXELS_NATIVE,
	MAX_CACHED_PNG_PIXELS_WEB,
	MAX_JPEG_QUALITY,
	MIN_JPEG_QUALITY,
	resolveExportEstimate,
	shouldCacheEncodedBytes,
	withEncodedFileName,
} from "../exportEstimate";

describe("formatFileSize", () => {
	test("handles zero, negative, and non-finite inputs", () => {
		assert.equal(formatFileSize(0), "0 KB");
		assert.equal(formatFileSize(-128), "0 KB");
		assert.equal(formatFileSize(Number.NaN), "0 KB");
		assert.equal(formatFileSize(Number.POSITIVE_INFINITY), "0 KB");
	});

	test("formats sub-megabyte sizes in rounded KB and promotes boundary to 1.0 MB", () => {
		assert.equal(formatFileSize(1), "1 KB");
		assert.equal(formatFileSize(512), "1 KB");
		assert.equal(formatFileSize(1024), "1 KB");
		assert.equal(formatFileSize(423_020), "413 KB");
		assert.equal(formatFileSize(1023 * 1024), "1023 KB");
		// 1023.6 KB would round to "1024 KB" without promotion.
		assert.equal(formatFileSize(Math.round(1023.6 * 1024)), "1.0 MB");
	});

	test("formats megabyte sizes with one decimal place", () => {
		assert.equal(formatFileSize(1024 * 1024), "1.0 MB");
		assert.equal(formatFileSize(1_493_607), "1.4 MB");
		assert.equal(formatFileSize(5_745_119), "5.5 MB");
		assert.equal(formatFileSize(20_779_512), "19.8 MB");
	});
});

describe("clampJpegQuality", () => {
	test("clamps and rounds JPEG quality to 60–100 and falls back to 95 for non-finite inputs", () => {
		assert.equal(MIN_JPEG_QUALITY, 60);
		assert.equal(MAX_JPEG_QUALITY, 100);
		assert.equal(DEFAULT_JPEG_QUALITY, 95);
		assert.equal(clampJpegQuality(0), 60);
		assert.equal(clampJpegQuality(59.4), 60);
		assert.equal(clampJpegQuality(72.6), 73);
		assert.equal(clampJpegQuality(95), 95);
		assert.equal(clampJpegQuality(120), 100);
		assert.equal(clampJpegQuality(Number.NaN), 95);
		assert.equal(clampJpegQuality(Number.POSITIVE_INFINITY), 95);
	});
});

describe("exportFileStem and exportFileName", () => {
	test("appends the format extension and strips any existing image extension", () => {
		assert.equal(exportFileName("Trip to Rome", "jpeg"), "Trip to Rome.jpg");
		assert.equal(exportFileName("Trip to Rome", "png"), "Trip to Rome.png");
		assert.equal(exportFileName("Trip to Rome", "webp"), "Trip to Rome.webp");
		assert.equal(exportFileName("scan.PNG", "jpeg"), "scan.jpg");
		assert.equal(exportFileName("photo.jpeg", "png"), "photo.png");
		assert.equal(exportFileName("photo.webp", "png"), "photo.png");
		assert.equal(exportFileStem("photo.WEBP"), "photo");
		assert.equal(exportFileName("   ", "jpeg"), "export.jpg");
		assert.equal(exportFileName(".png", "png"), "export.png");
	});

	test("sanitizes unsafe path characters, control chars, and dot-only stems", () => {
		assert.equal(exportFileStem("../secret/photo.jpg"), "secret-photo");
		assert.equal(exportFileStem('2026:12:17 *?"<>|'), "2026-12-17");
		assert.equal(exportFileStem("a\u0000b\nc"), "a-b-c");
		assert.equal(exportFileStem("..."), "export");
		assert.equal(exportFileStem("///"), "export");
		assert.equal(exportFileStem("  my-photo  "), "my-photo");
		assert.equal(exportFileStem("a".repeat(120)).length, 80);
		assert.equal(
			exportFileName("summer/2026:beach.JPG", "jpeg"),
			"summer-2026-beach.jpg",
		);
	});
});

describe("withEncodedFileName", () => {
	// What Android's `MimeTypeMap.getFileExtensionFromUrl` accepts.
	const ANDROID_FILE_NAME = /^[a-zA-Z_0-9.\-()%]+$/;

	test("lets Android read the type of any export name, and keeps the name", () => {
		for (const title of [
			"Photo · Dec 19, 6-25 PM",
			"it's 100% ~mine~ (v2)! *",
			"#1 & a+b=c; [x] {y} @z",
			"旅行 😀",
		]) {
			const name = exportFileName(title, "jpeg");
			const uri = withEncodedFileName(`file:///cache/exports/${name}`, name);
			const encoded = uri.slice("file:///cache/exports/".length);
			assert.match(encoded, ANDROID_FILE_NAME);
			assert.equal(decodeURIComponent(encoded), name);
		}
	});

	test("takes a name cut off in the middle of an emoji", () => {
		const name = exportFileName(`${"a".repeat(79)}😀`, "png");
		assert.equal(name, `${"a".repeat(79)}.png`);
		assert.equal(
			withEncodedFileName("file:///exports/x", name),
			`file:///exports/${name}`,
		);
	});
});

describe("decodedBase64Length", () => {
	test("computes exact decoded byte length for all padding cases", () => {
		assert.equal(decodedBase64Length(""), 0);
		assert.equal(decodedBase64Length(Buffer.from([1]).toString("base64")), 1);
		assert.equal(
			decodedBase64Length(Buffer.from([1, 2]).toString("base64")),
			2,
		);
		assert.equal(
			decodedBase64Length(Buffer.from([1, 2, 3]).toString("base64")),
			3,
		);
		assert.equal(
			decodedBase64Length(Buffer.alloc(1234).toString("base64")),
			1234,
		);
	});
});

describe("shouldCacheEncodedBytes", () => {
	test("always caches JPEG and WebP regardless of pixel count or platform", () => {
		assert.equal(shouldCacheEncodedBytes("jpeg", 4032, 3024, false), true);
		assert.equal(shouldCacheEncodedBytes("jpeg", 4032, 3024, true), true);
		assert.equal(shouldCacheEncodedBytes("jpeg", 5712, 4284, true), true);
		assert.equal(shouldCacheEncodedBytes("webp", 4032, 3024, false), true);
		assert.equal(shouldCacheEncodedBytes("webp", 4032, 3024, true), true);
		assert.equal(shouldCacheEncodedBytes("webp", 5712, 4284, true), true);
	});

	test("caps PNG caching by platform pixel threshold", () => {
		assert.equal(shouldCacheEncodedBytes("png", 2048, 1536, false), true);
		assert.equal(
			shouldCacheEncodedBytes("png", MAX_CACHED_PNG_PIXELS_NATIVE, 1, false),
			true,
		);
		assert.equal(shouldCacheEncodedBytes("png", 4032, 3024, false), false);

		assert.equal(shouldCacheEncodedBytes("png", 1080, 810, true), true);
		assert.equal(
			shouldCacheEncodedBytes("png", MAX_CACHED_PNG_PIXELS_WEB, 1, true),
			true,
		);
		assert.equal(shouldCacheEncodedBytes("png", 2048, 1536, true), false);
		assert.equal(shouldCacheEncodedBytes("png", 4032, 3024, true), false);
	});
});

describe("estimatePngBytes", () => {
	test("scales preview PNG byte size by pixel area", () => {
		const estimate = estimatePngBytes(4032, 3024, {
			width: 933,
			height: 700,
			pngBytes: 1_086_453,
		});
		assert.equal(estimate, 20_283_064);
	});

	test("returns preview bytes directly when output is no larger than preview", () => {
		assert.equal(
			estimatePngBytes(800, 600, {
				width: 800,
				height: 600,
				pngBytes: 120_000,
			}),
			120_000,
		);
	});

	test("returns null for invalid dimensions or preview bytes", () => {
		assert.equal(
			estimatePngBytes(0, 600, { width: 600, height: 600, pngBytes: 100 }),
			null,
		);
		assert.equal(
			estimatePngBytes(800, 600, { width: 800, height: 600, pngBytes: 0 }),
			null,
		);
	});
});

describe("resolveExportEstimate and cache transitions", () => {
	const previewMeta = { width: 933, height: 700, pngBytes: 1_086_453 };

	test("returns cached bytes per (image, format) and invalidates when image changes", () => {
		const imageA = { id: "a" };
		const imageB = { id: "b" };
		const jpegBytes = new Uint8Array(500_000);
		const pngBytes = new Uint8Array(1_200_000);

		let snapshot = cacheEncodedBytes(null, imageA, "jpeg", jpegBytes);
		snapshot = cacheEncodedBytes(snapshot, imageA, "png", pngBytes);

		const hitJpeg = resolveExportEstimate({
			image: imageA,
			width: 1080,
			height: 810,
			previewMeta,
			format: "jpeg",
			isWeb: true,
			snapshot,
			renderFailed: false,
		});
		assert.deepEqual(hitJpeg, {
			status: "ready",
			bytes: 500_000,
			exact: true,
			cachedBytes: jpegBytes,
		});

		const hitPng = resolveExportEstimate({
			image: imageA,
			width: 1080,
			height: 810,
			previewMeta,
			format: "png",
			isWeb: true,
			snapshot,
			renderFailed: false,
		});
		assert.deepEqual(hitPng, {
			status: "ready",
			bytes: 1_200_000,
			exact: true,
			cachedBytes: pngBytes,
		});

		// Replacing the rendered image invalidates previous cached bytes.
		const missAfterReplace = resolveExportEstimate({
			image: imageB,
			width: 1080,
			height: 810,
			previewMeta,
			format: "jpeg",
			isWeb: true,
			snapshot,
			renderFailed: false,
		});
		assert.deepEqual(missAfterReplace, { status: "pending" });
	});

	test("tracks JPEG quality per entry and evicts prior JPEG quality while keeping PNG cached", () => {
		const image = { id: "a" };
		const jpeg95 = new Uint8Array(500_000);
		const jpeg75 = new Uint8Array(210_000);
		const pngBytes = new Uint8Array(1_200_000);

		let snapshot = cacheEncodedBytes(null, image, "jpeg", jpeg95, 95);
		snapshot = cacheEncodedBytes(snapshot, image, "png", pngBytes);

		// Different quality misses without returning stale 95% bytes.
		assert.deepEqual(
			resolveExportEstimate({
				image,
				width: 1080,
				height: 810,
				previewMeta,
				format: "jpeg",
				quality: 75,
				isWeb: true,
				snapshot,
				renderFailed: false,
			}),
			{ status: "pending" },
		);

		// Caching quality 75 replaces quality 95 (single JPEG entry) while preserving PNG.
		snapshot = cacheEncodedBytes(snapshot, image, "jpeg", jpeg75, 75);
		assert.equal(snapshot.jpeg?.quality, 75);
		assert.equal(snapshot.jpeg?.bytes, jpeg75);
		assert.equal(snapshot.png, pngBytes);

		assert.deepEqual(
			resolveExportEstimate({
				image,
				width: 1080,
				height: 810,
				previewMeta,
				format: "jpeg",
				quality: 75,
				isWeb: true,
				snapshot,
				renderFailed: false,
			}),
			{
				status: "ready",
				bytes: 210_000,
				exact: true,
				cachedBytes: jpeg75,
			},
		);

		// Prior quality 95 was evicted so memory stays bounded to one JPEG buffer.
		assert.deepEqual(
			resolveExportEstimate({
				image,
				width: 1080,
				height: 810,
				previewMeta,
				format: "jpeg",
				quality: 95,
				isWeb: true,
				snapshot,
				renderFailed: false,
			}),
			{ status: "pending" },
		);

		// PNG entry survived the JPEG quality replacement.
		assert.deepEqual(
			resolveExportEstimate({
				image,
				width: 1080,
				height: 810,
				previewMeta,
				format: "png",
				quality: 75,
				isWeb: true,
				snapshot,
				renderFailed: false,
			}),
			{
				status: "ready",
				bytes: 1_200_000,
				exact: true,
				cachedBytes: pngBytes,
			},
		);
	});

	test("tracks WebP quality independently and evicts prior WebP quality while keeping JPEG and PNG cached", () => {
		const image = { id: "a" };
		const jpeg95 = new Uint8Array(500_000);
		const pngBytes = new Uint8Array(1_200_000);
		const webp90 = new Uint8Array(300_000);
		const webp70 = new Uint8Array(140_000);

		let snapshot = cacheEncodedBytes(null, image, "jpeg", jpeg95, 95);
		snapshot = cacheEncodedBytes(snapshot, image, "png", pngBytes);
		snapshot = cacheEncodedBytes(snapshot, image, "webp", webp90, 90);

		assert.deepEqual(
			resolveExportEstimate({
				image,
				width: 1080,
				height: 810,
				previewMeta,
				format: "webp",
				quality: 90,
				isWeb: true,
				snapshot,
				renderFailed: false,
			}),
			{
				status: "ready",
				bytes: 300_000,
				exact: true,
				cachedBytes: webp90,
			},
		);

		assert.deepEqual(
			resolveExportEstimate({
				image,
				width: 1080,
				height: 810,
				previewMeta,
				format: "webp",
				quality: 70,
				isWeb: true,
				snapshot,
				renderFailed: false,
			}),
			{ status: "pending" },
		);

		snapshot = cacheEncodedBytes(snapshot, image, "webp", webp70, 70);
		assert.equal(snapshot.webp?.quality, 70);
		assert.equal(snapshot.webp?.bytes, webp70);
		assert.equal(snapshot.jpeg?.quality, 95);
		assert.equal(snapshot.jpeg?.bytes, jpeg95);
		assert.equal(snapshot.png, pngBytes);

		assert.deepEqual(
			resolveExportEstimate({
				image,
				width: 1080,
				height: 810,
				previewMeta,
				format: "webp",
				quality: 70,
				isWeb: true,
				snapshot,
				renderFailed: false,
			}),
			{
				status: "ready",
				bytes: 140_000,
				exact: true,
				cachedBytes: webp70,
			},
		);

		assert.deepEqual(
			resolveExportEstimate({
				image,
				width: 1080,
				height: 810,
				previewMeta,
				format: "webp",
				quality: 90,
				isWeb: true,
				snapshot,
				renderFailed: false,
			}),
			{ status: "pending" },
		);

		assert.deepEqual(
			resolveExportEstimate({
				image,
				width: 1080,
				height: 810,
				previewMeta,
				format: "jpeg",
				quality: 95,
				isWeb: true,
				snapshot,
				renderFailed: false,
			}),
			{
				status: "ready",
				bytes: 500_000,
				exact: true,
				cachedBytes: jpeg95,
			},
		);

		assert.deepEqual(
			resolveExportEstimate({
				image,
				width: 1080,
				height: 810,
				previewMeta,
				format: "png",
				quality: 70,
				isWeb: true,
				snapshot,
				renderFailed: false,
			}),
			{
				status: "ready",
				bytes: 1_200_000,
				exact: true,
				cachedBytes: pngBytes,
			},
		);
	});

	test("isolates WebP encode failure to the failed quality while keeping other formats", () => {
		const image = { id: "a" };
		const jpeg95 = new Uint8Array(500_000);
		const pngBytes = new Uint8Array(1_200_000);

		let snapshot = cacheEncodedBytes(null, image, "jpeg", jpeg95, 95);
		snapshot = cacheEncodedBytes(snapshot, image, "png", pngBytes);
		snapshot = cacheEncodeFailure(snapshot, image, "webp", 80);

		assert.equal(snapshot.webp, undefined);
		assert.equal(snapshot.jpeg?.quality, 95);
		assert.equal(snapshot.jpeg?.bytes, jpeg95);
		assert.equal(snapshot.png, pngBytes);

		assert.deepEqual(
			resolveExportEstimate({
				image,
				width: 1080,
				height: 810,
				previewMeta,
				format: "webp",
				quality: 80,
				isWeb: true,
				snapshot,
				renderFailed: false,
			}),
			{ status: "unavailable" },
		);

		assert.deepEqual(
			resolveExportEstimate({
				image,
				width: 1080,
				height: 810,
				previewMeta,
				format: "webp",
				quality: 90,
				isWeb: true,
				snapshot,
				renderFailed: false,
			}),
			{ status: "pending" },
		);

		assert.deepEqual(
			resolveExportEstimate({
				image,
				width: 1080,
				height: 810,
				previewMeta,
				format: "jpeg",
				quality: 80,
				isWeb: true,
				snapshot,
				renderFailed: false,
			}),
			{ status: "pending" },
		);

		assert.deepEqual(
			resolveExportEstimate({
				image,
				width: 1080,
				height: 810,
				previewMeta,
				format: "png",
				isWeb: true,
				snapshot,
				renderFailed: false,
			}),
			{
				status: "ready",
				bytes: 1_200_000,
				exact: true,
				cachedBytes: pngBytes,
			},
		);

		const recovered = cacheEncodedBytes(
			snapshot,
			image,
			"webp",
			new Uint8Array(12_345),
			80,
		);
		assert.deepEqual(
			resolveExportEstimate({
				image,
				width: 1080,
				height: 810,
				previewMeta,
				format: "webp",
				quality: 80,
				isWeb: true,
				snapshot: recovered,
				renderFailed: false,
			}),
			{
				status: "ready",
				bytes: 12_345,
				exact: true,
				cachedBytes: recovered.webp?.bytes,
			},
		);
	});

	test("isolates JPEG encode failure to the failed quality", () => {
		const image = { id: "a" };
		const failed = cacheEncodeFailure(null, image, "jpeg", 80);
		assert.deepEqual(
			resolveExportEstimate({
				image,
				width: 1080,
				height: 810,
				previewMeta,
				format: "jpeg",
				quality: 80,
				isWeb: true,
				snapshot: failed,
				renderFailed: false,
			}),
			{ status: "unavailable" },
		);
		assert.deepEqual(
			resolveExportEstimate({
				image,
				width: 1080,
				height: 810,
				previewMeta,
				format: "jpeg",
				quality: 90,
				isWeb: true,
				snapshot: failed,
				renderFailed: false,
			}),
			{ status: "pending" },
		);
	});

	test("falls back immediately to heuristic estimate for large PNGs without cached bytes", () => {
		const image = { id: "12mp" };
		const result = resolveExportEstimate({
			image,
			width: 4032,
			height: 3024,
			previewMeta,
			format: "png",
			isWeb: false,
			snapshot: null,
			renderFailed: false,
		});
		assert.deepEqual(result, {
			status: "ready",
			bytes: 20_283_064,
			exact: false,
		});
	});

	test("reports pending while rendering and unavailable on render or encode failure", () => {
		const image = { id: "a" };
		assert.deepEqual(
			resolveExportEstimate({
				image: null,
				width: 0,
				height: 0,
				previewMeta: null,
				format: "jpeg",
				isWeb: false,
				snapshot: null,
				renderFailed: false,
			}),
			{ status: "pending" },
		);

		assert.deepEqual(
			resolveExportEstimate({
				image: null,
				width: 0,
				height: 0,
				previewMeta: null,
				format: "jpeg",
				isWeb: false,
				snapshot: null,
				renderFailed: true,
			}),
			{ status: "unavailable" },
		);

		const failed = cacheEncodeFailure(null, image, "jpeg");
		assert.deepEqual(
			resolveExportEstimate({
				image,
				width: 1080,
				height: 810,
				previewMeta,
				format: "jpeg",
				isWeb: true,
				snapshot: failed,
				renderFailed: false,
			}),
			{ status: "unavailable" },
		);

		// Failure in one format does not poison the other format.
		assert.deepEqual(
			resolveExportEstimate({
				image,
				width: 1080,
				height: 810,
				previewMeta,
				format: "png",
				isWeb: true,
				snapshot: failed,
				renderFailed: false,
			}),
			{ status: "pending" },
		);

		// Subsequent cache write clears the failure entry.
		const recovered = cacheEncodedBytes(
			failed,
			image,
			"jpeg",
			new Uint8Array(12_345),
		);
		const ready = resolveExportEstimate({
			image,
			width: 1080,
			height: 810,
			previewMeta,
			format: "jpeg",
			isWeb: true,
			snapshot: recovered,
			renderFailed: false,
		});
		assert.equal(ready.status, "ready");
		if (ready.status === "ready") {
			assert.equal(ready.bytes, 12_345);
			assert.equal(ready.exact, true);
		}
	});
});
