import { describe, expect, test } from "@jest/globals";
import {
	createImageLayer,
	createStickerLayer,
} from "../../../layers/image/image";
import { createShapeLayer } from "../../../layers/shape/shape";
import { photoToCrop } from "../cropTarget";

const CANVAS = { width: 400, height: 300 };
const photo = createImageLayer(CANVAS, "file:///photo.jpg", 200, 100, true);
const other = createImageLayer(CANVAS, "file:///other.jpg", 200, 100, true);
const sticker = createStickerLayer(
	CANVAS,
	"file:///sticker.png",
	100,
	100,
	false,
);
const shape = createShapeLayer(
	"rectangle",
	{ x: 100, y: 100, rotation: 0, width: 80, height: 60 },
	{ color: "#FF3B30", strokeWidth: 4, fill: "solid" },
);

describe("photoToCrop", () => {
	test("is the one selected photo", () => {
		expect(photoToCrop([photo])).toBe(photo);
	});

	test.each([
		["nothing selected", []],
		["a locked photo", [{ ...photo, locked: true }]],
		["a hidden photo", [{ ...photo, hidden: true }]],
		["a sticker", [sticker]],
		["a shape", [shape]],
		["two photos", [photo, other]],
	])("is none with %s, so the canvas is cropped", (_, selected) => {
		expect(photoToCrop(selected)).toBeNull();
	});
});
