/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { duplicateLayer } from "../../layer";
import {
	clampedCornerRadius,
	convertShape,
	createShapeLayer,
	isShapeLayer,
	restyleShape,
	seedFromId,
	shapeFillColor,
	shapeFillMode,
	shapeRoughSeed,
	shapeStrokeStyle,
} from "../shape";

const style = { color: "#FF3B30", strokeWidth: 12 };
const rectangle = () =>
	createShapeLayer(
		"rectangle",
		{ x: 500, y: 300, rotation: 0, width: 200, height: 100 },
		style,
	);
const arrow = () =>
	createShapeLayer(
		"arrow",
		{ x: 500, y: 300, rotation: Math.PI / 4, width: 400, height: 0 },
		style,
	);

describe("createShapeLayer", () => {
	test("places a box shape at its center, upright, at its size", () => {
		const shape = rectangle();
		assert.equal(shape.type, "shape");
		assert.equal(shape.shape, "rectangle");
		assert.deepEqual(shape.transform, {
			x: 500,
			y: 300,
			scaleX: 1,
			scaleY: 1,
			rotation: 0,
		});
		assert.equal(shape.shape === "rectangle" && shape.width, 200);
		assert.equal(shape.shape === "rectangle" && shape.height, 100);
		assert.equal(shape.color, "#FF3B30");
		assert.equal(shape.strokeWidth, 12);
	});

	test("turns a line to its angle, and takes its width as its length", () => {
		const shape = arrow();
		assert.equal(shape.transform.rotation, Math.PI / 4);
		assert.equal(shape.shape === "arrow" && shape.length, 400);
		assert.equal("width" in shape, false);
	});
});

describe("restyleShape", () => {
	test("changes the color, thickness, or kind within its geometry", () => {
		const shape = rectangle();
		const restyled = restyleShape(shape, {
			shape: "ellipse",
			color: "#FFFFFF",
			strokeWidth: 4,
		});
		assert.deepEqual(restyled, {
			...shape,
			shape: "ellipse",
			color: "#FFFFFF",
			strokeWidth: 4,
		});
		assert.equal(restyleShape(arrow(), { shape: "line" }).shape, "line");
	});

	test("keeps a box a box and a line a line", () => {
		const box = rectangle();
		assert.equal(restyleShape(box, { shape: "arrow" }), box);
		const line = arrow();
		assert.equal(
			restyleShape(line, { shape: "ellipse", color: "#FFFFFF" }).shape,
			"arrow",
		);
	});

	test("returns the same layer when nothing changes", () => {
		const shape = rectangle();
		assert.equal(restyleShape(shape, {}), shape);
		assert.equal(restyleShape(shape, { ...style, shape: "rectangle" }), shape);
	});
});

describe("convertShape", () => {
	test("delegates to restyleShape within the same geometry family", () => {
		const box = rectangle();
		const converted = convertShape(box, { shape: "ellipse", color: "#0A84FF" });
		assert.equal(converted.shape, "ellipse");
		assert.equal(converted.color, "#0A84FF");
		assert.equal("width" in converted && converted.width, 200);

		const line = arrow();
		const convertedLine = convertShape(line, { shape: "line", strokeWidth: 8 });
		assert.equal(convertedLine.shape, "line");
		assert.equal(convertedLine.strokeWidth, 8);
		assert.equal("length" in convertedLine && convertedLine.length, 400);
	});

	test("converts BoxShape to LineShape, preserving base fields", () => {
		const box = rectangle();
		const converted = convertShape(box, { shape: "arrow", color: "#FFD60A" });
		assert.equal(converted.shape, "arrow");
		assert.equal(converted.color, "#FFD60A");
		assert.equal(converted.strokeWidth, box.strokeWidth);
		assert.equal(converted.id, box.id);
		assert.deepEqual(converted.transform, box.transform);
		assert.equal(converted.hidden, box.hidden);
		assert.equal(converted.locked, box.locked);
		assert.equal("length" in converted && converted.length, 200);
		assert.equal("width" in converted, false);
	});

	test("converts LineShape to BoxShape, preserving base fields", () => {
		const line = arrow();
		const converted = convertShape(line, { shape: "rectangle" });
		assert.equal(converted.shape, "rectangle");
		assert.equal(converted.color, line.color);
		assert.equal(converted.id, line.id);
		assert.deepEqual(converted.transform, line.transform);
		assert.equal("width" in converted && converted.width, 400);
		assert.equal(
			"height" in converted && converted.height,
			Math.round(400 * 0.65),
		);
		assert.equal("length" in converted, false);
	});

	test("carries fillMode, fill, cornerRadius, and opacity across conversions", () => {
		const line = { ...arrow(), opacity: 0.5 };
		const toBox = convertShape(line, {
			shape: "rectangle",
			fillMode: "tinted",
			fill: "#FFFFFF",
			cornerRadius: 16,
		});
		assert.equal(toBox.shape, "rectangle");
		assert.equal(toBox.opacity, 0.5);
		assert.equal("fillMode" in toBox && toBox.fillMode, "tinted");
		assert.equal("fill" in toBox && toBox.fill, "#FFFFFF");
		assert.equal("cornerRadius" in toBox && toBox.cornerRadius, 16);

		const backToLine = convertShape(toBox, { shape: "line" });
		assert.equal(backToLine.shape, "line");
		assert.equal(backToLine.opacity, 0.5);
		assert.equal("fillMode" in backToLine, false);
		assert.equal("fill" in backToLine, false);
		assert.equal("cornerRadius" in backToLine, false);
	});
});

describe("fill modes, corner radius, and validation", () => {
	test("creates hollow shapes without extra keys and filled/rounded boxes cleanly", () => {
		const hollow = rectangle();
		assert.equal("fill" in hollow, false);
		assert.equal("fillMode" in hollow, false);
		assert.equal("cornerRadius" in hollow, false);
		assert.equal(shapeFillMode(hollow), "outline");
		assert.equal(shapeFillColor(hollow), null);

		const filled = createShapeLayer(
			"rectangle",
			{ x: 0, y: 0, rotation: 0, width: 200, height: 100 },
			{
				color: "#000000",
				strokeWidth: 8,
				fillMode: "filled",
				fill: "#FFFFFF",
				cornerRadius: 20,
			},
		);
		assert.equal(shapeFillMode(filled), "filled");
		assert.equal(shapeFillColor(filled), "#FFFFFF");
		assert.equal("cornerRadius" in filled && filled.cornerRadius, 20);

		const matchStroke = createShapeLayer(
			"ellipse",
			{ x: 0, y: 0, rotation: 0, width: 100, height: 100 },
			{ color: "#0A84FF", strokeWidth: 6, fillMode: "tinted" },
		);
		assert.equal(shapeFillMode(matchStroke), "tinted");
		assert.equal(shapeFillColor(matchStroke), "#0A84FF");
		assert.equal("fill" in matchStroke, false);
	});

	test("restyleShape updates fillMode, fill, cornerRadius, and clears defaults", () => {
		const box = rectangle();
		const filled = restyleShape(box, {
			fillMode: "filled",
			fill: "#FFFFFF",
			cornerRadius: 24,
		});
		assert.equal(shapeFillMode(filled), "filled");
		assert.equal(shapeFillColor(filled), "#FFFFFF");
		assert.equal("cornerRadius" in filled && filled.cornerRadius, 24);

		// Clearing explicit fill falls back to stroke color.
		const matched = restyleShape(filled, { fill: null });
		assert.equal("fill" in matched, false);
		assert.equal(shapeFillColor(matched), matched.color);

		// Returning to outline and 0 radius omits optional fields.
		const reset = restyleShape(filled, {
			fillMode: "outline",
			cornerRadius: 0,
		});
		assert.equal("fill" in reset, false);
		assert.equal("fillMode" in reset, false);
		assert.equal("cornerRadius" in reset, false);
		assert.equal(restyleShape(reset, { fillMode: "outline" }), reset);
	});

	test("clamps cornerRadius to half the shorter box side", () => {
		assert.equal(clampedCornerRadius(100, 50, 20), 20);
		assert.equal(clampedCornerRadius(100, 50, 80), 50);
		assert.equal(clampedCornerRadius(100, 50, -5), 0);
		assert.equal(clampedCornerRadius(100, 50, 0), 0);
	});

	test("isShapeLayer accepts legacy and styled shapes and rejects invalid fields", () => {
		const legacyBox = rectangle();
		assert.equal(isShapeLayer(legacyBox), true);
		assert.equal(isShapeLayer(arrow()), true);
		assert.equal(
			isShapeLayer({
				...legacyBox,
				fillMode: "tinted",
				fill: "#FFFFFF",
				cornerRadius: 12,
			}),
			true,
		);
		assert.equal(
			isShapeLayer({ ...legacyBox, fillMode: "filled", fill: null }),
			true,
		);
		assert.equal(isShapeLayer({ ...legacyBox, fillMode: "gradient" }), false);
		assert.equal(isShapeLayer({ ...legacyBox, fill: 123 }), false);
		assert.equal(isShapeLayer({ ...legacyBox, cornerRadius: -1 }), false);
		assert.equal(
			isShapeLayer({ ...legacyBox, cornerRadius: Number.NaN }),
			false,
		);
		// Lines reject box-only fields.
		assert.equal(isShapeLayer({ ...arrow(), fillMode: "filled" }), false);
		assert.equal(isShapeLayer({ ...arrow(), cornerRadius: 8 }), false);
	});

	test("strokeStyle and roughSeed default cleanly, persist across edits, and validate", () => {
		const solid = rectangle();
		assert.equal("strokeStyle" in solid, false);
		assert.equal("roughSeed" in solid, false);
		assert.equal(shapeStrokeStyle(solid), "solid");
		assert.equal(shapeRoughSeed(solid), seedFromId(solid.id));

		const dashed = createShapeLayer(
			"arrow",
			{ x: 0, y: 0, rotation: 0, width: 200, height: 0 },
			{ color: "#18191A", strokeWidth: 8, strokeStyle: "dashed" },
		);
		assert.equal(dashed.strokeStyle, "dashed");
		assert.equal("roughSeed" in dashed, false);
		assert.equal(isShapeLayer(dashed), true);

		const rough = createShapeLayer(
			"rectangle",
			{ x: 0, y: 0, rotation: 0, width: 160, height: 90 },
			{
				color: "#FF3B30",
				strokeWidth: 10,
				strokeStyle: "rough",
				roughSeed: 123456,
			},
		);
		assert.equal(rough.strokeStyle, "rough");
		assert.equal(rough.roughSeed, 123456);
		assert.equal(shapeRoughSeed(rough), 123456);

		// Preserved across restyle, geometry conversion, and duplication.
		const recolored = restyleShape(rough, { color: "#0A84FF" });
		assert.equal(recolored.strokeStyle, "rough");
		assert.equal(recolored.roughSeed, 123456);

		const asLine = convertShape(rough, { shape: "line" });
		assert.equal(asLine.strokeStyle, "rough");
		assert.equal(asLine.roughSeed, 123456);

		const copy = duplicateLayer(rough);
		assert.equal(copy.strokeStyle, "rough");
		assert.equal(copy.roughSeed, 123456);

		// Switching solid -> rough assigns a deterministic seed from layer.id.
		const madeRough = restyleShape(solid, { strokeStyle: "rough" });
		assert.equal(madeRough.strokeStyle, "rough");
		assert.equal(madeRough.roughSeed, seedFromId(solid.id));

		// Returning to solid omits both strokeStyle and roughSeed.
		const backSolid = restyleShape(madeRough, { strokeStyle: "solid" });
		assert.equal("strokeStyle" in backSolid, false);
		assert.equal("roughSeed" in backSolid, false);
		assert.equal(restyleShape(backSolid, { strokeStyle: "solid" }), backSolid);

		// Validation accepts valid values and rejects invalid ones.
		for (const strokeStyle of ["solid", "dashed", "dotted", "rough"] as const) {
			assert.equal(isShapeLayer({ ...solid, strokeStyle }), true);
			assert.equal(isShapeLayer({ ...arrow(), strokeStyle }), true);
		}
		assert.equal(isShapeLayer({ ...solid, strokeStyle: "wavy" }), false);
		assert.equal(isShapeLayer({ ...arrow(), strokeStyle: 42 }), false);
		assert.equal(isShapeLayer({ ...solid, roughSeed: 0 }), false);
		assert.equal(isShapeLayer({ ...solid, roughSeed: -5 }), false);
		assert.equal(isShapeLayer({ ...solid, roughSeed: 1.5 }), false);
		assert.equal(isShapeLayer({ ...solid, roughSeed: Number.NaN }), false);
		assert.equal(isShapeLayer({ ...solid, roughSeed: "123" }), false);
	});
});
