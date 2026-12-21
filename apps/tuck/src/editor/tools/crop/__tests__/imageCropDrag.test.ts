/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import type { ImageCrop } from "../../../layers/image/imageCrop";
import { MIN_IMAGE_CROP_PIXELS } from "../../../layers/image/imageCrop";
import { type CropHandle, SNAP } from "../cropDrag";
import {
	dragImageCrop,
	dragImageCropWithSnap,
	imageCropRatio,
	withCropRatio,
	zoomImageCrop,
} from "../imageCropDrag";

const IMAGE = { width: 400, height: 300 };
const START: ImageCrop = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 };
const HANDLES: CropHandle[] = [
	"top-left",
	"top",
	"top-right",
	"right",
	"bottom-right",
	"bottom",
	"bottom-left",
	"left",
	"move",
];

function close(actual: number, expected: number, message?: string): void {
	assert.ok(
		Math.abs(actual - expected) <= 1e-9,
		message ?? `${actual} is not within 1e-9 of ${expected}`,
	);
}

function closeCrop(
	actual: ImageCrop,
	expected: ImageCrop,
	message?: string,
): void {
	close(actual.x, expected.x, message ? `${message} x` : undefined);
	close(actual.y, expected.y, message ? `${message} y` : undefined);
	close(actual.width, expected.width, message ? `${message} width` : undefined);
	close(
		actual.height,
		expected.height,
		message ? `${message} height` : undefined,
	);
}

function limits(
	overrides: Partial<{
		image: { width: number; height: number };
		ratio: number | null;
		minPixels: number;
		tolerance: number;
	}> = {},
) {
	return {
		image: IMAGE,
		ratio: null,
		minPixels: 0,
		...overrides,
	};
}

describe("dragImageCrop free resize", () => {
	test("moves each edge and corner independently", () => {
		const cases: [CropHandle, number, number, ImageCrop][] = [
			["left", 20, 0, { x: 0.3, y: 0.25, width: 0.45, height: 0.5 }],
			["right", 20, 0, { x: 0.25, y: 0.25, width: 0.55, height: 0.5 }],
			["top", 0, 15, { x: 0.25, y: 0.3, width: 0.5, height: 0.45 }],
			["bottom", 0, 15, { x: 0.25, y: 0.25, width: 0.5, height: 0.55 }],
			["top-left", 20, 15, { x: 0.3, y: 0.3, width: 0.45, height: 0.45 }],
			["top-right", 20, 15, { x: 0.25, y: 0.3, width: 0.55, height: 0.45 }],
			["bottom-right", 20, 15, { x: 0.25, y: 0.25, width: 0.55, height: 0.55 }],
			["bottom-left", 20, 15, { x: 0.3, y: 0.25, width: 0.45, height: 0.55 }],
		];
		for (const [handle, dx, dy, expected] of cases) {
			closeCrop(
				dragImageCrop(START, handle, dx, dy, limits()),
				expected,
				handle,
			);
		}
	});

	test("clamps edges to the image bounds", () => {
		closeCrop(dragImageCrop(START, "left", -500, 0, limits()), {
			x: 0,
			y: 0.25,
			width: 0.75,
			height: 0.5,
		});
		closeCrop(dragImageCrop(START, "right", 500, 0, limits()), {
			x: 0.25,
			y: 0.25,
			width: 0.75,
			height: 0.5,
		});
		closeCrop(dragImageCrop(START, "top", 0, -500, limits()), {
			x: 0.25,
			y: 0,
			width: 0.5,
			height: 0.75,
		});
		closeCrop(dragImageCrop(START, "bottom", 0, 500, limits()), {
			x: 0.25,
			y: 0.25,
			width: 0.5,
			height: 0.75,
		});
	});

	test("enforces minPixels and MIN_IMAGE_CROP_PIXELS", () => {
		const minPixels = limits({ minPixels: 40 });
		closeCrop(dragImageCrop(START, "right", -500, 0, minPixels), {
			x: 0.25,
			y: 0.25,
			width: 0.1,
			height: 0.5,
		});
		closeCrop(dragImageCrop(START, "bottom", 0, -500, minPixels), {
			x: 0.25,
			y: 0.25,
			width: 0.5,
			height: 40 / 300,
		});
		closeCrop(dragImageCrop(START, "bottom-right", -500, -500, minPixels), {
			x: 0.25,
			y: 0.25,
			width: 0.1,
			height: 40 / 300,
		});

		closeCrop(dragImageCrop(START, "right", -500, 0, limits()), {
			x: 0.25,
			y: 0.25,
			width: MIN_IMAGE_CROP_PIXELS / 400,
			height: 0.5,
		});
		closeCrop(dragImageCrop(START, "bottom", 0, -500, limits()), {
			x: 0.25,
			y: 0.25,
			width: 0.5,
			height: MIN_IMAGE_CROP_PIXELS / 300,
		});
	});
});

describe("dragImageCrop ratio-locked resize", () => {
	const ratio = 4 / 3;
	const locked = limits({ ratio });

	test("corners keep the ratio and anchor the opposite corner", () => {
		const bottomRight = dragImageCrop(START, "bottom-right", 40, 30, locked);
		closeCrop(bottomRight, { x: 0.25, y: 0.25, width: 0.6, height: 0.6 });
		close(imageCropRatio(bottomRight, IMAGE), ratio);
		close(bottomRight.x, START.x);
		close(bottomRight.y, START.y);

		const topLeft = dragImageCrop(START, "top-left", -40, -30, locked);
		closeCrop(topLeft, { x: 0.15, y: 0.15, width: 0.6, height: 0.6 });
		close(imageCropRatio(topLeft, IMAGE), ratio);
		close(topLeft.x + topLeft.width, START.x + START.width);
		close(topLeft.y + topLeft.height, START.y + START.height);

		const topRight = dragImageCrop(START, "top-right", 40, -30, locked);
		close(imageCropRatio(topRight, IMAGE), ratio);
		close(topRight.x, START.x);
		close(topRight.y + topRight.height, START.y + START.height);

		const bottomLeft = dragImageCrop(START, "bottom-left", -40, 30, locked);
		close(imageCropRatio(bottomLeft, IMAGE), ratio);
		close(bottomLeft.x + bottomLeft.width, START.x + START.width);
		close(bottomLeft.y, START.y);

		const projected = dragImageCrop(START, "bottom-right", 40, 0, locked);
		close(imageCropRatio(projected, IMAGE), ratio);
		close(projected.x, START.x);
		close(projected.y, START.y);
		assert.ok(projected.width > START.width);
		assert.ok(projected.height > START.height);
	});

	test("edges keep the opposite edge and grow the other axis around the center", () => {
		const right = dragImageCrop(START, "right", 20, 0, locked);
		closeCrop(right, {
			x: 0.25,
			y: 0.225,
			width: 0.55,
			height: 0.55,
		});
		close(imageCropRatio(right, IMAGE), ratio);
		close(right.x, START.x);
		close(
			(right.y + right.height / 2) * 300,
			(START.y + START.height / 2) * 300,
		);

		const left = dragImageCrop(START, "left", -20, 0, locked);
		closeCrop(left, {
			x: 0.2,
			y: 0.225,
			width: 0.55,
			height: 0.55,
		});
		close(imageCropRatio(left, IMAGE), ratio);
		close(left.x + left.width, START.x + START.width);

		const bottom = dragImageCrop(START, "bottom", 0, 20, locked);
		close(imageCropRatio(bottom, IMAGE), ratio);
		close(bottom.y, START.y);
		close(
			(bottom.x + bottom.width / 2) * 400,
			(START.x + START.width / 2) * 400,
		);
		close(bottom.height * 300, 170);
		close(bottom.width * 400, 170 * ratio);

		const top = dragImageCrop(START, "top", 0, -20, locked);
		close(imageCropRatio(top, IMAGE), ratio);
		close(top.y + top.height, START.y + START.height);
		close((top.x + top.width / 2) * 400, (START.x + START.width / 2) * 400);
	});

	test("stays inside the image on large drags", () => {
		const right = dragImageCrop(START, "right", 500, 0, locked);
		closeCrop(right, { x: 0.25, y: 0.125, width: 0.75, height: 0.75 });
		close(imageCropRatio(right, IMAGE), ratio);
		close((right.x + right.width) * 400, 400);

		const bottom = dragImageCrop(START, "bottom", 0, 500, locked);
		closeCrop(bottom, { x: 0.125, y: 0.25, width: 0.75, height: 0.75 });
		close(imageCropRatio(bottom, IMAGE), ratio);
		close((bottom.y + bottom.height) * 300, 300);

		const nearTop: ImageCrop = { x: 0.25, y: 0, width: 0.5, height: 0.5 };
		const pinned = dragImageCrop(nearTop, "right", 500, 0, locked);
		closeCrop(pinned, nearTop);
		assert.ok(pinned.x >= 0 && pinned.y >= 0);
		assert.ok(pinned.x + pinned.width <= 1);
		assert.ok(pinned.y + pinned.height <= 1);
	});

	test("enforces minPixels while keeping the ratio", () => {
		const minPixels = limits({ ratio, minPixels: 40 });
		const right = dragImageCrop(START, "right", -500, 0, minPixels);
		close(imageCropRatio(right, IMAGE), ratio);
		close(right.height * 300, 40);
		close(right.width * 400, 40 * ratio);
		close(right.x, START.x);
		close((right.y + right.height / 2) * 300, 150);

		const floor = dragImageCrop(START, "right", -500, 0, locked);
		close(imageCropRatio(floor, IMAGE), ratio);
		close(floor.height * 300, MIN_IMAGE_CROP_PIXELS);

		const extreme = dragImageCrop(
			{ x: 0, y: 0, width: 1, height: 1 },
			"right",
			-10,
			0,
			limits({ image: { width: 20, height: 10 }, ratio: 4 / 3, minPixels: 40 }),
		);
		assert.ok(extreme.width <= 1 && extreme.height <= 1);
		close(imageCropRatio(extreme, { width: 20, height: 10 }), 4 / 3);
	});
});

describe("dragImageCropWithSnap", () => {
	test("snaps move pans to edges and center lines", () => {
		const moveStart: ImageCrop = { x: 0.24, y: 0.24, width: 0.25, height: 0.2 };
		const tolerant = limits({ tolerance: 5 });

		const left = dragImageCropWithSnap(moveStart, "move", 93, 0, tolerant);
		assert.equal(left.snapped, SNAP.left);
		close(left.crop.x, 0);
		assert.equal(left.crop.width, moveStart.width);
		assert.equal(left.crop.height, moveStart.height);

		const right = dragImageCropWithSnap(moveStart, "move", -202, 0, tolerant);
		assert.equal(right.snapped, SNAP.right);
		close(right.crop.x * 400, 300);

		const centerX = dragImageCropWithSnap(moveStart, "move", -52, 0, tolerant);
		assert.equal(centerX.snapped, SNAP.centerX);
		close(centerX.crop.x * 400, 150);

		const top = dragImageCropWithSnap(moveStart, "move", 0, 69, tolerant);
		assert.equal(top.snapped, SNAP.top);
		close(top.crop.y, 0);

		const bottom = dragImageCropWithSnap(moveStart, "move", 0, -166, tolerant);
		assert.equal(bottom.snapped, SNAP.bottom);
		close(bottom.crop.y * 300, 240);

		const centerY = dragImageCropWithSnap(moveStart, "move", 0, -46, tolerant);
		assert.equal(centerY.snapped, SNAP.centerY);
		close(centerY.crop.y * 300, 120);

		const combined = dragImageCropWithSnap(
			moveStart,
			"move",
			93,
			-166,
			tolerant,
		);
		assert.equal(combined.snapped, SNAP.left | SNAP.bottom);
	});

	test("disables snapping without a positive tolerance", () => {
		const moveStart: ImageCrop = { x: 0.24, y: 0.24, width: 0.25, height: 0.2 };
		for (const tolerance of [undefined, 0, -5]) {
			const result = dragImageCropWithSnap(
				moveStart,
				"move",
				93,
				0,
				limits({ tolerance }),
			);
			assert.equal(result.snapped, 0);
			close(result.crop.x, 3 / 400);
		}
		const resized = dragImageCropWithSnap(
			START,
			"left",
			-98,
			0,
			limits({ ratio: null, tolerance: 0 }),
		);
		assert.equal(resized.snapped, 0);
		close(resized.crop.x, 2 / 400);
	});

	test("snaps free resize edges to image edges", () => {
		const tolerant = limits({ tolerance: 5 });

		const left = dragImageCropWithSnap(START, "left", -98, 0, tolerant);
		assert.equal(left.snapped, SNAP.left);
		close(left.crop.x, 0);
		close(left.crop.width, 0.75);

		const right = dragImageCropWithSnap(START, "right", 98, 0, tolerant);
		assert.equal(right.snapped, SNAP.right);
		close(right.crop.width, 0.75);

		const top = dragImageCropWithSnap(START, "top", 0, -73, tolerant);
		assert.equal(top.snapped, SNAP.top);
		close(top.crop.y, 0);
		close(top.crop.height, 0.75);

		const bottom = dragImageCropWithSnap(START, "bottom", 0, 73, tolerant);
		assert.equal(bottom.snapped, SNAP.bottom);
		close(bottom.crop.height, 0.75);

		const corner = dragImageCropWithSnap(START, "top-left", -98, -73, tolerant);
		assert.equal(corner.snapped, SNAP.left | SNAP.top);
		closeCrop(corner.crop, { x: 0, y: 0, width: 0.75, height: 0.75 });
	});

	test("snaps ratio-locked edges while keeping the ratio", () => {
		const ratio = 4 / 3;
		const tolerant = limits({ ratio, tolerance: 5 });

		const right = dragImageCropWithSnap(START, "right", 98, 0, tolerant);
		assert.equal(right.snapped, SNAP.right);
		closeCrop(right.crop, { x: 0.25, y: 0.125, width: 0.75, height: 0.75 });
		close(imageCropRatio(right.crop, IMAGE), ratio);

		const left = dragImageCropWithSnap(START, "left", -98, 0, tolerant);
		assert.equal(left.snapped, SNAP.left);
		closeCrop(left.crop, { x: 0, y: 0.125, width: 0.75, height: 0.75 });
		close(imageCropRatio(left.crop, IMAGE), ratio);

		const top = dragImageCropWithSnap(START, "top", 0, -73, tolerant);
		assert.equal(top.snapped, SNAP.top);
		closeCrop(top.crop, { x: 0.125, y: 0, width: 0.75, height: 0.75 });
		close(imageCropRatio(top.crop, IMAGE), ratio);

		const bottom = dragImageCropWithSnap(START, "bottom", 0, 73, tolerant);
		assert.equal(bottom.snapped, SNAP.bottom);
		closeCrop(bottom.crop, { x: 0.125, y: 0.25, width: 0.75, height: 0.75 });
		close(imageCropRatio(bottom.crop, IMAGE), ratio);

		const corner = dragImageCropWithSnap(
			START,
			"bottom-right",
			98,
			73.5,
			tolerant,
		);
		assert.equal(corner.snapped, SNAP.bottom);
		closeCrop(corner.crop, { x: 0.25, y: 0.25, width: 0.75, height: 0.75 });
		close(imageCropRatio(corner.crop, IMAGE), ratio);

		const nearTop: ImageCrop = { x: 0.25, y: 0, width: 0.5, height: 0.5 };
		const blocked = dragImageCropWithSnap(nearTop, "right", 98, 0, tolerant);
		assert.equal(blocked.snapped, 0);
		closeCrop(blocked.crop, nearTop);
	});
});

describe("dragImageCrop move", () => {
	test("pans opposite to the finger and preserves width and height exactly", () => {
		const moved = dragImageCrop(START, "move", 20, 15, limits());
		closeCrop(moved, { x: 0.2, y: 0.2, width: 0.5, height: 0.5 });
		assert.equal(moved.width, START.width);
		assert.equal(moved.height, START.height);
	});

	test("clamps at all four image edges", () => {
		closeCrop(dragImageCrop(START, "move", 1000, 0, limits()), {
			x: 0,
			y: 0.25,
			width: 0.5,
			height: 0.5,
		});
		closeCrop(dragImageCrop(START, "move", -1000, 0, limits()), {
			x: 0.5,
			y: 0.25,
			width: 0.5,
			height: 0.5,
		});
		closeCrop(dragImageCrop(START, "move", 0, 1000, limits()), {
			x: 0.25,
			y: 0,
			width: 0.5,
			height: 0.5,
		});
		closeCrop(dragImageCrop(START, "move", 0, -1000, limits()), {
			x: 0.25,
			y: 0.5,
			width: 0.5,
			height: 0.5,
		});
	});
});

describe("zoomImageCrop", () => {
	test("zooms in and out around the center", () => {
		const zoomedIn = zoomImageCrop(START, 2, { x: 0.5, y: 0.5 }, limits());
		closeCrop(zoomedIn, { x: 0.375, y: 0.375, width: 0.25, height: 0.25 });
		close(imageCropRatio(zoomedIn, IMAGE), 4 / 3);

		const zoomedOut = zoomImageCrop(START, 0.5, { x: 0.5, y: 0.5 }, limits());
		closeCrop(zoomedOut, { x: 0, y: 0, width: 1, height: 1 });
	});

	test("keeps an off-center focal point stationary", () => {
		for (const focus of [
			{ x: 0.25, y: 0.75 },
			{ x: 0.1, y: 0.9 },
		]) {
			const zoomed = zoomImageCrop(START, 2, focus, limits());
			close(zoomed.x + focus.x * zoomed.width, START.x + focus.x * START.width);
			close(
				zoomed.y + focus.y * zoomed.height,
				START.y + focus.y * START.height,
			);
			close(
				(zoomed.width * IMAGE.width) / (zoomed.height * IMAGE.height),
				(START.width * IMAGE.width) / (START.height * IMAGE.height),
			);
		}
	});

	test("clamps focus and crop position near the image edges", () => {
		const start: ImageCrop = { x: 0.8, y: 0.8, width: 0.2, height: 0.15 };
		const zoomed = zoomImageCrop(start, 0.5, { x: 0.5, y: 0.5 }, limits());
		close(zoomed.width, 0.4);
		close(zoomed.height, 0.3);
		close(zoomed.x, 0.6);
		close(zoomed.y, 0.7);
		close(zoomed.x + zoomed.width, 1);
		close(zoomed.y + zoomed.height, 1);

		const clampedFocus = zoomImageCrop(START, 2, { x: -1, y: 2 }, limits());
		closeCrop(clampedFocus, { x: 0.25, y: 0.5, width: 0.25, height: 0.25 });

		const atOrigin = zoomImageCrop(
			{ x: 0, y: 0, width: 0.5, height: 0.5 },
			0.5,
			{ x: 0.5, y: 0.5 },
			limits(),
		);
		closeCrop(atOrigin, { x: 0, y: 0, width: 1, height: 1 });
	});

	test("zoom-out stops at the cover fit and keeps the crop aspect", () => {
		const image = { width: 400, height: 300 };
		const squareStart: ImageCrop = {
			x: 0.3,
			y: 0.25,
			width: 0.375,
			height: 0.5,
		};
		const wide = zoomImageCrop(
			squareStart,
			0.5,
			{ x: 0.5, y: 0.5 },
			limits({ image }),
		);
		close(wide.width, 0.75);
		close(wide.height, 1);
		close(wide.x, 0.1125);
		close(wide.y, 0);
		close(imageCropRatio(wide, image), 1);
		assert.ok(wide.x >= 0 && wide.x + wide.width <= 1);
		assert.ok(wide.y >= 0 && wide.y + wide.height <= 1);

		const atCover = zoomImageCrop(
			wide,
			0.5,
			{ x: 0.5, y: 0.5 },
			limits({ image }),
		);
		assert.equal(atCover, wide);

		const tallStart: ImageCrop = {
			x: 0.2,
			y: 0.25,
			width: 2 / 3,
			height: 3 / 8,
		};
		const tall = zoomImageCrop(
			tallStart,
			0.25,
			{ x: 0.5, y: 0.5 },
			limits({ image: { width: 300, height: 400 } }),
		);
		close(tall.width, 1);
		close(tall.height, 0.5625);
		close(imageCropRatio(tall, { width: 300, height: 400 }), 4 / 3);
	});

	test("enforces minPixels and MIN_IMAGE_CROP_PIXELS", () => {
		const minPixels = limits({ minPixels: 40 });
		const zoomed = zoomImageCrop(START, 100, { x: 0.5, y: 0.5 }, minPixels);
		close(zoomed.height * 300, 40);
		close(zoomed.width * 400, 40 * (4 / 3));
		close(imageCropRatio(zoomed, IMAGE), 4 / 3);

		const atMin = zoomImageCrop(zoomed, 2, { x: 0.5, y: 0.5 }, minPixels);
		assert.equal(atMin, zoomed);

		const floor = zoomImageCrop(START, 100, { x: 0.5, y: 0.5 }, limits());
		close(floor.height * 300, MIN_IMAGE_CROP_PIXELS);
		close(floor.width * 400, MIN_IMAGE_CROP_PIXELS * (4 / 3));
	});
});

describe("withCropRatio and imageCropRatio", () => {
	test("imageCropRatio returns the pixel aspect ratio for non-square images", () => {
		close(imageCropRatio(START, IMAGE), 4 / 3);
		close(
			imageCropRatio({ x: 0, y: 0, width: 0.25, height: 0.5 }, IMAGE),
			2 / 3,
		);
		close(
			imageCropRatio({ x: 0, y: 0, width: 0.5, height: 0.25 }, IMAGE),
			8 / 3,
		);
		assert.equal(imageCropRatio(START, { width: 0, height: 300 }), 1);
		assert.equal(imageCropRatio({ x: 0, y: 0, width: 0, height: 1 }, IMAGE), 1);
		assert.equal(
			imageCropRatio({ x: 0, y: 0, width: Number.NaN, height: 1 }, IMAGE),
			1,
		);
	});

	test("re-cuts wide crops into tall ratios around their center", () => {
		const image = { width: 4000, height: 2000 };
		const crop: ImageCrop = { x: 0.4, y: 0.4, width: 0.2, height: 0.2 };
		const result = withCropRatio(crop, 0.5, image);
		closeCrop(result, { x: 0.375, y: 0, width: 0.25, height: 1 });
		close(imageCropRatio(result, image), 0.5);
	});

	test("re-cuts tall crops into wide ratios around their center", () => {
		const image = { width: 2000, height: 4000 };
		const crop: ImageCrop = { x: 0.4, y: 0.4, width: 0.2, height: 0.2 };
		const result = withCropRatio(crop, 2, image);
		closeCrop(result, { x: 0, y: 0.375, width: 1, height: 0.25 });
		close(imageCropRatio(result, image), 2);
	});

	test("equal aspects fill the image", () => {
		const image = { width: 400, height: 200 };
		const crop: ImageCrop = { x: 0.1, y: 0.1, width: 0.2, height: 0.2 };
		closeCrop(withCropRatio(crop, 2, image), {
			x: 0,
			y: 0,
			width: 1,
			height: 1,
		});
	});

	test("clamps off-center crops to the image edges", () => {
		const crop: ImageCrop = { x: 0.9, y: 0.5, width: 0.1, height: 0.1 };
		const result = withCropRatio(crop, 1, IMAGE);
		closeCrop(result, { x: 0.25, y: 0, width: 0.75, height: 1 });
		close(imageCropRatio(result, IMAGE), 1);

		const wide = withCropRatio(
			{ x: 0.05, y: 0.9, width: 0.1, height: 0.1 },
			2,
			IMAGE,
		);
		closeCrop(wide, { x: 0, y: 1 / 3, width: 1, height: 2 / 3 });
		close(imageCropRatio(wide, IMAGE), 2);
	});

	test("returns the clamped crop for invalid ratios", () => {
		for (const ratio of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
			const result = withCropRatio(START, ratio, IMAGE);
			closeCrop(result, START);
		}
	});
});

describe("no-drift and invalid inputs", () => {
	test("no-op drags return the start crop unchanged", () => {
		for (const handle of HANDLES) {
			assert.equal(
				dragImageCrop(START, handle, 0, 0, limits()),
				START,
				`${handle} free`,
			);
			assert.equal(
				dragImageCrop(START, handle, 0, 0, limits({ ratio: 4 / 3 })),
				START,
				`${handle} locked`,
			);
		}
		const result = dragImageCropWithSnap(START, "move", 0, 0, limits());
		assert.equal(result.crop, START);
		assert.equal(result.snapped, 0);
	});

	test("no-op and limit zooms return the start crop unchanged", () => {
		for (const factor of [1, 0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
			assert.equal(
				zoomImageCrop(START, factor, { x: 0.5, y: 0.5 }, limits()),
				START,
			);
		}
		const minPixels = limits({ minPixels: 40 });
		const smallest = zoomImageCrop(START, 100, { x: 0.5, y: 0.5 }, minPixels);
		assert.equal(
			zoomImageCrop(smallest, 2, { x: 0.5, y: 0.5 }, minPixels),
			smallest,
		);
		const full = zoomImageCrop(START, 0.5, { x: 0.5, y: 0.5 }, limits());
		assert.equal(zoomImageCrop(full, 0.5, { x: 0.5, y: 0.5 }, limits()), full);
	});

	test("invalid image sizes fall back to clampImageCrop", () => {
		const invalid = limits({ image: { width: 0, height: 300 } });
		closeCrop(dragImageCrop(START, "right", 10, 0, invalid), {
			x: 0,
			y: 0,
			width: 1,
			height: 1,
		});
		closeCrop(dragImageCropWithSnap(START, "move", 10, 0, invalid).crop, {
			x: 0,
			y: 0,
			width: 1,
			height: 1,
		});
		closeCrop(zoomImageCrop(START, 2, { x: 0.5, y: 0.5 }, invalid), {
			x: 0,
			y: 0,
			width: 1,
			height: 1,
		});
		const invalidHeight = limits({ image: { width: 400, height: 0 } });
		closeCrop(
			dragImageCrop(
				{ x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
				"left",
				5,
				0,
				invalidHeight,
			),
			{ x: 0, y: 0, width: 1, height: 1 },
		);
	});

	test("free resize near minPixels matches dragImageCropWithSnap crop", () => {
		const opts = limits({ tolerance: 5 });
		assert.deepEqual(
			dragImageCrop(START, "left", -98, 0, opts),
			dragImageCropWithSnap(START, "left", -98, 0, opts).crop,
		);
	});
});
