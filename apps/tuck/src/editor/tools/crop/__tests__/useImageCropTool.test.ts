/// <reference types="node" />
import { describe, test } from "@jest/globals";
import { assertNear, drawnAt } from "../../../layers/image/__tests__/drawnAt";
import { createImageLayer, type ImageLayer } from "../../../layers/image/image";
import { applyCropPixels, reframedDraft } from "../useImageCropTool";

const full = { x: 0, y: 0, width: 1, height: 1 };
const half = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 };
const chrome = { style: "macos", theme: "light" } as const;
const transform = { x: 1000, y: 600, scaleX: 1, scaleY: 1, rotation: 0.3 };
const meta = {
	width: 2000,
	height: 1000,
	flipped: false,
	flippedY: false,
	transform,
	chrome,
	shapeMask: undefined,
};
const start = { crop: full, x: 1000, y: 600, scaleX: 1, scaleY: 1 };
const layerAt = (draft: typeof start): ImageLayer => ({
	...createImageLayer(meta, "file:///a.png", meta.width, meta.height, true),
	chrome,
	crop: draft.crop,
	transform: {
		x: draft.x,
		y: draft.y,
		scaleX: draft.scaleX,
		scaleY: draft.scaleY,
		rotation: transform.rotation,
	},
});
// The middle of the photo's frame, whatever the crop shows there.
const middle = (draft: typeof start) =>
	drawnAt(layerAt(draft), {
		x: (draft.crop.x + draft.crop.width / 2) * meta.width,
		y: (draft.crop.y + draft.crop.height / 2) * meta.height,
	});

describe("cropping a photo with a window", () => {
	test("keeps pixels still while a handle shrinks the bar", () => {
		const next = applyCropPixels(
			start,
			{ x: 0, y: 0, width: 0.25, height: 0.5 },
			meta,
		);
		assertNear(
			drawnAt(layerAt(next), { x: 100, y: 100 }),
			drawnAt(layerAt(start), { x: 100, y: 100 }),
		);
	});

	test("zooms about the frame's middle, and resets to where it started", () => {
		const zoomed = reframedDraft(start, half, 2, 2, meta);
		assertNear(middle(zoomed), middle(start));
		const unzoomed = reframedDraft(zoomed, zoomed.crop, 1, 1, meta);
		assertNear(applyCropPixels(unzoomed, full, meta), start);
	});
});
