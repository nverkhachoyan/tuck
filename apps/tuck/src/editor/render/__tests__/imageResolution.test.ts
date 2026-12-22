/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, jest, test } from "@jest/globals";
import { PREVIEW_LONG_SIDE, previewSize } from "@/photos/photoScale";
import { createBlankDocument } from "../../document/document";
import type { Rect } from "../../document/geometry";
import type { ImageLayer } from "../../layers/image/image";
import type { Layer } from "../../layers/layer";
import { createLoupeLayer, type LoupeLayer } from "../../layers/loupe/loupe";
import {
	FULL_IMAGE_EXIT_RATIO,
	type FullImageView,
	fullImageLayerIds,
	layersWithPreviews,
	loupeSourceRect,
	needsFullImage,
} from "../imageResolution";
import { PHOTO_TEXTURE_BUDGET } from "../photoCaches";

jest.mock("react-native-skia", () => ({ Skia: {} }));

const PREVIEW = 4096;

function photoLayer(overrides: Partial<ImageLayer> = {}): ImageLayer {
	return {
		type: "image",
		id: "photo-1",
		uri: "file:///photo.png",
		width: 6000,
		height: 4000,
		flipped: false,
		opaque: true,
		transform: { x: 3000, y: 2000, scaleX: 1, scaleY: 1, rotation: 0 },
		hidden: false,
		locked: true,
		...overrides,
	};
}

function viewAt(
	viewScale: number,
	overrides: Partial<FullImageView> = {},
): FullImageView {
	const visible: Rect = { x: 0, y: 0, width: 6000, height: 4000 };
	return {
		viewScale,
		pixelRatio: 1,
		visibleDocument: visible,
		visibleFrame: visible,
		drawnArea: visible,
		hasPreview: () => true,
		previewLongSide: PREVIEW,
		maxTextureSize: 16384,
		textureBudget: Number.POSITIVE_INFINITY,
		...overrides,
	};
}

describe("needsFullImage", () => {
	test("keeps the preview at Fit and swaps to full resolution at 100% on a 1x display", () => {
		const layer = photoLayer();
		assert.equal(needsFullImage(layer, viewAt(0.15)), false);
		assert.equal(needsFullImage(layer, viewAt(0.5)), false);
		assert.equal(needsFullImage(layer, viewAt(PREVIEW / 6000)), false);
		assert.equal(needsFullImage(layer, viewAt(0.7)), true);
		assert.equal(needsFullImage(layer, viewAt(1)), true);
		assert.equal(needsFullImage(layer, viewAt(2)), true);
	});

	test("accounts for Retina pixel density", () => {
		const layer = photoLayer();
		// Fit on a 2x desktop (~0.15 -> 0.30 physical) stays on preview.
		assert.equal(needsFullImage(layer, viewAt(0.15, { pixelRatio: 2 })), false);
		// Fit on a 5K monitor (~0.33 -> 0.66 physical < 0.683) stays on preview.
		assert.equal(needsFullImage(layer, viewAt(0.33, { pixelRatio: 2 })), false);
		// 50% on a 2x display is 1:1 physical pixels (> 4096/6000): uses full resolution.
		assert.equal(needsFullImage(layer, viewAt(0.5, { pixelRatio: 2 })), true);
		assert.equal(needsFullImage(layer, viewAt(1, { pixelRatio: 2 })), true);
	});

	test("accounts for the layer's own transform scale (e.g. scaled up or tightly cropped)", () => {
		const scaledUp = photoLayer({
			transform: { x: 3000, y: 2000, scaleX: 2, scaleY: 2, rotation: 0 },
		});
		assert.equal(needsFullImage(scaledUp, viewAt(0.4)), true);

		const scaledDown = photoLayer({
			transform: { x: 3000, y: 2000, scaleX: 0.5, scaleY: 0.5, rotation: 0 },
		});
		assert.equal(needsFullImage(scaledDown, viewAt(1)), false);
		assert.equal(needsFullImage(scaledDown, viewAt(1.5)), true);
	});

	test("never requests full resolution for photos that already fit the preview cap", () => {
		const small = photoLayer({ width: 3000, height: 2000 });
		assert.equal(needsFullImage(small, viewAt(1)), false);
		const exact = photoLayer({ width: PREVIEW, height: 2730 });
		assert.equal(needsFullImage(exact, viewAt(2)), false);
	});

	test("stays on the preview when the full image exceeds the GPU texture limit", () => {
		const layer = photoLayer({ width: 6000, height: 4000 });
		assert.equal(
			needsFullImage(layer, viewAt(1, { maxTextureSize: 4096 })),
			false,
		);
		assert.equal(
			needsFullImage(layer, viewAt(1, { maxTextureSize: 0 })),
			false,
		);
		assert.equal(
			needsFullImage(layer, viewAt(1, { maxTextureSize: 8192 })),
			true,
		);
	});

	test("keeps off-screen layers on preview while zoomed into another part of the canvas", () => {
		const left = photoLayer({
			id: "left",
			locked: false,
			transform: { x: 3000, y: 2000, scaleX: 1, scaleY: 1, rotation: 0 },
		});
		const right = photoLayer({
			id: "right",
			locked: false,
			transform: { x: 10000, y: 2000, scaleX: 1, scaleY: 1, rotation: 0 },
		});
		const zoomedLeft = viewAt(1, {
			visibleDocument: { x: 0, y: 0, width: 1000, height: 800 },
			visibleFrame: { x: 0, y: 0, width: 1000, height: 800 },
		});
		assert.equal(needsFullImage(left, zoomedLeft), true);
		assert.equal(needsFullImage(right, zoomedLeft), false);
	});

	test("uses the clamped document view for locked layers and the full frame for unlocked layers", () => {
		const outsideMat: Rect = { x: -1200, y: 0, width: 1000, height: 800 };
		// Unlocked layer hanging off the canvas's left edge onto the mat.
		const unlocked = photoLayer({
			locked: false,
			transform: { x: -500, y: 400, scaleX: 0.25, scaleY: 0.25, rotation: 0 },
		});
		const locked = photoLayer({
			locked: true,
			transform: { x: -500, y: 400, scaleX: 0.25, scaleY: 0.25, rotation: 0 },
		});
		const view = viewAt(4, {
			visibleDocument: undefined,
			visibleFrame: outsideMat,
		});
		assert.equal(needsFullImage(unlocked, view), true);
		assert.equal(needsFullImage(locked, view), false);
	});

	test("hides a cropped image whose full image reaches the viewport but visible frame does not", () => {
		const cropped = photoLayer({
			locked: false,
			crop: { x: 0, y: 0, width: 0.5, height: 1 },
			transform: { x: 3000, y: 2000, scaleX: 1, scaleY: 1, rotation: 0 },
		});
		const offFrame: Rect = { x: 4600, y: 0, width: 1000, height: 800 };
		const view = viewAt(1, {
			visibleDocument: offFrame,
			visibleFrame: offFrame,
		});
		assert.equal(needsFullImage(cropped, view), false);
		assert.equal(fullImageLayerIds([cropped], new Set<string>(), view).size, 0);
		const onFrame: Rect = { x: 1500, y: 0, width: 3000, height: 4000 };
		assert.equal(
			needsFullImage(
				cropped,
				viewAt(0.7, { visibleDocument: onFrame, visibleFrame: onFrame }),
			),
			true,
		);
	});

	test("handles rotated layers' bounding boxes when checking visibility", () => {
		// 6000 × 4000 rotated 90° becomes 4000 × 6000 around (3000, 3000): y spans [0, 6000].
		const rotated = photoLayer({
			locked: false,
			transform: {
				x: 3000,
				y: 3000,
				scaleX: 1,
				scaleY: 1,
				rotation: Math.PI / 2,
			},
		});
		const bottomStrip: Rect = { x: 2500, y: 5500, width: 500, height: 500 };
		assert.equal(
			needsFullImage(
				rotated,
				viewAt(1, { visibleDocument: bottomStrip, visibleFrame: bottomStrip }),
			),
			true,
		);
	});

	test("applies exit hysteresis so zooming slightly below the threshold doesn't thrash", () => {
		const layer = photoLayer();
		const previewScale = PREVIEW / 6000;
		const justBelowEnter = previewScale * 0.95;
		const belowExit = previewScale * FULL_IMAGE_EXIT_RATIO * 0.99;

		assert.equal(needsFullImage(layer, viewAt(justBelowEnter), false), false);
		assert.equal(needsFullImage(layer, viewAt(justBelowEnter), true), true);
		assert.equal(needsFullImage(layer, viewAt(belowExit), true), false);
	});
});

describe("fullImageLayerIds", () => {
	test("reuses the previous Set reference when membership is unchanged", () => {
		const layers: Layer[] = [
			photoLayer({ id: "a" }),
			photoLayer({ id: "hidden", hidden: true }),
		];
		const empty = new Set<string>();
		assert.equal(fullImageLayerIds(layers, empty, viewAt(0.2)), empty);

		const zoomed = fullImageLayerIds(layers, empty, viewAt(1));
		assert.deepEqual([...zoomed], ["a"]);

		// Same result while zoomed -> identical reference.
		assert.equal(fullImageLayerIds(layers, zoomed, viewAt(1.5)), zoomed);

		// Still kept inside the hysteresis band -> identical reference.
		const band = (PREVIEW / 6000) * 0.95;
		assert.equal(fullImageLayerIds(layers, zoomed, viewAt(band)), zoomed);

		// Zooming back out to Fit drops the full image.
		const backToFit = fullImageLayerIds(layers, zoomed, viewAt(0.2));
		assert.equal(backToFit.size, 0);
	});

	test("upgrades an oversized photo to full-res when magnified by a visible loupe above it", () => {
		const photo = photoLayer({ id: "photo-1" });
		const loupe: LoupeLayer = {
			...createLoupeLayer(
				{ x: 2600, y: 1600, width: 800, height: 800 },
				{ zoom: 3.0 },
			),
			id: "loupe-1",
		};
		const empty = new Set<string>();

		// At Fit (0.25x, 1x display), 0.25 < 4096/6000 (0.683), so photo alone stays on preview.
		assert.equal(fullImageLayerIds([photo], empty, viewAt(0.25)).size, 0);

		// With a 3x loupe above it, effective density is 0.25 * 3 = 0.75 > 0.683 -> full-res!
		const magnified = fullImageLayerIds([photo, loupe], empty, viewAt(0.25));
		assert.deepEqual([...magnified], ["photo-1"]);
		// Stable Set reference when unchanged.
		assert.equal(
			fullImageLayerIds([photo, loupe], magnified, viewAt(0.25)),
			magnified,
		);

		// Hidden loupe does not trigger upgrade.
		const hiddenLoupe = { ...loupe, hidden: true };
		assert.equal(
			fullImageLayerIds([photo, hiddenLoupe], empty, viewAt(0.25)).size,
			0,
		);

		// Loupe below the photo cannot magnify it.
		assert.equal(
			fullImageLayerIds([loupe, photo], empty, viewAt(0.25)).size,
			0,
		);

		// Off-screen loupe does not trigger upgrade.
		const offScreenView = viewAt(0.25, {
			visibleFrame: { x: 0, y: 0, width: 1000, height: 1000 },
		});
		assert.equal(
			fullImageLayerIds([photo, loupe], empty, offScreenView).size,
			0,
		);
	});

	test("uses the loupe's detached source area to decide which photo gets upgraded", () => {
		const left = photoLayer({
			id: "left",
			locked: false,
			transform: { x: 3000, y: 2000, scaleX: 1, scaleY: 1, rotation: 0 },
		});
		const right = photoLayer({
			id: "right",
			locked: false,
			transform: { x: 10000, y: 2000, scaleX: 1, scaleY: 1, rotation: 0 },
		});
		// Loupe lens sits over `left`, but detached source points into `right`.
		const loupe: LoupeLayer = {
			...createLoupeLayer(
				{ x: 2600, y: 1600, width: 800, height: 800 },
				{ zoom: 3.0, source: { x: 7000, y: 0 } },
			),
			id: "loupe-detached",
		};
		const source = loupeSourceRect(loupe);
		assert.ok(source.x + source.width / 2 === 10000);

		const upgraded = fullImageLayerIds(
			[left, right, loupe],
			new Set<string>(),
			viewAt(0.25),
		);
		assert.deepEqual([...upgraded], ["right"]);
	});
});

const NONE: ReadonlySet<string> = new Set();

const bytesOf = ({ width, height }: { width: number; height: number }) =>
	width * height * 4;

// The textures one frame draws, one per file and size.
function drawnBytes(
	layers: readonly ImageLayer[],
	full: ReadonlySet<string>,
): number {
	const textures = new Map<string, number>();
	for (const layer of layers) {
		const preview = full.has(layer.id) ? null : previewSize(layer);
		textures.set(
			`${layer.uri}:${preview ? "preview" : "full"}`,
			bytesOf(preview ?? layer),
		);
	}
	return [...textures.values()].reduce((sum, bytes) => sum + bytes, 0);
}

// `count` photos, each as wide as a square canvas and overlapping the others.
function stackedPhotos(
	count: number,
	size: { width: number; height: number },
	canvas: number,
): ImageLayer[] {
	const scale = canvas / size.width;
	return Array.from({ length: count }, (_, i) =>
		photoLayer({
			...size,
			id: `p${i}`,
			uri: `file:///${i}.jpg`,
			locked: false,
			transform: {
				x: canvas / 2,
				y: canvas / 2,
				scaleX: scale,
				scaleY: scale,
				rotation: 0,
			},
		}),
	);
}

// A phone's or tablet's view of a canvas, `zoom` device pixels to a document one.
function deviceView(
	zoom: number,
	visible: Rect,
	overrides: Partial<FullImageView> = {},
): FullImageView {
	return {
		viewScale: zoom / 3,
		pixelRatio: 3,
		visibleDocument: visible,
		visibleFrame: visible,
		drawnArea: visible,
		hasPreview: () => true,
		previewLongSide: PREVIEW_LONG_SIDE,
		maxTextureSize: Number.POSITIVE_INFINITY,
		textureBudget: PHOTO_TEXTURE_BUDGET,
		...overrides,
	};
}

const square = (side: number): Rect => ({
	x: 0,
	y: 0,
	width: side,
	height: side,
});

describe("texture budget", () => {
	test("12 photos on a phone's fitted canvas draw previews that fit", () => {
		const photos = stackedPhotos(12, { width: 2160, height: 1620 }, 1080);
		const full = fullImageLayerIds(photos, NONE, deviceView(1, square(1080)));
		assert.equal(full.size, 0);
		assert.ok(drawnBytes(photos, full) <= PHOTO_TEXTURE_BUDGET);
	});

	test.each([
		[12, { width: 2160, height: 1620 }, 1080],
		[4, { width: 4000, height: 3000 }, 2160],
	])(
		"%i photos of %j, zoomed in, take full files topmost first within the budget",
		(count, size, canvas) => {
			const photos = stackedPhotos(count, size, canvas);
			const middle: Rect = {
				x: canvas / 4,
				y: canvas / 4,
				width: canvas / 2,
				height: canvas / 2,
			};
			const view = deviceView(4, middle);
			const full = fullImageLayerIds(photos, NONE, view);

			assert.ok(full.size > 0 && full.size < count);
			assert.ok(drawnBytes(photos, full) <= PHOTO_TEXTURE_BUDGET);
			const topmost = photos.slice(-full.size).map(({ id }) => id);
			assert.deepEqual([...full].sort(), topmost.sort());
			assert.equal(fullImageLayerIds(photos, full, view), full);
		},
	);

	test("a lone 25 MP photo gets its full file", () => {
		const photos = stackedPhotos(1, { width: 5773, height: 4330 }, 1080);
		const full = fullImageLayerIds(photos, NONE, deviceView(4, square(1080)));
		assert.deepEqual([...full], ["p0"]);
	});

	test("a photo outside everything the canvas draws doesn't count", () => {
		const photos = stackedPhotos(2, { width: 5000, height: 4000 }, 1080);
		const aside = (x: number): ImageLayer[] => [
			photos[0],
			{ ...photos[1], transform: { ...photos[1].transform, x } },
		];
		// Without a preview, its 80 MB leave no room for the other's.
		const view = deviceView(4, square(1080), {
			hasPreview: (uri) => uri === photos[0].uri,
		});
		assert.equal(fullImageLayerIds(aside(540), NONE, view).has("p0"), false);
		assert.equal(fullImageLayerIds(aside(5000), NONE, view).has("p0"), true);

		// Under the dock, it isn't in view but is still drawn.
		const underDock = { ...view, drawnArea: square(6000) };
		assert.equal(
			fullImageLayerIds(aside(5000), NONE, underDock).has("p0"),
			false,
		);
	});

	test("layers sharing a file count it once", () => {
		const [photo] = stackedPhotos(1, { width: 5000, height: 4000 }, 1080);
		const copies = [photo, { ...photo, id: "copy" }];
		const full = fullImageLayerIds(copies, NONE, deviceView(4, square(1080)));
		assert.deepEqual([...full].sort(), ["copy", "p0"]);
	});

	test("without a limit, every photo that's dense enough is full", () => {
		const photos = stackedPhotos(12, { width: 6000, height: 4000 }, 6000);
		assert.equal(fullImageLayerIds(photos, NONE, viewAt(1)).size, 12);
		assert.equal(fullImageLayerIds(photos, NONE, viewAt(0.5)).size, 0);
	});

	test("the photo being cropped comes first, however small it's drawn", () => {
		const photos = stackedPhotos(12, { width: 2160, height: 1620 }, 1080);
		const fitted = deviceView(0.5, square(1080), { croppedLayerId: "p0" });
		assert.deepEqual([...fullImageLayerIds(photos, NONE, fitted)], ["p0"]);

		const zoomed = deviceView(4, square(1080));
		const before = fullImageLayerIds(photos, NONE, zoomed);
		assert.equal(before.has("p0"), false);
		const cropping = { ...zoomed, croppedLayerId: "p0" };
		const full = fullImageLayerIds(photos, before, cropping);
		assert.ok(full.has("p0"));
		assert.ok(full.has("p11"));
		assert.ok(drawnBytes(photos, full) <= PHOTO_TEXTURE_BUDGET);
		assert.equal(fullImageLayerIds(photos, full, cropping), full);
	});

	test("panning a little past a photo's edge and back changes nothing twice", () => {
		// Two that fit together side by side, and a third on top at the right.
		const size = { width: 4000, height: 3000 };
		const at = (id: string, x: number): ImageLayer =>
			photoLayer({
				...size,
				id,
				uri: `file:///${id}.jpg`,
				locked: false,
				transform: { x, y: 1500, scaleX: 1, scaleY: 1, rotation: 0 },
			});
		const layers = [at("a", 2000), at("b", 2000), at("top", 7000)];
		const panned = (x: number) =>
			deviceView(1, { x, y: 0, width: 3000, height: 3000 });

		let full = fullImageLayerIds(layers, NONE, panned(1500));
		assert.deepEqual([...full].sort(), ["a", "b"]);
		// `top` starts at 5000: only just in view, it waits.
		for (const x of [2010, 1990, 2050, 1500]) {
			const next = fullImageLayerIds(layers, full, panned(x));
			assert.equal(next, full);
		}
		// Well in view, it goes first, and keeps its place back at the edge.
		full = fullImageLayerIds(layers, full, panned(2500));
		assert.ok(full.has("top"));
		assert.equal(fullImageLayerIds(layers, full, panned(2010)), full);
	});

	test("always settles on one answer for the same view", () => {
		const canvas = 1080;
		const photos = stackedPhotos(9, { width: 3000, height: 2250 }, canvas).map(
			(photo, i) => ({
				...photo,
				uri: `file:///${i % 7}.jpg`,
				transform: {
					...photo.transform,
					x: (i * 397) % canvas,
					y: (i * 211) % canvas,
					scaleX: 0.15 + (i % 4) * 0.1,
					scaleY: 0.15 + (i % 4) * 0.1,
				},
			}),
		);
		let full = NONE;
		for (let step = 0; step < 400; step++) {
			const side = canvas / (1 + (step % 9) / 2);
			const view = deviceView(0.8 + (step % 23) / 5, {
				x: ((step * 53) % canvas) - side / 2,
				y: ((step * 31) % canvas) - side / 2,
				width: side,
				height: side,
			});
			full = fullImageLayerIds(photos, full, view);
			full = fullImageLayerIds(photos, full, view);
			assert.equal(fullImageLayerIds(photos, full, view), full);
		}
	});
});

describe("layersWithPreviews", () => {
	const preview = (uri: string) => `preview:${uri}`;

	test("a thumbnail draws previews, but the file of a photo cropped to a small part", () => {
		const document = {
			...createBlankDocument(1080, 1080, null),
			layers: stackedPhotos(2, { width: 4000, height: 3000 }, 1080),
		};
		// A tenth of the photo's width, filling the canvas.
		document.layers[1] = {
			...document.layers[1],
			crop: { x: 0.45, y: 0.45, width: 0.1, height: 0.1 },
			transform: { x: 540, y: 540, scaleX: 2.7, scaleY: 2.7, rotation: 0 },
		};
		const uris = layersWithPreviews(
			document,
			360 / 1080,
			preview,
			PREVIEW_LONG_SIDE,
		).map((layer) => layer.type === "image" && layer.uri);
		assert.deepEqual(uris, ["preview:file:///0.jpg", "file:///1.jpg"]);
	});

	test("draws the file of a photo without a preview", () => {
		const document = {
			...createBlankDocument(1080, 1080, null),
			layers: stackedPhotos(1, { width: 1000, height: 750 }, 1080),
		};
		const [layer] = layersWithPreviews(
			document,
			360 / 1080,
			() => null,
			PREVIEW_LONG_SIDE,
		);
		assert.equal(layer.type === "image" && layer.uri, "file:///0.jpg");
	});
});
