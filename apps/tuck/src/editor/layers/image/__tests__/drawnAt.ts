/// <reference types="node" />
import assert from "node:assert/strict";
import { type Point, toDocumentSpace } from "../../../document/geometry";
import { type ImageLayer, imageFrameBounds } from "../image";
import { imageCrop } from "../imageCrop";

/** Where `ImageLayerView` puts a pixel of the unflipped image on the canvas,
 *  worked out apart from the conversions under test. */
export function drawnAt(layer: ImageLayer, pixel: Point): Point {
	const { headerHeight } = imageFrameBounds(layer);
	const crop = imageCrop(layer) ?? { x: 0, y: 0, width: 1, height: 1 };
	const x = pixel.x - (crop.x + crop.width / 2) * layer.width;
	const y = pixel.y - (crop.y + crop.height / 2) * layer.height;
	return toDocumentSpace(layer.transform, {
		x: layer.flipped ? -x : x,
		y: headerHeight / 2 + (layer.flippedY ? -y : y),
	});
}

export function assertNear(actual: Point, expected: Point, within = 1e-6) {
	assert.ok(
		Math.hypot(actual.x - expected.x, actual.y - expected.y) < within,
		`expected (${actual.x}, ${actual.y}) to be (${expected.x}, ${expected.y})`,
	);
}
