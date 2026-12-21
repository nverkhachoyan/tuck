/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	createDocumentFromImage,
	type EditorDocument,
} from "../../document/document";
import type { Box } from "../../document/geometry";
import { identityTransform } from "../base";
import type { ImageLayer } from "../image/image";
import type { Layer } from "../layer";
import { setLayerFlag } from "../layerEdits";
import { alignLayers, distributeLayers } from "../layerLayout";
import type { TextLayer } from "../text/text";
import { addTextLayer } from "../text/textEdits";

// The photo, locked, under an unlocked text layer.
const document = () =>
	addTextLayer(
		createDocumentFromImage("file:///photo.jpg", 4000, 3000, true),
		"Hello",
	);

function stack() {
	let d = document();
	d = addTextLayer(d, "B");
	d = addTextLayer(d, "C");
	d = addTextLayer(d, "D");
	const [, a, b, c, dLayer] = d.layers as [
		ImageLayer,
		TextLayer,
		TextLayer,
		TextLayer,
		TextLayer,
	];
	return { document: d, a, b, c, d: dLayer };
}

describe("alignLayers and distributeLayers", () => {
	const box: Box = { halfWidth: 10, halfHeight: 5 };
	const boxOf = (_layer: Layer) => box;
	// a at (0, 0), b at (100, 40), c at (30, 100), with a 20×10 box each.
	function placed() {
		const { document: start, a, b, c, d } = stack();
		const at: Record<string, [number, number]> = {
			[a.id]: [0, 0],
			[b.id]: [100, 40],
			[c.id]: [30, 100],
		};
		const document = {
			...start,
			layers: start.layers.map((layer) =>
				at[layer.id]
					? {
							...layer,
							transform: {
								...identityTransform,
								x: at[layer.id][0],
								y: at[layer.id][1],
							},
						}
					: layer,
			),
		};
		return { document, a, b, c, d };
	}
	const position = (document: EditorDocument, id: string) => {
		const { x, y } = document.layers.find((layer) => layer.id === id)
			?.transform ?? { x: Number.NaN, y: Number.NaN };
		return [x, y];
	};

	test("aligns each edge and center of the layers' bounds together", () => {
		const { document: start, a, b, c } = placed();
		const ids = [a.id, b.id, c.id];
		const xs = (alignment: "left" | "center" | "right") => {
			const next = alignLayers(start, ids, alignment, boxOf);
			return ids.map((id) => position(next, id)[0]);
		};
		const ys = (alignment: "top" | "middle" | "bottom") => {
			const next = alignLayers(start, ids, alignment, boxOf);
			return ids.map((id) => position(next, id)[1]);
		};
		assert.deepEqual(xs("left"), [0, 0, 0]);
		assert.deepEqual(xs("center"), [50, 50, 50]);
		assert.deepEqual(xs("right"), [100, 100, 100]);
		assert.deepEqual(ys("top"), [0, 0, 0]);
		assert.deepEqual(ys("middle"), [50, 50, 50]);
		assert.deepEqual(ys("bottom"), [100, 100, 100]);
		const left = alignLayers(start, ids, "left", boxOf);
		assert.deepEqual(position(left, b.id), [0, 40]);
	});

	test("measures a rotated layer by its rotated bounds", () => {
		const { document: placedDocument, a, b } = placed();
		const start = {
			...placedDocument,
			layers: placedDocument.layers.map((layer) =>
				layer.id === b.id
					? {
							...layer,
							transform: { ...layer.transform, rotation: Math.PI / 2 },
						}
					: layer,
			),
		};
		const next = alignLayers(start, [a.id, b.id], "left", boxOf);
		// Turned a quarter, b is 10 wide and 20 tall.
		const [bx] = position(next, b.id);
		assert.ok(Math.abs(bx - -5) < 1e-9);
		assert.deepEqual(position(next, a.id), [0, 0]);
	});

	test("leaves locked layers alone", () => {
		const { document: placedDocument, a, b, c } = placed();
		const start = setLayerFlag(placedDocument, a.id, "locked", true);
		const next = alignLayers(start, [a.id, b.id, c.id], "left", boxOf);
		assert.deepEqual(position(next, a.id), [0, 0]);
		assert.deepEqual(position(next, b.id), [30, 40]);
		assert.deepEqual(position(next, c.id), [30, 100]);
		assert.equal(
			distributeLayers(start, [a.id, b.id, c.id], "vertical", boxOf),
			start,
		);
	});

	test("distributes the middle layers between the first and last by center", () => {
		const { document: start, a, b, c } = placed();
		const ids = [a.id, b.id, c.id];
		const across = distributeLayers(start, ids, "horizontal", boxOf);
		assert.deepEqual(position(across, a.id), [0, 0]);
		assert.deepEqual(position(across, c.id), [50, 100]);
		assert.deepEqual(position(across, b.id), [100, 40]);
		const down = distributeLayers(start, ids, "vertical", boxOf);
		assert.deepEqual(position(down, b.id), [100, 50]);
		assert.deepEqual(position(down, c.id), [30, 100]);
	});

	test("spaces overlapping layers with a negative gap", () => {
		const { document: start, a, b, c } = placed();
		const wide = (layer: Layer) =>
			layer.id === c.id ? { halfWidth: 60, halfHeight: 5 } : box;
		const next = distributeLayers(
			start,
			[a.id, b.id, c.id],
			"horizontal",
			wide,
		);
		// Bounds span -10..110 holding 20 + 120 + 20, so each gap is -20.
		assert.deepEqual(position(next, c.id), [50, 100]);
	});

	test("returns the same document when nothing moves", () => {
		const { document: start, a, b, c } = placed();
		const left = alignLayers(start, [a.id, b.id, c.id], "left", boxOf);
		assert.equal(alignLayers(left, [a.id, b.id, c.id], "left", boxOf), left);
		const spaced = distributeLayers(
			start,
			[a.id, b.id, c.id],
			"horizontal",
			boxOf,
		);
		assert.equal(
			distributeLayers(spaced, [a.id, b.id, c.id], "horizontal", boxOf),
			spaced,
		);
		assert.equal(alignLayers(start, [a.id], "left", boxOf), start);
		assert.equal(
			distributeLayers(start, [a.id, b.id], "vertical", boxOf),
			start,
		);
	});
});
