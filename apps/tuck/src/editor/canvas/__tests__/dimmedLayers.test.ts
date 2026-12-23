import { describe, expect, test } from "@jest/globals";
import { createImageLayer } from "../../layers/image/image";
import type { Layer } from "../../layers/layer";
import { createRedactionBox } from "../../layers/redaction/redaction";
import { createShapeLayer } from "../../layers/shape/shape";
import { createSpotlightLayer } from "../../layers/spotlight/spotlight";
import { dimmedLayerIds } from "../dimmedLayers";

const canvas = { width: 400, height: 300 };
const area = { x: 10, y: 10, width: 50, height: 50 };
const photo = (id: string) => ({
	...createImageLayer(canvas, id, 100, 100, true),
	id,
});
const shape = (id: string) => ({
	...createShapeLayer(
		"rectangle",
		{ x: 50, y: 50, width: 40, height: 40, rotation: 0 },
		{ color: "#FF0000", strokeWidth: 4 },
	),
	id,
});
const drawing: Layer = {
	type: "drawing",
	id: "drawing",
	strokes: [
		{ type: "pen", color: "#000000", width: 4, points: [0, 0, 10, 10] },
	],
	transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
	hidden: false,
	locked: false,
};
const redaction = {
	...createRedactionBox(area, { type: "solid", color: "#000000" }),
	id: "redaction",
};
const spotlight = { ...createSpotlightLayer(area), id: "spotlight" };

const layers: Layer[] = [
	shape("below"),
	photo("cropped"),
	redaction,
	photo("sticker"),
	{ ...shape("hidden"), hidden: true },
	{ ...shape("locked"), locked: true },
	spotlight,
	drawing,
];
const ids = (dimmed: ReadonlySet<string>) => [...dimmed].sort();

describe("dimmedLayerIds while a photo is cropped", () => {
	test("dims every visible layer above it but redactions", () => {
		expect(
			ids(dimmedLayerIds(layers, { type: "imageCrop", layerId: "cropped" })),
		).toEqual(["drawing", "locked", "spotlight", "sticker"]);
	});

	test("dims nothing for a layer that isn't there", () => {
		expect(
			ids(dimmedLayerIds(layers, { type: "imageCrop", layerId: "gone" })),
		).toEqual([]);
	});
});

describe("dimmedLayerIds while erasing", () => {
	test("dims every drawing and shape but the one erased", () => {
		expect(
			ids(dimmedLayerIds(layers, { type: "eraser", layerId: "below" })),
		).toEqual(["drawing", "locked"]);
	});

	test("dims nothing without a layer to erase in, or another tool", () => {
		expect(ids(dimmedLayerIds(layers, null))).toEqual([]);
	});
});
