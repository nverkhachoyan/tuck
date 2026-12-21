/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	createBlankDocument,
	type EditorDocument,
} from "../../../document/document";
import {
	type BoxShape,
	createShapeLayer,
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
