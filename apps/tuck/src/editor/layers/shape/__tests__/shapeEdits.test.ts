/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	createBlankDocument,
	type EditorDocument,
} from "../../../document/document";
import { resizeLayerBox, transformLayerAbout } from "../../layer";
import {
	type BoxShape,
	calloutTail,
	createShapeLayer,
	defaultCalloutTail,
	SHAPE_SIZES,
	type ShapeLayer,
} from "../shape";
import {
	addShape,
	setPhotoSlot,
	setShapePhotoSlot,
	setShapeSize,
	setShapeStyle,
} from "../shapeEdits";

const blank = () => createBlankDocument(400, 300, "#ffffff");
const style = { color: "#0000ff", strokeWidth: 4 };
const place = { x: 200, y: 150, rotation: 0, width: 100, height: 60 };

const top = <T>(document: EditorDocument) => document.layers.at(-1) as T;

describe("addShape", () => {
	test("puts the shape on top", () => {
		const shape = top<ShapeLayer>(addShape(blank(), "ellipse", place, style));
		assert.equal(shape.shape, "ellipse");
		assert.equal(shape.color, "#0000ff");
	});

	test("needs both sides for a box, and a length for a line", () => {
		const document = blank();
		assert.equal(
			addShape(document, "rectangle", { ...place, height: 0 }, style),
			document,
		);
		assert.equal(
			addShape(document, "arrow", { ...place, width: 0 }, style),
			document,
		);
		assert.equal(
			addShape(document, "line", { ...place, height: 0 }, style).layers.length,
			1,
		);
	});
});

describe("a new callout's tail", () => {
	// A callout `width` by `height` on a square canvas `side` px wide.
	const drawn = (side: number, width: number, height: number) =>
		top<BoxShape>(
			addShape(
				createBlankDocument(side, side, "#ffffff"),
				"callout",
				{ x: side / 2, y: side / 2, rotation: 0, width, height },
				style,
			),
		);
	const shared = (side: number, width: number, height: number) => {
		const layer = drawn(side, width * side, height * side);
		const tail = calloutTail(layer.width / 2, layer.height / 2, layer);
		return { x: tail.x / side, y: tail.y / side };
	};

	for (const [name, width, height] of [
		["a tiny", 0.03, 0.02],
		["a quarter-canvas", 0.25, 0.15],
		["a huge", 0.9, 0.8],
	] as const) {
		test(`is in proportion to the canvas for ${name} callout`, () => {
			const small = shared(1080, width, height);
			const large = shared(4000, width, height);
			assert.ok(Math.abs(large.x - small.x) < 1e-5);
			assert.ok(Math.abs(large.y - small.y) < 1e-5);
		});
	}

	test("isn't saved on a canvas of the reference size or smaller", () => {
		for (const [width, height] of [
			[400, 300],
			[1080, 1080],
			[1440, 1080],
			[1080, 4000],
		]) {
			const document = createBlankDocument(width, height, "#ffffff");
			const layer = top<BoxShape>(addShape(document, "callout", place, style));
			assert.equal("tail" in layer, false);
			assert.deepEqual(
				calloutTail(layer.width / 2, layer.height / 2, layer),
				defaultCalloutTail(layer.width / 2, layer.height / 2),
			);
		}
	});

	test("is the style's own when it has one", () => {
		const document = createBlankDocument(4000, 4000, "#ffffff");
		const tail = { x: 12, y: 90 };
		const layer = top<BoxShape>(
			addShape(document, "callout", place, { ...style, tail }),
		);
		assert.deepEqual(layer.tail, tail);
	});

	test("isn't given to other shapes", () => {
		const document = createBlankDocument(4000, 4000, "#ffffff");
		const layer = top<BoxShape>(addShape(document, "rectangle", place, style));
		assert.equal("tail" in layer, false);
	});

	test("stays in proportion when the callout is resized or scaled", () => {
		const layer = drawn(4000, 1000, 600);
		assert.ok(layer.tail);
		const resized = resizeLayerBox(layer, layer.transform, 2000, 1200);
		assert.deepEqual((resized as BoxShape).tail, {
			x: layer.tail.x * 2,
			y: layer.tail.y * 2,
		});
		const scaled = transformLayerAbout(layer, {
			pivot: { x: 0, y: 0 },
			dx: 0,
			dy: 0,
			scale: 0.5,
			rotation: 0,
		});
		assert.deepEqual((scaled as BoxShape).tail, {
			x: layer.tail.x / 2,
			y: layer.tail.y / 2,
		});
	});
});

describe("setShapeStyle", () => {
	test("restyles the shape, and leaves the document be when it's the same", () => {
		const document = addShape(blank(), "rectangle", place, style);
		const { id } = top<ShapeLayer>(document);
		const next = setShapeStyle(document, id, { color: "#00ff00" });
		assert.equal(top<ShapeLayer>(next).color, "#00ff00");
		assert.equal(setShapeStyle(next, id, { color: "#00ff00" }), next);
		assert.equal(
			setShapeStyle(document, "gone", { color: "#00ff00" }),
			document,
		);
	});

	test("supports continuous strokeWidth, fillMode, fill, and cornerRadius edits", () => {
		const document = addShape(blank(), "rectangle", place, style);
		const { id } = top<ShapeLayer>(document);
		const styled = setShapeStyle(document, id, {
			strokeWidth: 7.5,
			fillMode: "tinted",
			fill: "#FFFFFF",
			cornerRadius: 18,
		});
		const shape = top<ShapeLayer>(styled);
		assert.equal(shape.strokeWidth, 7.5);
		assert.equal(shape.shape === "rectangle" && shape.fillMode, "tinted");
		assert.equal(shape.shape === "rectangle" && shape.fill, "#FFFFFF");
		assert.equal(shape.shape === "rectangle" && shape.cornerRadius, 18);

		// Quick-pick setShapeSize keeps multi-select compatibility and preserves fill/radius.
		const sized = setShapeSize(styled, id, 3);
		const afterSize = top<ShapeLayer>(sized);
		assert.equal(afterSize.strokeWidth, SHAPE_SIZES[3] * 300);
		assert.equal(
			afterSize.shape === "rectangle" && afterSize.fillMode,
			"tinted",
		);
		assert.equal(afterSize.shape === "rectangle" && afterSize.cornerRadius, 18);
	});
});

describe("photo slot edits", () => {
	test("setPhotoSlot turns rectangles on and off, dropping labels, and ignores other shapes", () => {
		const labeled = createShapeLayer("rectangle", place, {
			...style,
			label: "Caption",
			labelStyle: { font: "serif", color: "#ffffff" },
		});
		const slot = setPhotoSlot(labeled, true) as BoxShape;
		assert.equal(slot.photoSlot, true);
		assert.equal("label" in slot, false);
		assert.equal("labelStyle" in slot, false);
		assert.equal(setPhotoSlot(slot, true), slot);

		const off = setPhotoSlot(slot, false);
		assert.equal("photoSlot" in off, false);
		assert.equal(setPhotoSlot(off, false), off);

		const ellipse = createShapeLayer("ellipse", place, style);
		assert.equal(setPhotoSlot(ellipse, true), ellipse);
		const arrow = createShapeLayer("arrow", { ...place, height: 0 }, style);
		assert.equal(setPhotoSlot(arrow, true), arrow);
		assert.equal(setPhotoSlot(arrow, false), arrow);
	});

	test("setShapePhotoSlot toggles a rectangle in the document", () => {
		const document = addShape(blank(), "rectangle", place, {
			...style,
			label: "Caption",
		});
		const shape = top<ShapeLayer>(document);
		const next = setShapePhotoSlot(document, shape.id, true);
		const slot = top<ShapeLayer>(next) as BoxShape;
		assert.equal(slot.photoSlot, true);
		assert.equal("label" in slot, false);
		assert.equal(setShapePhotoSlot(next, shape.id, true), next);

		const back = setShapePhotoSlot(next, shape.id, false);
		assert.equal("photoSlot" in top<ShapeLayer>(back), false);
		assert.equal(setShapePhotoSlot(document, "gone", true), document);

		const ellipseDoc = addShape(blank(), "ellipse", place, style);
		const ellipse = top<ShapeLayer>(ellipseDoc);
		assert.equal(setShapePhotoSlot(ellipseDoc, ellipse.id, true), ellipseDoc);
	});
});
