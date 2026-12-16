/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import type { Rect } from "../../document/geometry.ts";
import type { ImageLayer } from "../../layers/image/image.ts";
import type { Layer } from "../../layers/layer.ts";
import {
	FULL_IMAGE_EXIT_RATIO,
	type FullImageView,
	fullImageLayerIds,
	needsFullImage,
} from "../imageResolution.ts";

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
		previewLongSide: PREVIEW,
		maxTextureSize: 16384,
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
});
