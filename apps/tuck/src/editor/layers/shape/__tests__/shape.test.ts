/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	duplicateLayer,
	resizeLayerBox,
	transformLayerAbout,
} from "../../layer";
import { crispShadow, softShadow } from "../../shadow";
import {
	type BoxShape,
	badgeTextColor,
	calloutTail,
	clampedCornerRadius,
	createShapeLayer,
	DEFAULT_SHAPE_LABEL_ALIGN,
	DEFAULT_SHAPE_LABEL_FONT,
	defaultCalloutTail,
	formatBadgeSequenceValue,
	incrementBadgeText,
	isLegacyStraightLine,
	isPhotoSlot,
	isShapeLayer,
	type LineShape,
	lineBend,
	lineEndTip,
	lineRouting,
	lineStartTip,
	MAX_SHAPE_SHADOW_SCALE,
	MIN_SHAPE_SHADOW_SCALE,
	nextBadgeText,
	parseBadgeSequenceValue,
	seedFromId,
	shapeBadgeSequence,
	shapeBadgeText,
	shapeFillColor,
	shapeFillMode,
	shapeHasLabel,
	shapeInnerRatio,
	shapeKinds,
	shapeLabelAlign,
	shapeLabelColor,
	shapeLabelFont,
	shapeLabelFontSize,
	shapePoints,
	shapeRoughSeed,
	shapeShadowScale,
	shapeShadowScaleForBox,
	shapeShadowScaleForLine,
	shapeSides,
	shapeStrokeStyle,
	supportsCornerRadius,
	supportsShapeLabel,
} from "../shape";
import { convertShape, restyleShape } from "../shapeEdits";
import { shapeBox } from "../shapeGeometry";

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

	test("keeps a custom name and blend mode, whichever shape is picked", () => {
		for (const source of [rectangle(), arrow()]) {
			const named = { ...source, name: "My box", blend: "multiply" as const };
			for (const kind of shapeKinds) {
				const converted = convertShape(named, { shape: kind });
				const back = convertShape(converted, { shape: source.shape });
				for (const layer of [converted, back]) {
					const change = `${source.shape} to ${kind}`;
					assert.equal(layer.name, "My box", change);
					assert.equal(layer.blend, "multiply", change);
				}
			}
		}
	});

	test("adds no name or blend keys to a shape without them", () => {
		for (const source of [rectangle(), arrow()]) {
			for (const kind of shapeKinds) {
				const converted = convertShape(source, { shape: kind });
				const change = `${source.shape} to ${kind}`;
				assert.equal("name" in converted, false, change);
				assert.equal("blend" in converted, false, change);
			}
		}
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

	test("triangle, diamond, polygon, and star normalize parametric fields and validate", () => {
		for (const kind of ["triangle", "diamond", "polygon", "star"] as const) {
			assert.equal(supportsCornerRadius(kind), true);
			const created = createShapeLayer(
				kind,
				{ x: 0, y: 0, rotation: 0, width: 160, height: 160 },
				{ color: "#FF3B30", strokeWidth: 8, cornerRadius: 12 },
			);
			assert.equal(created.shape, kind);
			assert.equal(isShapeLayer(created), true);
			assert.equal("cornerRadius" in created && created.cornerRadius, 12);
			assert.equal("sides" in created, false);
			assert.equal("points" in created, false);
			assert.equal("innerRatio" in created, false);
		}
		assert.equal(supportsCornerRadius("ellipse"), false);
		assert.equal(supportsCornerRadius("line"), false);
		assert.equal(supportsCornerRadius("arrow"), false);

		// Polygon custom sides persist; default 6 is omitted.
		const octagon = createShapeLayer(
			"polygon",
			{ x: 0, y: 0, rotation: 0, width: 200, height: 200 },
			{ color: "#0A84FF", strokeWidth: 10, sides: 8 },
		);
		assert.equal(octagon.shape === "polygon" && octagon.sides, 8);
		assert.equal(shapeSides(octagon.shape === "polygon" ? octagon : null), 8);
		assert.equal(isShapeLayer(octagon), true);

		const defaultHex = restyleShape(octagon, { sides: 6 });
		assert.equal("sides" in defaultHex, false);
		assert.equal(
			shapeSides(defaultHex.shape === "polygon" ? defaultHex : null),
			6,
		);

		// Star custom points and innerRatio persist; defaults (5, 0.45) are omitted.
		const burst = createShapeLayer(
			"star",
			{ x: 0, y: 0, rotation: 0, width: 200, height: 200 },
			{
				color: "#FFD60A",
				strokeWidth: 8,
				fillMode: "tinted",
				points: 7,
				innerRatio: 0.3,
			},
		);
		assert.equal(burst.shape === "star" && burst.points, 7);
		assert.equal(burst.shape === "star" && burst.innerRatio, 0.3);
		assert.equal(shapePoints(burst.shape === "star" ? burst : null), 7);
		assert.equal(shapeInnerRatio(burst.shape === "star" ? burst : null), 0.3);
		assert.equal(isShapeLayer(burst), true);

		// Switching star -> polygon drops points/innerRatio; switching to ellipse drops cornerRadius.
		const toPoly = restyleShape(burst, { shape: "polygon", sides: 5 });
		assert.equal(toPoly.shape, "polygon");
		assert.equal("sides" in toPoly && toPoly.sides, 5);
		assert.equal("points" in toPoly, false);
		assert.equal("innerRatio" in toPoly, false);

		const toEllipse = restyleShape(
			createShapeLayer(
				"triangle",
				{ x: 0, y: 0, rotation: 0, width: 100, height: 100 },
				{ color: "#FF3B30", strokeWidth: 8, cornerRadius: 16 },
			),
			{ shape: "ellipse" },
		);
		assert.equal("cornerRadius" in toEllipse, false);

		// Converting line -> star carries parametric fields cleanly.
		const fromLine = convertShape(arrow(), {
			shape: "star",
			points: 8,
			innerRatio: 0.6,
		});
		assert.equal(fromLine.shape, "star");
		assert.equal("points" in fromLine && fromLine.points, 8);
		assert.equal("innerRatio" in fromLine && fromLine.innerRatio, 0.6);

		// Validation rejects out-of-range / non-integer / line-attached parametric fields.
		assert.equal(isShapeLayer({ ...octagon, sides: 2 }), false);
		assert.equal(isShapeLayer({ ...octagon, sides: 13 }), false);
		assert.equal(isShapeLayer({ ...octagon, sides: 5.5 }), false);
		assert.equal(isShapeLayer({ ...burst, points: 2 }), false);
		assert.equal(isShapeLayer({ ...burst, points: 13 }), false);
		assert.equal(isShapeLayer({ ...burst, points: 4.2 }), false);
		assert.equal(isShapeLayer({ ...burst, innerRatio: 0.1 }), false);
		assert.equal(isShapeLayer({ ...burst, innerRatio: 0.9 }), false);
		assert.equal(isShapeLayer({ ...burst, innerRatio: Number.NaN }), false);
		assert.equal(isShapeLayer({ ...arrow(), sides: 6 }), false);
		assert.equal(isShapeLayer({ ...arrow(), points: 5 }), false);
		assert.equal(isShapeLayer({ ...arrow(), innerRatio: 0.45 }), false);
	});

	test("line routing, bend, and independent tips normalize, omit legacy defaults, and validate", () => {
		const legacyLine = createShapeLayer(
			"line",
			{ x: 0, y: 0, rotation: 0, width: 200, height: 0 },
			{ color: "#18191A", strokeWidth: 8 },
		) as LineShape;
		const legacyArrow = arrow() as LineShape;

		assert.equal(isLegacyStraightLine(legacyLine.shape, legacyLine), true);
		assert.equal(isLegacyStraightLine(legacyArrow.shape, legacyArrow), true);
		assert.equal("startTip" in legacyLine, false);
		assert.equal("endTip" in legacyLine, false);
		assert.equal("routing" in legacyLine, false);
		assert.equal("bend" in legacyLine, false);
		assert.equal(lineStartTip(legacyLine), "none");
		assert.equal(lineEndTip("line", legacyLine), "none");
		assert.equal(lineEndTip("arrow", legacyArrow), "arrow");
		assert.equal(lineRouting(legacyArrow), "straight");
		assert.equal(lineBend(legacyArrow), 0);

		const curved = createShapeLayer(
			"arrow",
			{ x: 0, y: 0, rotation: 0, width: 300, height: 0 },
			{
				color: "#FF3B30",
				strokeWidth: 8,
				routing: "curved",
				bend: -60,
				startTip: "dot",
				endTip: "chevron",
			},
		) as LineShape;
		assert.equal(isLegacyStraightLine(curved.shape, curved), false);
		assert.equal(curved.routing, "curved");
		assert.equal(curved.bend, -60);
		assert.equal(curved.startTip, "dot");
		assert.equal(curved.endTip, "chevron");
		assert.equal(isShapeLayer(curved), true);

		// Creating a curved/elbow line without explicit bend seeds a non-zero default.
		const autoElbow = createShapeLayer(
			"arrow",
			{ x: 0, y: 0, rotation: 0, width: 250, height: 0 },
			{ color: "#FF3B30", strokeWidth: 8, routing: "elbow" },
		) as LineShape;
		assert.equal(autoElbow.routing, "elbow");
		assert.ok((autoElbow.bend ?? 0) < 0);
		assert.equal(isShapeLayer(autoElbow), true);

		// Resetting back to straight + default tips omits all optional fields.
		const reset = restyleShape(curved, {
			routing: "straight",
			startTip: "none",
			endTip: "arrow",
		});
		assert.equal("routing" in reset, false);
		assert.equal("bend" in reset, false);
		assert.equal("startTip" in reset, false);
		assert.equal("endTip" in reset, false);
		assert.equal(restyleShape(reset, { routing: "straight" }), reset);

		// Converting box -> line carries routing/tips cleanly.
		const fromBox = convertShape(rectangle(), {
			shape: "line",
			routing: "elbow",
			startTip: "bar",
			endTip: "bar",
		}) as LineShape;
		assert.equal(fromBox.shape, "line");
		assert.equal(fromBox.routing, "elbow");
		assert.equal(fromBox.startTip, "bar");
		assert.equal(fromBox.endTip, "bar");
		assert.ok((fromBox.bend ?? 0) < 0);

		// Validation accepts all 5 tips & 3 routings, rejects invalid values & box-attached line fields.
		for (const tip of ["none", "arrow", "chevron", "dot", "bar"] as const) {
			assert.equal(
				isShapeLayer({ ...legacyArrow, startTip: tip, endTip: tip }),
				true,
			);
		}
		for (const routing of ["straight", "curved", "elbow"] as const) {
			assert.equal(isShapeLayer({ ...legacyArrow, routing, bend: 45 }), true);
		}
		assert.equal(isShapeLayer({ ...legacyArrow, startTip: "diamond" }), false);
		assert.equal(isShapeLayer({ ...legacyArrow, endTip: "star" }), false);
		assert.equal(isShapeLayer({ ...legacyArrow, routing: "bezier" }), false);
		assert.equal(isShapeLayer({ ...legacyArrow, bend: Number.NaN }), false);
		assert.equal(isShapeLayer({ ...legacyArrow, bend: Infinity }), false);
		assert.equal(isShapeLayer({ ...rectangle(), routing: "curved" }), false);
		assert.equal(isShapeLayer({ ...rectangle(), bend: 20 }), false);
		assert.equal(isShapeLayer({ ...rectangle(), startTip: "arrow" }), false);
		assert.equal(isShapeLayer({ ...rectangle(), endTip: "bar" }), false);
	});

	test("callout and step badge normalize fields, omit defaults, and validate", () => {
		assert.equal(supportsCornerRadius("callout"), true);
		assert.equal(supportsCornerRadius("badge"), false);

		const callout = createShapeLayer(
			"callout",
			{ x: 0, y: 0, rotation: 0, width: 240, height: 140 },
			{
				color: "#18191A",
				strokeWidth: 8,
				cornerRadius: 16,
				fillMode: "filled",
				fill: "#FFFFFF",
			},
		);
		assert.equal(callout.shape, "callout");
		assert.equal("tail" in callout, false);
		assert.deepEqual(
			calloutTail(120, 70, callout.shape === "callout" ? callout : null),
			defaultCalloutTail(120, 70),
		);
		assert.equal(isShapeLayer(callout), true);

		const movedTail = restyleShape(callout, {
			tail: { x: 185.126, y: -42.554 },
		});
		assert.deepEqual(movedTail.shape === "callout" && movedTail.tail, {
			x: 185.13,
			y: -42.55,
		});
		assert.equal(isShapeLayer(movedTail), true);
		// Unchanged tail returns the same object reference.
		assert.equal(
			restyleShape(movedTail, { tail: { x: 185.13, y: -42.55 } }),
			movedTail,
		);
		// Switching callout -> rectangle drops tail.
		const asRect = restyleShape(movedTail, { shape: "rectangle" });
		assert.equal("tail" in asRect, false);

		// Badge default ("1" / "numbers") omits badgeText & badgeSequence.
		const badge1 = createShapeLayer(
			"badge",
			{ x: 0, y: 0, rotation: 0, width: 64, height: 64 },
			{ color: "#FF3B30", strokeWidth: 8, fillMode: "filled", badgeText: "1" },
		);
		assert.equal(badge1.shape, "badge");
		assert.equal("badgeText" in badge1, false);
		assert.equal("badgeSequence" in badge1, false);
		assert.equal(shapeBadgeText(badge1.shape === "badge" ? badge1 : null), "1");
		assert.equal(
			shapeBadgeSequence(badge1.shape === "badge" ? badge1 : null),
			"numbers",
		);
		assert.equal(isShapeLayer(badge1), true);

		const badgeB = createShapeLayer(
			"badge",
			{ x: 0, y: 0, rotation: 0, width: 64, height: 64 },
			{
				color: "#0A84FF",
				strokeWidth: 8,
				fillMode: "filled",
				badgeSequence: "letters",
				badgeText: "B",
			},
		);
		assert.equal(badgeB.shape === "badge" && badgeB.badgeText, "B");
		assert.equal(badgeB.shape === "badge" && badgeB.badgeSequence, "letters");
		assert.equal(isShapeLayer(badgeB), true);

		// Switching badge -> ellipse strips badge fields.
		const asEllipse = restyleShape(badgeB, { shape: "ellipse" });
		assert.equal("badgeText" in asEllipse, false);
		assert.equal("badgeSequence" in asEllipse, false);

		// Validation rejects malformed tail / badge fields and line-attached fields.
		assert.equal(
			isShapeLayer({ ...callout, tail: { x: Number.NaN, y: 10 } }),
			false,
		);
		assert.equal(isShapeLayer({ ...callout, tail: "bottom" }), false);
		assert.equal(isShapeLayer({ ...badge1, badgeText: "1234567" }), false);
		assert.equal(isShapeLayer({ ...badge1, badgeText: 1 }), false);
		assert.equal(isShapeLayer({ ...badge1, badgeSequence: "roman" }), false);
		assert.equal(isShapeLayer({ ...arrow(), tail: { x: 10, y: 10 } }), false);
		assert.equal(isShapeLayer({ ...arrow(), badgeText: "1" }), false);
		assert.equal(isShapeLayer({ ...arrow(), badgeSequence: "letters" }), false);
	});

	test("badge sequence parsing, formatting, auto-increment, and auto-contrast", () => {
		assert.equal(parseBadgeSequenceValue("1", "numbers"), 1);
		assert.equal(parseBadgeSequenceValue("42", "numbers"), 42);
		assert.equal(parseBadgeSequenceValue("0", "numbers"), null);
		assert.equal(parseBadgeSequenceValue("A", "numbers"), null);
		assert.equal(parseBadgeSequenceValue("A", "letters"), 1);
		assert.equal(parseBadgeSequenceValue("z", "letters"), 26);
		assert.equal(parseBadgeSequenceValue("AA", "letters"), 27);
		assert.equal(parseBadgeSequenceValue("2", "letters"), null);

		assert.equal(formatBadgeSequenceValue(1, "numbers"), "1");
		assert.equal(formatBadgeSequenceValue(12, "numbers"), "12");
		assert.equal(formatBadgeSequenceValue(1, "letters"), "A");
		assert.equal(formatBadgeSequenceValue(26, "letters"), "Z");
		assert.equal(formatBadgeSequenceValue(27, "letters"), "AA");
		assert.equal(formatBadgeSequenceValue(28, "letters"), "AB");

		assert.equal(nextBadgeText([], "numbers"), "1");
		assert.equal(nextBadgeText([], "letters"), "A");
		const layers = [
			rectangle(),
			createShapeLayer(
				"badge",
				{ x: 0, y: 0, rotation: 0, width: 64, height: 64 },
				{ color: "#FF3B30", strokeWidth: 8, badgeText: "1" },
			),
			createShapeLayer(
				"badge",
				{ x: 0, y: 0, rotation: 0, width: 64, height: 64 },
				{ color: "#FF3B30", strokeWidth: 8, badgeText: "3" },
			),
			createShapeLayer(
				"badge",
				{ x: 0, y: 0, rotation: 0, width: 64, height: 64 },
				{
					color: "#0A84FF",
					strokeWidth: 8,
					badgeSequence: "letters",
					badgeText: "B",
				},
			),
		];
		assert.equal(nextBadgeText(layers, "numbers"), "4");
		assert.equal(nextBadgeText(layers, "letters"), "C");
		assert.equal(incrementBadgeText("5", "numbers"), "6");
		assert.equal(incrementBadgeText("Z", "letters"), "AA");
		assert.equal(incrementBadgeText("★", "numbers"), "★");

		// Auto-contrasting badge numerals: dark ink on yellow/white, white on red/blue/black.
		assert.equal(badgeTextColor("filled", "#FFD60A", null), "#18191A");
		assert.equal(badgeTextColor("filled", "#FFFFFF", null), "#18191A");
		assert.equal(badgeTextColor("filled", "#FF3B30", null), "#FFFFFF");
		assert.equal(badgeTextColor("filled", "#0A84FF", null), "#FFFFFF");
		assert.equal(badgeTextColor("filled", "#18191A", null), "#FFFFFF");
		assert.equal(badgeTextColor("filled", "#18191A", "#FFD60A"), "#18191A");
		assert.equal(badgeTextColor("outline", "#FF3B30", null), "#FF3B30");
		assert.equal(badgeTextColor("tinted", "#0A84FF", "#0A84FF"), "#0A84FF");
	});
});

describe("embedded shape labels", () => {
	test("defaults, WCAG auto-contrast, and badge exclusion", () => {
		const rect = rectangle();
		assert.equal(shapeHasLabel(rect), false);
		assert.equal(supportsShapeLabel("rectangle"), true);
		assert.equal(supportsShapeLabel("callout"), true);
		assert.equal(supportsShapeLabel("arrow"), true);
		assert.equal(supportsShapeLabel("badge"), false);
		assert.equal(shapeLabelFont(rect), DEFAULT_SHAPE_LABEL_FONT);
		assert.equal(shapeLabelAlign(rect), DEFAULT_SHAPE_LABEL_ALIGN);
		assert.equal(shapeLabelColor(rect), "#FF3B30");

		const filledRed = restyleShape(rect, {
			fillMode: "filled",
			label: "Alert",
		});
		assert.equal(shapeHasLabel(filledRed), true);
		assert.equal(filledRed.label, "Alert");
		assert.equal(filledRed.labelStyle, undefined);
		assert.equal(shapeLabelColor(filledRed), "#FFFFFF");

		const filledYellow = restyleShape(filledRed, { fill: "#FFD60A" });
		assert.equal(shapeLabelColor(filledYellow), "#18191A");

		const customColor = restyleShape(filledYellow, {
			labelStyle: {
				color: "#0A84FF",
				font: "serif",
				fontSize: 32,
				align: "left",
			},
		});
		assert.equal(shapeLabelColor(customColor), "#0A84FF");
		assert.equal(shapeLabelFont(customColor), "serif");
		assert.equal(shapeLabelFontSize(customColor), 32);
		assert.equal(shapeLabelAlign(customColor), "left");

		// Resetting color to null restores WCAG auto-contrast.
		const resetColor = restyleShape(customColor, {
			labelStyle: { color: null },
		});
		assert.equal(resetColor.labelStyle?.color, undefined);
		assert.equal(shapeLabelColor(resetColor), "#18191A");

		// Line/arrow auto-contrast matches its backdrop pill color.
		const yellowArrow = createShapeLayer(
			"arrow",
			{ x: 300, y: 300, rotation: 0, width: 320, height: 0 },
			{ color: "#FFD60A", strokeWidth: 8, label: "Next" },
		);
		assert.equal(shapeHasLabel(yellowArrow), true);
		assert.equal(shapeLabelColor(yellowArrow), "#18191A");
		assert.equal(
			shapeLabelColor(restyleShape(yellowArrow, { color: "#0A84FF" })),
			"#FFFFFF",
		);
	});

	test("preserves label and labelStyle across restyle, convert, resize, group transform, and duplicate", () => {
		const labeled = createShapeLayer(
			"callout",
			{ x: 400, y: 300, rotation: 0, width: 260, height: 140 },
			{
				color: "#18191A",
				fillMode: "filled",
				fill: "#FFFFFF",
				strokeWidth: 6,
				label: "Look here",
				labelStyle: {
					font: "marker",
					align: "left",
					fontSize: 24,
					color: "#FF3B30",
				},
			},
		);
		assert.equal(isShapeLayer(labeled), true);

		// Preserved across box restyle and box-to-line convert.
		const asDiamond = restyleShape(labeled, { shape: "diamond" });
		assert.equal(asDiamond.label, "Look here");
		assert.deepEqual(asDiamond.labelStyle, labeled.labelStyle);

		const asArrow = convertShape(labeled, {
			shape: "arrow",
			routing: "curved",
		});
		assert.equal(asArrow.shape, "arrow");
		assert.equal(asArrow.label, "Look here");
		assert.deepEqual(asArrow.labelStyle, labeled.labelStyle);

		// Converting to badge drops multiline label cleanly.
		const asBadge = restyleShape(labeled, { shape: "badge" });
		assert.equal(asBadge.label, undefined);
		assert.equal(asBadge.labelStyle, undefined);
		assert.equal(isShapeLayer(asBadge), true);

		// Preserved across resizeLayerBox, transformLayerAbout, and duplicateLayer.
		const resized = resizeLayerBox(labeled, labeled.transform, 340, 180);
		assert.ok(resized && resized.type === "shape");
		assert.equal(resized.label, "Look here");
		assert.deepEqual(resized.labelStyle, labeled.labelStyle);

		const transformed = transformLayerAbout(labeled, {
			pivot: { x: 0, y: 0 },
			dx: 50,
			dy: -20,
			scale: 1.5,
			rotation: 0.2,
		});
		assert.ok(transformed.type === "shape");
		assert.equal(transformed.label, "Look here");

		const copy = duplicateLayer(labeled);
		assert.equal(copy.label, "Look here");
		assert.deepEqual(copy.labelStyle, labeled.labelStyle);

		// Clearing label omits both label and labelStyle and is idempotent.
		const cleared = restyleShape(labeled, { label: "   " });
		assert.equal("label" in cleared, false);
		assert.equal("labelStyle" in cleared, false);
		assert.equal(
			restyleShape(cleared, { label: null, labelStyle: null }),
			cleared,
		);
	});

	test("isShapeLayer validates label and labelStyle and keeps legacy shapes valid", () => {
		const legacy = rectangle();
		assert.equal("label" in legacy, false);
		assert.equal(isShapeLayer(legacy), true);

		assert.equal(isShapeLayer({ ...legacy, label: "Valid" }), true);
		assert.equal(
			isShapeLayer({
				...legacy,
				label: "Styled",
				labelStyle: {
					font: "typewriter",
					color: "#FFFFFF",
					fontSize: 20,
					align: "right",
				},
			}),
			true,
		);
		assert.equal(isShapeLayer({ ...legacy, label: 42 }), false);
		assert.equal(
			isShapeLayer({
				...legacy,
				label: "Bad font",
				labelStyle: { font: "comic" },
			}),
			false,
		);
		assert.equal(
			isShapeLayer({
				...legacy,
				label: "Bad size",
				labelStyle: { fontSize: 0 },
			}),
			false,
		);
		assert.equal(
			isShapeLayer({
				...legacy,
				label: "Bad align",
				labelStyle: { align: "justify" },
			}),
			false,
		);
		assert.equal(
			isShapeLayer({
				...legacy,
				label: "Bad color",
				labelStyle: { color: "" },
			}),
			false,
		);

		const badge = createShapeLayer(
			"badge",
			{ x: 0, y: 0, rotation: 0, width: 64, height: 64 },
			{ color: "#FF3B30", strokeWidth: 6 },
		);
		assert.equal(isShapeLayer({ ...badge, label: "Nope" }), false);
		assert.equal(
			isShapeLayer({ ...badge, labelStyle: { font: "serif" } }),
			false,
		);
	});
});

describe("shape shadows", () => {
	test("omits shadow when absent/null and normalizes valid LayerShadow on boxes and lines", () => {
		const plain = rectangle();
		assert.equal("shadow" in plain, false);
		assert.equal(isShapeLayer(plain), true);

		const nullShadow = createShapeLayer(
			"rectangle",
			{ x: 100, y: 100, rotation: 0, width: 200, height: 120 },
			{ ...style, shadow: null },
		);
		assert.equal("shadow" in nullShadow, false);
		assert.equal(isShapeLayer(nullShadow), true);

		const softBox = createShapeLayer(
			"callout",
			{ x: 200, y: 200, rotation: 0, width: 320, height: 180 },
			{ ...style, shadow: softShadow("#18191A") },
		);
		assert.deepEqual(softBox.shadow, softShadow("#18191A"));
		assert.equal(isShapeLayer(softBox), true);

		const crispArrow = createShapeLayer(
			"arrow",
			{ x: 200, y: 200, rotation: 0, width: 360, height: 0 },
			{ ...style, shadow: crispShadow("#0A84FF") },
		);
		assert.deepEqual(crispArrow.shadow, crispShadow("#0A84FF"));
		assert.equal(isShapeLayer(crispArrow), true);
	});

	test("restyleShape adds, updates, clears shadow, and keeps identity on no-op", () => {
		const box = rectangle();
		const withSoft = restyleShape(box, { shadow: softShadow() });
		assert.deepEqual(withSoft.shadow, softShadow());
		assert.equal(restyleShape(withSoft, { shadow: softShadow() }), withSoft);

		const withCrisp = restyleShape(withSoft, {
			shadow: crispShadow("#BF5AF2"),
		});
		assert.deepEqual(withCrisp.shadow, crispShadow("#BF5AF2"));

		const cleared = restyleShape(withCrisp, { shadow: null });
		assert.equal("shadow" in cleared, false);
		assert.equal(restyleShape(cleared, { shadow: null }), cleared);

		const line = arrow();
		const shadowedLine = restyleShape(line, { shadow: softShadow("#222222") });
		assert.deepEqual(shadowedLine.shadow, softShadow("#222222"));
		assert.equal(
			restyleShape(shadowedLine, { shadow: softShadow("#222222") }),
			shadowedLine,
		);
		const clearedLine = restyleShape(shadowedLine, { shadow: null });
		assert.equal("shadow" in clearedLine, false);
	});

	test("convertShape preserves and updates shadow across box and line conversions", () => {
		const shadowedBox = createShapeLayer(
			"rectangle",
			{ x: 100, y: 100, rotation: 0, width: 240, height: 160 },
			{ ...style, shadow: softShadow("#112233") },
		);
		const toLine = convertShape(shadowedBox, { shape: "arrow" });
		assert.deepEqual(toLine.shadow, softShadow("#112233"));

		const backToBox = convertShape(toLine, {
			shape: "badge",
			shadow: crispShadow("#445566"),
		});
		assert.deepEqual(backToBox.shadow, crispShadow("#445566"));

		const clearedConvert = convertShape(backToBox, {
			shape: "line",
			shadow: null,
		});
		assert.equal("shadow" in clearedConvert, false);
	});

	test("isShapeLayer validates shadow and stays compatible with legacy JSON", () => {
		const legacy = rectangle();
		assert.equal(isShapeLayer(legacy), true);
		assert.equal(isShapeLayer({ ...legacy, shadow: null }), true);
		assert.equal(isShapeLayer({ ...legacy, shadow: softShadow() }), true);
		assert.equal(isShapeLayer({ ...legacy, shadow: "soft" }), false);
		assert.equal(
			isShapeLayer({
				...legacy,
				shadow: { color: "", blur: 0.1, offsetX: 0, offsetY: 0.04 },
			}),
			false,
		);
		assert.equal(
			isShapeLayer({
				...legacy,
				shadow: { color: "#000000", blur: 99, offsetX: 0, offsetY: 0.04 },
			}),
			false,
		);
	});

	test("shapeShadowScale clamps across badges, callouts, 4K boxes, and lines without expanding shapeBox", () => {
		const smallBadge = createShapeLayer(
			"badge",
			{ x: 0, y: 0, rotation: 0, width: 64, height: 64 },
			{ color: "#FF3B30", strokeWidth: 8, shadow: softShadow() },
		);
		assert.equal(shapeShadowScale(smallBadge), MIN_SHAPE_SHADOW_SCALE);

		const callout = createShapeLayer(
			"callout",
			{ x: 0, y: 0, rotation: 0, width: 400, height: 240 },
			{ color: "#0A84FF", strokeWidth: 10, shadow: softShadow() },
		);
		assert.equal(shapeShadowScale(callout), 60);

		const hugeBox = createShapeLayer(
			"rectangle",
			{ x: 0, y: 0, rotation: 0, width: 3200, height: 2000 },
			{ color: "#FFFFFF", strokeWidth: 16, shadow: softShadow() },
		);
		assert.equal(shapeShadowScale(hugeBox), MAX_SHAPE_SHADOW_SCALE);

		const thinLine = createShapeLayer(
			"line",
			{ x: 0, y: 0, rotation: 0, width: 120, height: 0 },
			{ color: "#000000", strokeWidth: 5, shadow: softShadow() },
		);
		assert.equal(shapeShadowScale(thinLine), MIN_SHAPE_SHADOW_SCALE);

		const mediumArrow = createShapeLayer(
			"arrow",
			{ x: 0, y: 0, rotation: 0, width: 300, height: 0 },
			{ color: "#FF3B30", strokeWidth: 14, shadow: crispShadow() },
		);
		assert.equal(shapeShadowScale(mediumArrow), 42);

		const hugeArrow = createShapeLayer(
			"arrow",
			{ x: 0, y: 0, rotation: 0, width: 2400, height: 0 },
			{ color: "#FF3B30", strokeWidth: 64, shadow: softShadow() },
		);
		assert.equal(shapeShadowScale(hugeArrow), MAX_SHAPE_SHADOW_SCALE);

		assert.equal(
			shapeShadowScaleForBox(Number.NaN, 100),
			MIN_SHAPE_SHADOW_SCALE,
		);
		assert.equal(
			shapeShadowScaleForLine(Number.POSITIVE_INFINITY, 10),
			MIN_SHAPE_SHADOW_SCALE,
		);

		// Selection/geometry bounds stay strictly on geometry, unaffected by shadow.
		const plainCallout = restyleShape(callout, { shadow: null });
		assert.deepEqual(shapeBox(callout), shapeBox(plainCallout));
		const plainArrow = restyleShape(mediumArrow, { shadow: null });
		assert.deepEqual(shapeBox(mediumArrow), shapeBox(plainArrow));
	});
});

describe("photo slots", () => {
	test("createShapeLayer marks rectangles as slots and omits labels and non-rectangle photoSlot", () => {
		const slot = createShapeLayer(
			"rectangle",
			{ x: 0, y: 0, rotation: 0, width: 200, height: 100 },
			{
				...style,
				photoSlot: true,
				label: "Ignored",
				labelStyle: { font: "serif" },
			},
		) as BoxShape;
		assert.equal(slot.photoSlot, true);
		assert.equal("label" in slot, false);
		assert.equal("labelStyle" in slot, false);
		assert.equal(isPhotoSlot(slot), true);

		const ellipse = createShapeLayer(
			"ellipse",
			{ x: 0, y: 0, rotation: 0, width: 100, height: 100 },
			{ ...style, photoSlot: true },
		);
		assert.equal("photoSlot" in ellipse, false);
		const arrowLayer = createShapeLayer(
			"arrow",
			{ x: 0, y: 0, rotation: 0, width: 100, height: 0 },
			{ ...style, photoSlot: true },
		);
		assert.equal("photoSlot" in arrowLayer, false);
		assert.equal(isPhotoSlot(rectangle()), false);
		assert.equal(isPhotoSlot(ellipse), false);
	});

	test("isShapeLayer validates photoSlot only on unlabeled rectangles", () => {
		const slot = createShapeLayer(
			"rectangle",
			{ x: 0, y: 0, rotation: 0, width: 200, height: 100 },
			{ ...style, photoSlot: true },
		);
		assert.equal(isShapeLayer(slot), true);
		assert.equal(isShapeLayer(rectangle()), true);
		assert.equal(isShapeLayer({ ...slot, photoSlot: false }), false);
		assert.equal(isShapeLayer({ ...slot, photoSlot: "yes" }), false);
		assert.equal(isShapeLayer({ ...slot, photoSlot: 1 }), false);
		assert.equal(
			isShapeLayer({
				...createShapeLayer(
					"ellipse",
					{ x: 0, y: 0, rotation: 0, width: 100, height: 100 },
					style,
				),
				photoSlot: true,
			}),
			false,
		);
		assert.equal(isShapeLayer({ ...arrow(), photoSlot: true }), false);
		assert.equal(isShapeLayer({ ...slot, label: "Label" }), false);
		assert.equal(
			isShapeLayer({ ...slot, labelStyle: { font: "serif" } }),
			false,
		);
		assert.equal(isShapeLayer({ ...rectangle(), label: "Label" }), true);
	});

	test("restyleShape and convertShape preserve, update, and drop photoSlot", () => {
		const slot = createShapeLayer(
			"rectangle",
			{ x: 0, y: 0, rotation: 0, width: 200, height: 100 },
			{ ...style, photoSlot: true },
		) as BoxShape;
		const recolored = restyleShape(slot, { color: "#0A84FF" }) as BoxShape;
		assert.equal(recolored.photoSlot, true);
		assert.equal(recolored.color, "#0A84FF");

		const labelAttempt = restyleShape(slot, {
			label: "Nope",
			labelStyle: { font: "serif" },
		}) as BoxShape;
		assert.equal(labelAttempt.photoSlot, true);
		assert.equal("label" in labelAttempt, false);
		assert.equal("labelStyle" in labelAttempt, false);

		const labeled = restyleShape(rectangle(), {
			label: "Caption",
			labelStyle: { font: "serif" },
		});
		const turnedOn = restyleShape(labeled, { photoSlot: true }) as BoxShape;
		assert.equal(turnedOn.photoSlot, true);
		assert.equal("label" in turnedOn, false);
		assert.equal("labelStyle" in turnedOn, false);

		const turnedOff = restyleShape(slot, { photoSlot: false }) as BoxShape;
		assert.equal("photoSlot" in turnedOff, false);
		const asEllipse = restyleShape(slot, { shape: "ellipse" });
		assert.equal("photoSlot" in asEllipse, false);
		const asLine = convertShape(slot, { shape: "line" });
		assert.equal("photoSlot" in asLine, false);

		const fromLine = convertShape(arrow(), {
			shape: "rectangle",
			photoSlot: true,
			label: "Ignored",
			labelStyle: { font: "serif" },
		}) as BoxShape;
		assert.equal(fromLine.photoSlot, true);
		assert.equal("label" in fromLine, false);
		assert.equal("labelStyle" in fromLine, false);
		const fromLineOff = convertShape(arrow(), {
			shape: "rectangle",
			photoSlot: false,
		});
		assert.equal("photoSlot" in fromLineOff, false);
	});
});
