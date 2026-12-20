/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { hitTestDrawing } from "../../strokes";
import {
	arrowHead,
	lineEndGeometry,
	lineShaftOps,
	lineTipPaths,
} from "../lineGeometry";
import { createShapeLayer, isLine, type ShapeKind } from "../shape";
import {
	calloutPathOps,
	calloutTailEdge,
	calloutVisualBounds,
	isFilledShape,
	lineMidpoint,
	outlineThickness,
	roundedPolygonOps,
	shapeBox,
	shapeLabelBox,
	shapeVertices,
	shapeVisualBox,
} from "../shapeGeometry";
import { erasesShape, pointInBoxShape, shapeOutline } from "../shapeHitTest";

const shape = (kind: ShapeKind, width: number, height: number) =>
	createShapeLayer(
		kind,
		{ x: 0, y: 0, rotation: 0, width, height },
		{ color: "#FF3B30", strokeWidth: 10 },
	);

describe("arrowHead", () => {
	test("is sized by the line's thickness", () => {
		assert.deepEqual(arrowHead(10, 1000), { length: 45, halfWidth: 25 });
	});

	test("shrinks to half a short arrow, keeping its proportions", () => {
		assert.deepEqual(arrowHead(10, 45), { length: 22.5, halfWidth: 12.5 });
	});
});

describe("shapeBox", () => {
	test("is a box shape's own box", () => {
		assert.deepEqual(shapeBox(shape("ellipse", 200, 100)), {
			halfWidth: 100,
			halfHeight: 50,
		});
	});

	test("runs a line's length, as wide as its thickness or its arrow's head", () => {
		assert.deepEqual(shapeBox(shape("line", 400, 0)), {
			halfWidth: 200,
			halfHeight: 5,
		});
		assert.deepEqual(shapeBox(shape("arrow", 400, 0)), {
			halfWidth: 200,
			halfHeight: 25,
		});
	});
});

describe("outlineThickness", () => {
	test("is the stroke's, unless the box is thinner", () => {
		assert.equal(outlineThickness({ halfWidth: 50, halfHeight: 50 }, 10), 10);
		assert.equal(outlineThickness({ halfWidth: 50, halfHeight: 3 }, 10), 6);
	});
});

describe("shapeOutline", () => {
	const hits = (kind: ShapeKind, x: number, y: number) =>
		hitTestDrawing(
			{ strokes: shapeOutline(shape(kind, 200, 100)) },
			{ x, y },
			0,
		);

	test("hits a box shape's outline, not its middle", () => {
		for (const kind of ["rectangle", "ellipse"] as const) {
			assert.equal(hits(kind, 98, 0), true, kind);
			assert.equal(hits(kind, 0, -48), true, kind);
			assert.equal(hits(kind, 0, 0), false, kind);
		}
		// Past an ellipse's curve, in its box's corner.
		assert.equal(hits("rectangle", 96, 46), true);
		assert.equal(hits("ellipse", 96, 46), false);
	});

	test("hits a line along its length, to its ends", () => {
		assert.equal(hits("line", 0, 4), true);
		assert.equal(hits("line", 99, 0), true);
		assert.equal(hits("line", 0, 10), false);
		assert.equal(hits("line", 101, 0), false);
	});

	test("hits an arrow's head across its width", () => {
		assert.equal(hits("arrow", 90, 20), true);
		assert.equal(hits("arrow", -90, 20), false);
	});
});

describe("erasesShape", () => {
	test("is true where the eraser crosses the outline, not inside it", () => {
		const box = shape("rectangle", 200, 100);
		// The outline runs 5 in from the box's edge, 10 thick.
		assert.equal(erasesShape(box, [0, 0, 0, -20], 10), false);
		assert.equal(erasesShape(box, [0, 0, 0, -60], 10), true);
		// The outline's ink spans y = -50 to -40: a dot just clear of it, then
		// overlapping it.
		assert.equal(erasesShape(box, [0, -33], 10), false);
		assert.equal(erasesShape(box, [0, -42], 10), true);
	});

	test("catches a thin line between a quick stroke's far-apart points", () => {
		const line = shape("line", 400, 0);
		assert.equal(erasesShape(line, [0, -300, 0, 300], 4), true);
	});

	test("follows the shape's transform", () => {
		const line = {
			...shape("line", 400, 0),
			transform: {
				x: 500,
				y: 500,
				scaleX: 2,
				scaleY: 2,
				rotation: Math.PI / 2,
			},
		};
		// Turned upright and doubled, it runs from y = 100 to 900 at x = 500.
		assert.equal(erasesShape(line, [400, 850, 600, 850], 4), true);
		assert.equal(erasesShape(line, [400, 950, 600, 950], 4), false);
	});

	test("erases filled and tinted shapes when crossing their interior, respecting ellipse and corner geometry", () => {
		const filledRect = createShapeLayer(
			"rectangle",
			{ x: 0, y: 0, rotation: 0, width: 200, height: 100 },
			{ color: "#FF3B30", strokeWidth: 10, fillMode: "filled" },
		);
		const tintedEllipse = createShapeLayer(
			"ellipse",
			{ x: 0, y: 0, rotation: 0, width: 200, height: 100 },
			{ color: "#FF3B30", strokeWidth: 10, fillMode: "tinted" },
		);
		const roundedRect = createShapeLayer(
			"rectangle",
			{ x: 0, y: 0, rotation: 0, width: 200, height: 100 },
			{
				color: "#FF3B30",
				strokeWidth: 10,
				fillMode: "filled",
				cornerRadius: 40,
			},
		);

		assert.equal(isFilledShape(filledRect), true);
		assert.equal(isFilledShape(tintedEllipse), true);
		assert.equal(isFilledShape(shape("rectangle", 200, 100)), false);
		assert.equal(isFilledShape(shape("arrow", 200, 0)), false);

		// Center interior hit erases filled and tinted shapes.
		assert.equal(erasesShape(filledRect, [0, 0], 4), true);
		assert.equal(erasesShape(tintedEllipse, [0, 0], 4), true);
		// Bounding-box corner outside the oval does not erase the filled ellipse.
		assert.equal(erasesShape(tintedEllipse, [95, 45], 4), false);
		// Corner outside a large cornerRadius does not erase the rounded rect.
		assert.equal(erasesShape(roundedRect, [98, 48], 2), false);
		assert.equal(erasesShape(roundedRect, [0, 0], 2), true);
	});
});

describe("pointInBoxShape", () => {
	test("checks exact rectangle, rounded rectangle, and ellipse interiors", () => {
		assert.equal(
			pointInBoxShape("rectangle", 100, 50, 0, { x: 99, y: 49 }),
			true,
		);
		assert.equal(
			pointInBoxShape("rectangle", 100, 50, 0, { x: 101, y: 0 }),
			false,
		);
		// Rounded corner: corner arc center is at (60, 10) with radius 40.
		assert.equal(
			pointInBoxShape("rectangle", 100, 50, 40, { x: 98, y: 48 }),
			false,
		);
		assert.equal(
			pointInBoxShape("rectangle", 100, 50, 40, { x: 85, y: 35 }),
			true,
		);
		// Ellipse: (90/100)^2 + (45/50)^2 = 0.81 + 0.81 = 1.62 > 1 -> outside.
		assert.equal(
			pointInBoxShape("ellipse", 100, 50, 0, { x: 90, y: 45 }),
			false,
		);
		assert.equal(
			pointInBoxShape("ellipse", 100, 50, 0, { x: 70, y: 35 }),
			true,
		);
	});

	test("checks exact interior for triangle, diamond, polygon, and star (including concave notches and rounded corners)", () => {
		// Triangle: apex (0, -100), base (-100, 100) to (100, 100).
		assert.equal(
			pointInBoxShape("triangle", 100, 100, 0, { x: 0, y: 20 }),
			true,
		);
		// Empty top-left and top-right bounding-box corners miss.
		assert.equal(
			pointInBoxShape("triangle", 100, 100, 0, { x: -85, y: -80 }),
			false,
		);
		assert.equal(
			pointInBoxShape("triangle", 100, 100, 0, { x: 85, y: -80 }),
			false,
		);
		// Rounded triangle apex pulls inward from y = -100.
		assert.equal(
			pointInBoxShape("triangle", 100, 100, 30, { x: 0, y: -96 }),
			false,
		);

		// Diamond: |x|/100 + |y|/100 <= 1.
		assert.equal(
			pointInBoxShape("diamond", 100, 100, 0, { x: 40, y: 40 }),
			true,
		);
		assert.equal(
			pointInBoxShape("diamond", 100, 100, 0, { x: 75, y: 75 }),
			false,
		);

		// Hexagon (6 sides): top vertex (0, -100), right vertices at x ≈ 86.6.
		assert.equal(
			pointInBoxShape("polygon", 100, 100, 0, { x: 0, y: 0 }, 0, { sides: 6 }),
			true,
		);
		assert.equal(
			pointInBoxShape("polygon", 100, 100, 0, { x: 92, y: 92 }, 0, {
				sides: 6,
			}),
			false,
		);

		// 5-point star with innerRatio 0.35: center and top arm hit, concave notch misses.
		const starParams = { points: 5, innerRatio: 0.35 };
		assert.equal(
			pointInBoxShape("star", 100, 100, 0, { x: 0, y: 0 }, 0, starParams),
			true,
		);
		assert.equal(
			pointInBoxShape("star", 100, 100, 0, { x: 0, y: -85 }, 0, starParams),
			true,
		);
		// Concave notch at angle -pi/2 + pi/5 (-54 deg) at radius 65 > innerRadius 35.
		const notchAngle = -Math.PI / 2 + Math.PI / 5;
		assert.equal(
			pointInBoxShape(
				"star",
				100,
				100,
				0,
				{ x: 65 * Math.cos(notchAngle), y: 65 * Math.sin(notchAngle) },
				0,
				starParams,
			),
			false,
		);
		// Empty bounding-box corner misses.
		assert.equal(
			pointInBoxShape("star", 100, 100, 0, { x: 95, y: -95 }, 0, starParams),
			false,
		);
	});
});

describe("shapeVertices, roundedPolygonOps, and polygonal outlines/erasing", () => {
	test("generates expected vertex counts and bounds for all polygonal shapes", () => {
		const tri = shapeVertices("triangle", 100, 50);
		assert.deepEqual(tri, [0, -50, 100, 50, -100, 50]);

		const dia = shapeVertices("diamond", 100, 50);
		assert.deepEqual(dia, [0, -50, 100, 0, 0, 50, -100, 0]);

		for (const sides of [3, 5, 6, 8, 12]) {
			const poly = shapeVertices("polygon", 100, 80, { sides });
			assert.equal(poly.length, sides * 2);
			// First vertex is always at top center (0, -80).
			assert.ok(Math.abs(poly[0]) < 1e-9);
			assert.ok(Math.abs(poly[1] + 80) < 1e-9);
		}

		for (const points of [3, 5, 8, 12]) {
			const star = shapeVertices("star", 100, 100, {
				points,
				innerRatio: 0.4,
			});
			assert.equal(star.length, points * 4);
			// Even vertices sit at radius 100, odd vertices at radius 40.
			for (let i = 0; i < points * 2; i++) {
				const r = Math.hypot(star[i * 2], star[i * 2 + 1]);
				assert.ok(Math.abs(r - (i % 2 === 0 ? 100 : 40)) < 1e-6);
			}
		}
	});

	test("roundedPolygonOps emits finite closed cubic arcs for sharp and concave corners", () => {
		const starVerts = shapeVertices("star", 100, 100, {
			points: 5,
			innerRatio: 0.35,
		});
		const sharp = roundedPolygonOps(starVerts, 0);
		assert.equal(sharp[0].op, "move");
		assert.equal(sharp[sharp.length - 1].op, "close");
		assert.equal(
			sharp.some((op) => op.op === "cubic"),
			false,
		);

		const rounded = roundedPolygonOps(starVerts, 20);
		assert.equal(rounded[0].op, "move");
		assert.equal(rounded[rounded.length - 1].op, "close");
		assert.equal(rounded.filter((op) => op.op === "cubic").length, 10);
	});

	test("hollow polygonal shapes click through their interior and filled ones respect exact interior on erase", () => {
		const hollowStar = shape("star", 200, 200);
		assert.equal(
			hitTestDrawing({ strokes: shapeOutline(hollowStar) }, { x: 0, y: 0 }, 0),
			false,
		);
		assert.equal(
			hitTestDrawing(
				{ strokes: shapeOutline(hollowStar) },
				{ x: 0, y: -92 },
				0,
			),
			true,
		);

		const filledTriangle = createShapeLayer(
			"triangle",
			{ x: 0, y: 0, rotation: 0, width: 200, height: 200 },
			{ color: "#FF3B30", strokeWidth: 8, fillMode: "filled" },
		);
		assert.equal(erasesShape(filledTriangle, [0, 20], 4), true);
		assert.equal(erasesShape(filledTriangle, [-90, -90], 4), false);
	});
});

describe("curved and elbow lines: bounds, tangents, tips, hit-testing, and erasing", () => {
	test("computes exact outward tangent angles at both ends for straight, curved, and elbow paths", () => {
		const straight = lineEndGeometry("arrow", 100, 10, {
			routing: "straight",
			bend: 0,
		});
		assert.deepEqual(straight.startTangent, { x: -1, y: 0 });
		assert.deepEqual(straight.endTangent, { x: 1, y: 0 });

		// Curved arc bowing upward (bend = -50, halfLength = 100):
		// Quadratic control point is (0, -100), so outward end tangent is along (100, +100) = +45°
		// and outward start tangent is along (-100, +100) = +135°.
		const curved = lineEndGeometry("arrow", 100, 10, {
			routing: "curved",
			bend: -50,
			startTip: "arrow",
			endTip: "arrow",
		});
		assert.ok(Math.abs(curved.endTangent.x - Math.SQRT1_2) < 1e-9);
		assert.ok(Math.abs(curved.endTangent.y - Math.SQRT1_2) < 1e-9);
		assert.ok(Math.abs(curved.startTangent.x + Math.SQRT1_2) < 1e-9);
		assert.ok(Math.abs(curved.startTangent.y - Math.SQRT1_2) < 1e-9);

		// Elbow bowing upward (bend = -80): both vertical legs descend into y = 0, so both tips point +y (0, 1).
		const elbowUp = lineEndGeometry("arrow", 100, 10, {
			routing: "elbow",
			bend: -80,
		});
		assert.deepEqual(elbowUp.startTangent, { x: 0, y: 1 });
		assert.deepEqual(elbowUp.endTangent, { x: 0, y: 1 });

		// Elbow bowing downward (bend = +80): both tips point -y (0, -1).
		const elbowDown = lineEndGeometry("arrow", 100, 10, {
			routing: "elbow",
			bend: 80,
		});
		assert.deepEqual(elbowDown.startTangent, { x: 0, y: -1 });
		assert.deepEqual(elbowDown.endTangent, { x: 0, y: -1 });
	});

	test("expands shapeBox to cover curved/elbow apex and angled tip spreads without clipping", () => {
		const curved = createShapeLayer(
			"arrow",
			{ x: 0, y: 0, rotation: 0, width: 200, height: 0 },
			{
				color: "#FF3B30",
				strokeWidth: 10,
				routing: "curved",
				bend: -90,
				startTip: "bar",
				endTip: "arrow",
			},
		);
		const cBox = shapeBox(curved);
		// Must cover apex at |y| = 90 + strokeWidth/2 = 95.
		assert.ok(cBox.halfHeight >= 95);
		// Angled arrowhead & bar extend past ±100 along x.
		assert.ok(cBox.halfWidth > 100);

		const elbow = createShapeLayer(
			"arrow",
			{ x: 0, y: 0, rotation: 0, width: 200, height: 0 },
			{
				color: "#FF3B30",
				strokeWidth: 10,
				routing: "elbow",
				bend: -80,
				endTip: "arrow",
			},
		);
		const eBox = shapeBox(elbow);
		// Vertical leg arrowhead wings extend ±25 past x = +100 -> halfWidth = 125.
		assert.ok(Math.abs(eBox.halfWidth - 125) < 1e-6);
		// Horizontal bar at y = -80 + strokeWidth/2 -> halfHeight = 85.
		assert.ok(Math.abs(eBox.halfHeight - 85) < 1e-6);
	});

	test("generates shaft and tip ops for all 5 tips across straight, curved, and elbow paths", () => {
		for (const routing of ["straight", "curved", "elbow"] as const) {
			const bend = routing === "straight" ? 0 : -70;
			const shaft = lineShaftOps("arrow", 120, 10, "solid", { routing, bend });
			assert.ok(shaft.length >= 2);
			for (const tip of ["none", "arrow", "chevron", "dot", "bar"] as const) {
				const tips = lineTipPaths("arrow", 120, 10, {
					routing,
					bend,
					startTip: tip,
					endTip: tip,
				});
				if (tip === "none") {
					assert.equal(tips.filled.length, 0);
					assert.equal(tips.stroked.length, 0);
				} else if (tip === "arrow" || tip === "dot") {
					assert.ok(tips.filled.length > 0);
					assert.equal(tips.stroked.length, 0);
				} else {
					assert.equal(tips.filled.length, 0);
					assert.ok(tips.stroked.length > 0);
				}
			}
		}
	});

	test("hit-tests and erases along the actual curved/elbow path rather than the empty straight chord", () => {
		const curved = createShapeLayer(
			"arrow",
			{ x: 0, y: 0, rotation: 0, width: 200, height: 0 },
			{ color: "#FF3B30", strokeWidth: 10, routing: "curved", bend: -80 },
		);
		const curvedOutline = { strokes: shapeOutline(curved) };
		// Curve apex at (0, -80) hits; empty chord center (0, 0) misses.
		assert.equal(hitTestDrawing(curvedOutline, { x: 0, y: -80 }, 0), true);
		assert.equal(hitTestDrawing(curvedOutline, { x: 0, y: 0 }, 0), false);
		assert.equal(erasesShape(curved, [0, -80], 4), true);
		assert.equal(erasesShape(curved, [0, 0], 4), false);

		const elbow = createShapeLayer(
			"line",
			{ x: 0, y: 0, rotation: 0, width: 200, height: 0 },
			{
				color: "#FF3B30",
				strokeWidth: 10,
				routing: "elbow",
				bend: 80,
				startTip: "bar",
				endTip: "dot",
			},
		);
		const elbowOutline = { strokes: shapeOutline(elbow) };
		// Horizontal elbow bar at (0, 80) and vertical leg at (-100, 40) hit; empty chord (0, 0) misses.
		assert.equal(hitTestDrawing(elbowOutline, { x: 0, y: 80 }, 0), true);
		assert.equal(hitTestDrawing(elbowOutline, { x: -100, y: 40 }, 0), true);
		assert.equal(hitTestDrawing(elbowOutline, { x: 0, y: 0 }, 0), false);
		assert.equal(erasesShape(elbow, [0, 80], 4), true);
		assert.equal(erasesShape(elbow, [0, 0], 4), false);
	});

	test("callout builds unified path around all 4 edges, collapses inside bubble, and never clips bounds", () => {
		assert.equal(calloutTailEdge(100, 60, { x: 0, y: -140 }), "top");
		assert.equal(calloutTailEdge(100, 60, { x: 200, y: 10 }), "right");
		assert.equal(calloutTailEdge(100, 60, { x: -30, y: 150 }), "bottom");
		assert.equal(calloutTailEdge(100, 60, { x: -220, y: -5 }), "left");
		// Tail dragged inside bubble body collapses cleanly.
		assert.equal(calloutTailEdge(100, 60, { x: 20, y: 10 }), null);

		for (const tail of [
			{ x: 0, y: -160 },
			{ x: 240, y: 20 },
			{ x: -40, y: 180 },
			{ x: -260, y: -10 },
			{ x: 0, y: 0 },
		]) {
			const ops = calloutPathOps(100, 60, 18, tail);
			assert.equal(ops[0].op, "move");
			assert.equal(ops[ops.length - 1].op, "close");
			if (calloutTailEdge(100, 60, tail) !== null) {
				assert.ok(
					ops.some(
						(op) => op.op === "line" && op.x === tail.x && op.y === tail.y,
					),
				);
			}
		}

		// Extended tail expands visual/clip bounds while shapeBox stays on the bubble body.
		const farTail = createShapeLayer(
			"callout",
			{ x: 0, y: 0, rotation: 0, width: 200, height: 120 },
			{ color: "#18191A", strokeWidth: 10, tail: { x: 350, y: 280 } },
		);
		assert.deepEqual(shapeBox(farTail), { halfWidth: 100, halfHeight: 60 });
		const visual = shapeVisualBox(farTail);
		assert.equal(visual.halfWidth, 355);
		assert.equal(visual.halfHeight, 285);
		const clip = calloutVisualBounds(100, 60, 10, { x: 350, y: 280 });
		assert.deepEqual(clip, { minX: -100, minY: -60, maxX: 355, maxY: 285 });
	});

	test("hit-tests and erases callout bubble and extended tail accurately for hollow and filled modes", () => {
		const hollow = createShapeLayer(
			"callout",
			{ x: 0, y: 0, rotation: 0, width: 200, height: 120 },
			{
				color: "#18191A",
				strokeWidth: 10,
				cornerRadius: 16,
				tail: { x: 0, y: 180 },
			},
		);
		const outline = { strokes: shapeOutline(hollow) };
		// Hollow click-through interior misses; tail tip hits; bubble edge hits.
		assert.equal(hitTestDrawing(outline, { x: 0, y: 0 }, 0), false);
		assert.equal(hitTestDrawing(outline, { x: 0, y: 178 }, 2), true);
		assert.equal(hitTestDrawing(outline, { x: 0, y: -56 }, 2), true);
		assert.equal(erasesShape(hollow, [0, 178], 6), true);
		assert.equal(erasesShape(hollow, [0, 0], 6), false);

		// Filled callout hits both bubble interior and tail interior, misses empty corner.
		assert.equal(
			pointInBoxShape("callout", 100, 60, 16, { x: 0, y: 0 }, 0, {
				tail: { x: 0, y: 180 },
			}),
			true,
		);
		assert.equal(
			pointInBoxShape("callout", 100, 60, 16, { x: 0, y: 120 }, 0, {
				tail: { x: 0, y: 180 },
			}),
			true,
		);
		assert.equal(
			pointInBoxShape("callout", 100, 60, 16, { x: 95, y: 150 }, 0, {
				tail: { x: 0, y: 180 },
			}),
			false,
		);
	});

	test("step badge hit-tests as a true circle when square and a pill when wider", () => {
		// Square 100x100 badge is a circle of radius 50: center hits, corner (45, 45) misses.
		assert.equal(pointInBoxShape("badge", 50, 50, 0, { x: 0, y: 0 }, 0), true);
		assert.equal(
			pointInBoxShape("badge", 50, 50, 0, { x: 45, y: 45 }, 0),
			false,
		);
		// Pill 200x100 badge has straight span x in [-50, 50]: (45, 45) hits, (95, 45) misses.
		assert.equal(
			pointInBoxShape("badge", 100, 50, 0, { x: 45, y: 45 }, 0),
			true,
		);
		assert.equal(
			pointInBoxShape("badge", 100, 50, 0, { x: 95, y: 45 }, 0),
			false,
		);
	});
});

describe("shapeLabelBox and labeled visual/hit bounds", () => {
	test("keeps closed shape label boxes strictly inside each shape silhouette", () => {
		const kinds = [
			"rectangle",
			"ellipse",
			"diamond",
			"triangle",
			"polygon",
			"star",
			"callout",
		] as const;
		for (const kind of kinds) {
			const layer = createShapeLayer(
				kind,
				{ x: 0, y: 0, rotation: 0, width: 240, height: 180 },
				{
					color: "#18191A",
					strokeWidth: 8,
					...(kind === "callout" ? { tail: { x: -40, y: 180 } } : {}),
				},
			);
			const box = shapeLabelBox(layer);
			assert.ok(
				box.width > 20 && box.height > 20,
				`${kind} has usable label box`,
			);
			// Every corner of the label box must lie inside the shape silhouette
			// (and for callout, inside the bubble body, avoiding the tail!).
			const corners = [
				{ x: box.x, y: box.y },
				{ x: box.x + box.width, y: box.y },
				{ x: box.x + box.width, y: box.y + box.height },
				{ x: box.x, y: box.y + box.height },
			];
			for (const corner of corners) {
				assert.equal(
					pointInBoxShape(kind, 120, 90, 0, corner, 0, layer),
					true,
					`${kind} label corner (${corner.x}, ${corner.y}) inside silhouette`,
				);
				if (kind === "callout") {
					assert.ok(
						Math.abs(corner.x) < 120 && Math.abs(corner.y) < 90,
						"callout label box stays inside bubble body, away from tail",
					);
				}
			}
		}

		// Triangle label box is shifted down into the wider lower portion.
		const tri = createShapeLayer(
			"triangle",
			{ x: 0, y: 0, rotation: 0, width: 240, height: 180 },
			{ color: "#18191A", strokeWidth: 8 },
		);
		const triBox = shapeLabelBox(tri);
		assert.ok(triBox.y + triBox.height / 2 > 15);
	});

	test("positions line/arrow label box on midpoint and expands visual bounds only when labeled", () => {
		const straight = createShapeLayer(
			"arrow",
			{ x: 300, y: 300, rotation: 0, width: 300, height: 0 },
			{ color: "#FF3B30", strokeWidth: 8 },
		);
		assert.ok(isLine(straight));
		assert.deepEqual(lineMidpoint(straight), { x: 0, y: 0 });
		assert.deepEqual(shapeVisualBox(straight), shapeBox(straight));
		const straightLabelBox = shapeLabelBox(straight);
		assert.equal(straightLabelBox.x + straightLabelBox.width / 2, 0);
		assert.equal(straightLabelBox.y + straightLabelBox.height / 2, 0);

		const curvedLabeled = createShapeLayer(
			"arrow",
			{ x: 300, y: 300, rotation: 0, width: 300, height: 0 },
			{
				color: "#FF3B30",
				strokeWidth: 8,
				routing: "curved",
				bend: -80,
				label: "Step 1",
			},
		);
		assert.ok(isLine(curvedLabeled));
		assert.deepEqual(lineMidpoint(curvedLabeled), { x: 0, y: -80 });
		const curvedBox = shapeLabelBox(curvedLabeled);
		assert.equal(curvedBox.x + curvedBox.width / 2, 0);
		assert.equal(curvedBox.y + curvedBox.height / 2, -80);
		assert.ok(
			shapeVisualBox(curvedLabeled).halfHeight >
				shapeBox(curvedLabeled).halfHeight,
			"labeled curved arrow expands visual box to cover midpoint pill",
		);

		const elbowLabeled = createShapeLayer(
			"line",
			{ x: 300, y: 300, rotation: 0, width: 260, height: 0 },
			{
				color: "#0A84FF",
				strokeWidth: 6,
				routing: "elbow",
				bend: 70,
				label: "Connector",
			},
		);
		assert.ok(isLine(elbowLabeled));
		assert.deepEqual(lineMidpoint(elbowLabeled), { x: 0, y: 70 });
		const elbowBox = shapeLabelBox(elbowLabeled);
		assert.equal(elbowBox.y + elbowBox.height / 2, 70);
		assert.ok(shapeOutline(elbowLabeled).length >= 2);
	});

	test("keeps unlabeled hollow shapes click-through while labeled hollow shapes hit on their label", () => {
		const hollow = createShapeLayer(
			"rectangle",
			{ x: 0, y: 0, rotation: 0, width: 300, height: 200 },
			{ color: "#FF3B30", strokeWidth: 8 },
		);
		assert.equal(shapeOutline(hollow).length, 1);

		const labeledHollow = createShapeLayer(
			"rectangle",
			{ x: 0, y: 0, rotation: 0, width: 300, height: 200 },
			{ color: "#FF3B30", strokeWidth: 8, label: "Click me" },
		);
		assert.equal(shapeOutline(labeledHollow).length, 2);
	});
});
