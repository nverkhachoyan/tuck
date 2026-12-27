/// <reference types="node" />

import assert from "node:assert/strict";
import { describe, it } from "@jest/globals";
import { createDocumentFromImage } from "../../../document/document";
import { flipImage } from "../../../document/documentEdits";
import {
	type Box,
	groupBounds,
	type Transform,
	toDocumentSpace,
} from "../../../document/geometry";
import {
	type Layer,
	moveLayerTransform,
	resizeLayerBox,
	transformLayerAbout,
} from "../../../layers/layer";
import { createLoupeLayer } from "../../../layers/loupe/loupe";
import { detachLineBindings } from "../../../layers/shape/connectorBindings";
import { createShapeLayer, type LineShape } from "../../../layers/shape/shape";
import { shapeBox } from "../../../layers/shape/shapeGeometry";
import type { ResizeHandle } from "../handleGeometry";
import { layerBounds } from "../layerBounds";
import { layerControl } from "../layerTargets";
import { liveElbowOf } from "../liveElbow";
import type { AxisLines } from "../snapping";
import {
	anchorTopEdge,
	clampScale,
	computeControlDrag,
	computeHeldControl,
	computeLineEndDrag,
	computeResizedControl,
	computeResizedFrame,
	computeScaledPair,
	computeSnappedMove,
	computeSnappedRotation,
	type GroupMember,
	groupMemberPose,
	liveGroupFrame,
} from "../transformGestureMath";

const UNIT: Transform = { x: 100, y: 100, scaleX: 1, scaleY: 1, rotation: 0 };
const BOX: Box = { halfWidth: 50, halfHeight: 30 };
const LINES: { x: AxisLines; y: AxisLines } = {
	x: { edges: [0, 400], centers: [200] },
	y: { edges: [0, 300], centers: [150] },
};

const close = (actual: number, expected: number, eps = 1e-9) =>
	assert.ok(
		Math.abs(actual - expected) <= eps,
		`expected ${actual} ≈ ${expected}`,
	);

describe("clampScale & computeScaledPair", () => {
	it("clamps scale at both min and max bounds", () => {
		assert.equal(clampScale(0.05), 0.2);
		assert.equal(clampScale(0.2), 0.2);
		assert.equal(clampScale(2.5), 2.5);
		assert.equal(clampScale(8), 8);
		assert.equal(clampScale(15), 8);
	});

	it("preserves unequal scaleX/scaleY ratio when unclamped and at both clamps", () => {
		const mid = computeScaledPair(3, 1.5, 3);
		close(mid.scaleX, 3);
		close(mid.scaleY, 6);

		const low = computeScaledPair(0.05, 2, 1);
		close(low.scaleX, 0.2);
		close(low.scaleY, 0.1);

		const high = computeScaledPair(12, 2, 0.5);
		close(high.scaleX, 8);
		close(high.scaleY, 2);
	});
});

describe("computeSnappedMove", () => {
	it("snaps just inside screen-pixel tolerance and leaves just outside unsnapped", () => {
		// At viewScale = 2, SNAP_PX (8) is 4 document units.
		const inside = computeSnappedMove(UNIT, BOX, 203.9, 146.1, LINES, 2);
		assert.deepEqual(inside, {
			snappedX: 200,
			snappedY: 150,
			guideX: 200,
			guideY: 150,
			spacingGuides: [],
		});

		const outside = computeSnappedMove(UNIT, BOX, 204.1, 145.9, LINES, 2);
		assert.deepEqual(outside, {
			snappedX: null,
			snappedY: null,
			guideX: null,
			guideY: null,
			spacingGuides: [],
		});
	});

	it("snaps an edge onto canvas edges", () => {
		// Left edge of a 50-halfWidth box at x = 53 is 3, within 8px at scale 1.
		const result = computeSnappedMove(UNIT, BOX, 53, 80, LINES, 1);
		assert.equal(result.snappedX, 50);
		assert.equal(result.guideX, 0);
		assert.equal(result.snappedY, null);
		assert.equal(result.guideY, null);
		assert.deepEqual(result.spacingGuides, []);
	});

	it("snaps to equal spacing between siblings and breaks ties with edge/center snaps", () => {
		const smallBox = { halfWidth: 20, halfHeight: 20 };
		const siblings = [
			{ left: 20, right: 60, top: 80, bottom: 120 },
			{ left: 160, right: 200, top: 80, bottom: 120 },
		];
		// Equal spacing center is x = 110 (gap = 30 on both sides).
		const spacingOnly = computeSnappedMove(
			UNIT,
			smallBox,
			113,
			100,
			LINES,
			1,
			siblings,
		);
		assert.equal(spacingOnly.snappedX, 110);
		assert.equal(spacingOnly.guideX, null);
		assert.equal(spacingOnly.spacingGuides.length, 2);
		assert.equal(spacingOnly.spacingGuides[0]?.gapPx, 30);

		// When an alignment line is closer (x = 112 vs spacing 110, raw = 112.5), line wins.
		const closeLine = {
			x: { edges: [0, 400], centers: [112] },
			y: LINES.y,
		};
		const lineWins = computeSnappedMove(
			UNIT,
			smallBox,
			112.5,
			100,
			closeLine,
			1,
			siblings,
		);
		assert.equal(lineWins.snappedX, 112);
		assert.equal(lineWins.guideX, 112);
		assert.deepEqual(lineWins.spacingGuides, []);

		// When alignment line coincides with equal spacing (x = 110), both guides show.
		const coincident = {
			x: { edges: [0, 400], centers: [110] },
			y: LINES.y,
		};
		const both = computeSnappedMove(
			UNIT,
			smallBox,
			111,
			100,
			coincident,
			1,
			siblings,
		);
		assert.equal(both.snappedX, 110);
		assert.equal(both.guideX, 110);
		assert.equal(both.spacingGuides.length, 2);
	});
});

describe("computeSnappedRotation", () => {
	it("snaps near quarter turns and returns null outside tolerance", () => {
		const threeDeg = (3 * Math.PI) / 180;
		const fiveDeg = (5 * Math.PI) / 180;
		close(
			computeSnappedRotation(Math.PI / 2 + threeDeg) ?? Number.NaN,
			Math.PI / 2,
		);
		close(computeSnappedRotation(-threeDeg) ?? Number.NaN, 0);
		assert.equal(computeSnappedRotation(Math.PI / 2 + fiveDeg), null);
	});
});

describe("computeResizedFrame", () => {
	it("resizes a box layer by updating box dimensions and snapping sides", () => {
		// Dragging right edge from x=150 to x=196 (within 8px of center line 200 at scale 1).
		const res = computeResizedFrame(
			UNIT,
			BOX,
			"right",
			{ x: 150, y: 100 },
			{ x: 196, y: 100 },
			LINES,
			1,
			false,
			"box",
		);
		assert.equal(res.resizedBox, true);
		assert.equal(res.guideX, 200);
		assert.equal(res.guideY, null);
		close(res.box.halfWidth, 75);
		close(res.box.halfHeight, 30);
		close(res.transform.x, 125);
		close(res.transform.y, 100);
		assert.equal(res.transform.scaleX, 1);
	});

	it("resizes a stretch layer by updating scaleX/scaleY and keeping box unchanged", () => {
		const start: Transform = { ...UNIT, scaleX: 2, scaleY: 1 };
		// Right edge in document space is 100 + 50 * 2 = 200. Dragging +100 doubles width.
		const res = computeResizedFrame(
			start,
			BOX,
			"right",
			{ x: 200, y: 100 },
			{ x: 300, y: 100 },
			{ x: { edges: [], centers: [] }, y: { edges: [], centers: [] } },
			1,
			false,
			"stretch",
		);
		assert.equal(res.resizedBox, false);
		assert.deepEqual(res.box, BOX);
		close(res.transform.scaleX, 3);
		close(res.transform.scaleY, 1);
		close(res.transform.x, 150);
	});

	it("enforces minimum box size in screen pixels", () => {
		// At viewScale = 1, MIN_BOX_PX = 12 -> min halfWidth = 6.
		const res = computeResizedFrame(
			UNIT,
			BOX,
			"right",
			{ x: 150, y: 100 },
			{ x: 0, y: 100 },
			{ x: { edges: [], centers: [] }, y: { edges: [], centers: [] } },
			1,
			false,
			"box",
		);
		close(res.box.halfWidth, 6);
		close(res.transform.x, 56);
	});

	it("preserves aspect ratio when aspectLocked is true", () => {
		const res = computeResizedFrame(
			UNIT,
			BOX,
			"bottom-right",
			{ x: 150, y: 130 },
			{ x: 250, y: 140 },
			{ x: { edges: [], centers: [] }, y: { edges: [], centers: [] } },
			1,
			true,
			"box",
		);
		close(
			res.box.halfWidth / res.box.halfHeight,
			BOX.halfWidth / BOX.halfHeight,
		);
		close(res.box.halfWidth, 100);
		close(res.box.halfHeight, 60);
	});

	it("anchors opposite edge on textWidth side drags across rotation, scale, and aspectLocked", () => {
		const rotated: Transform = {
			x: 200,
			y: 150,
			scaleX: 2,
			scaleY: 1.5,
			rotation: Math.PI / 6,
		};
		const textBox: Box = { halfWidth: 60, halfHeight: 24 };
		const noLines = {
			x: { edges: [], centers: [] },
			y: { edges: [], centers: [] },
		};
		const startLeftEdge = toDocumentSpace(rotated, {
			x: -textBox.halfWidth,
			y: 0,
		});
		const startRightEdge = toDocumentSpace(rotated, {
			x: textBox.halfWidth,
			y: 0,
		});
		const dragToRight = toDocumentSpace(rotated, { x: 90, y: 12 });
		// Even with aspectLocked true, textWidth side drags only adjust width.
		const widened = computeResizedFrame(
			rotated,
			textBox,
			"right",
			startRightEdge,
			dragToRight,
			noLines,
			1,
			true,
			"textWidth",
			40,
		);
		assert.equal(widened.resizedBox, true);
		close(widened.box.halfWidth, 75);
		close(widened.box.halfHeight, textBox.halfHeight);
		const afterLeftEdge = toDocumentSpace(widened.transform, {
			x: -widened.box.halfWidth,
			y: 0,
		});
		close(afterLeftEdge.x, startLeftEdge.x);
		close(afterLeftEdge.y, startLeftEdge.y);

		// Dragging left handle keeps the right edge anchored.
		const dragToLeft = toDocumentSpace(rotated, { x: -30, y: -5 });
		const narrowed = computeResizedFrame(
			rotated,
			textBox,
			"left",
			startLeftEdge,
			dragToLeft,
			noLines,
			1,
			false,
			"textWidth",
			40,
		);
		close(narrowed.box.halfWidth, 45);
		const afterRightEdge = toDocumentSpace(narrowed.transform, {
			x: narrowed.box.halfWidth,
			y: 0,
		});
		close(afterRightEdge.x, startRightEdge.x);
		close(afterRightEdge.y, startRightEdge.y);
	});

	it("clamps textWidth drags to minBoxWidth and clears horizontal snap guide when clamped", () => {
		const res = computeResizedFrame(
			UNIT,
			BOX,
			"right",
			{ x: 150, y: 100 },
			{ x: 55, y: 100 },
			LINES,
			1,
			false,
			"textWidth",
			76,
		);
		close(res.box.halfWidth, 38);
		close(res.transform.x, 88);
		assert.equal(res.guideX, null);
		assert.equal(res.resizedBox, true);

		// A narrow auto-width text box (< minBoxWidth) still clamps cleanly without shifting the opposite edge.
		const tinyAutoBox: Box = { halfWidth: 20, halfHeight: 16 };
		const clampedTiny = computeResizedFrame(
			UNIT,
			tinyAutoBox,
			"right",
			{ x: 120, y: 100 },
			{ x: 125, y: 100 },
			{ x: { edges: [], centers: [] }, y: { edges: [], centers: [] } },
			1,
			false,
			"textWidth",
			76,
		);
		close(clampedTiny.box.halfWidth, 38);
		// Left edge started at 100 - 20 = 80; new center must be 80 + 38 = 118.
		close(clampedTiny.transform.x, 118);
	});
});

describe("computeResizedControl", () => {
	const area = { x: 0, y: 0, width: 200, height: 100 };
	const callout = (tail?: { x: number; y: number }) =>
		createShapeLayer(
			"callout",
			{ ...area, rotation: 0 },
			{ color: "#000000", strokeWidth: 4, tail },
		);
	const cases: [string, Layer][] = [
		["a loupe on its own spot", createLoupeLayer(area)],
		[
			"a loupe with its source moved away",
			createLoupeLayer(area, { source: { x: 180, y: -60 } }),
		],
		["a callout with a saved tail", callout({ x: 90, y: 130 })],
		["a callout with no saved tail", callout()],
	];

	// The layer as the flipped photo leaves it, or turned where it is.
	const poses: [string, (layer: Layer) => Layer][] = [
		["upright", (layer) => layer],
		[
			"rotated",
			(layer) => ({
				...layer,
				transform: { ...layer.transform, rotation: 0.52 },
			}),
		],
		[
			"on a flipped photo",
			(layer) => {
				const photo = createDocumentFromImage("file:///a.jpg", 800, 600, true);
				const [image] = photo.layers;
				const flipped = flipImage(
					{ ...photo, layers: [image, layer] },
					image.id,
					layerBounds,
				);
				return flipped.layers[1];
			},
		],
	];
	const handles: ResizeHandle[] = [
		"left",
		"right",
		"top",
		"bottom",
		"top-left",
		"top-right",
		"bottom-left",
		"bottom-right",
	];
	const NONE: AxisLines = { edges: [], centers: [] };

	for (const [name, layer] of cases) {
		for (const [pose, posed] of poses) {
			it.each(handles)(
				`keeps the handle where the resize will save it from %s, for ${name}, ${pose}`,
				(handle) => {
					const before = posed(layer);
					const start = before.transform;
					const { mode, point } = layerControl(before);
					const next = computeResizedFrame(
						start,
						{ halfWidth: 100, halfHeight: 50 },
						handle,
						{ x: 0, y: 0 },
						{ x: 37, y: 23 },
						{ x: NONE, y: NONE },
						1,
						false,
						"box",
					);
					const live = computeResizedControl(mode, point, start, next);
					const saved = resizeLayerBox(
						before,
						next.transform,
						next.box.halfWidth * 2,
						next.box.halfHeight * 2,
					);
					assert.ok(saved);
					const { mode: savedMode, point: expected } = layerControl(saved);
					assert.equal(savedMode, mode);
					close(live.x, expected.x);
					close(live.y, expected.y);
					if (mode !== "point") return;
					const held = toDocumentSpace(start, point);
					const spot = toDocumentSpace(saved.transform, expected);
					close(spot.x, held.x, 0.01);
					close(spot.y, held.y, 0.01);
				},
			);
		}
	}
});

describe("anchorTopEdge", () => {
	it("keeps the top edge fixed in document space across scale and rotation when height changes", () => {
		const upright: Transform = {
			x: 200,
			y: 100,
			scaleX: 1,
			scaleY: 1.5,
			rotation: 0,
		};
		const grown = anchorTopEdge(upright, 20, 45);
		// Top edge started at 100 - 20 * 1.5 = 70; center shifts down by (45 - 20) * 1.5 = 37.5.
		close(grown.x, 200);
		close(grown.y, 137.5);
		close(toDocumentSpace(grown, { x: 0, y: -45 }).y, 70);

		const turned: Transform = {
			x: 300,
			y: 250,
			scaleX: 2,
			scaleY: 1.5,
			rotation: Math.PI / 3,
		};
		const topBefore = toDocumentSpace(turned, { x: 0, y: -30 });
		const shifted = anchorTopEdge(turned, 30, 52);
		const topAfter = toDocumentSpace(shifted, { x: 0, y: -52 });
		close(topAfter.x, topBefore.x);
		close(topAfter.y, topBefore.y);

		// Unchanged halfHeight returns the same transform object.
		assert.equal(anchorTopEdge(turned, 30, 30), turned);
	});
	it("matches moveLayerTransform for rotated, scaled, flipped, and shifted aimed layers", () => {
		const callout = createShapeLayer(
			"callout",
			{ x: 420, y: 280, rotation: 0.35, width: 180, height: 100 },
			{ color: "#FF3B30", strokeWidth: 6, tail: { x: -160, y: 75 } },
		);
		const loupe = createLoupeLayer(
			{ x: 340, y: 220, width: 160, height: 160 },
			{ source: { x: 140, y: -90 } },
		);
		const flippedLoupe = {
			...loupe,
			transform: {
				...loupe.transform,
				scaleX: -1.5,
				scaleY: 1.5,
				rotation: 0.2,
			},
		};
		for (const layer of [callout, loupe, flippedLoupe]) {
			const control = layerControl(layer);
			assert.equal(control.mode, "point");
			const targets: { to: Transform; offset?: { x: number; y: number } }[] = [
				{
					to: { ...layer.transform, rotation: layer.transform.rotation + 1.1 },
				},
				{
					to: {
						...layer.transform,
						scaleX: layer.transform.scaleX * 1.6,
						scaleY: layer.transform.scaleY * 1.6,
					},
				},
				{
					to: {
						x: layer.transform.x + 55,
						y: layer.transform.y - 35,
						scaleX: layer.transform.scaleX * 0.8,
						scaleY: layer.transform.scaleY * 0.8,
						rotation: layer.transform.rotation - 0.9,
					},
					offset: { x: 25, y: -15 },
				},
			];
			for (const { to, offset } of targets) {
				const live = computeHeldControl(
					control.mode,
					control.point,
					layer.transform,
					to,
					offset,
				);
				const committed = moveLayerTransform(layer, to, offset);
				const saved =
					committed.type === "loupe"
						? committed.source
						: committed.type === "shape" && committed.shape === "callout"
							? committed.tail
							: undefined;
				assert.deepEqual(live, saved);
			}
		}

		// Non-"point" modes (defaultTail, defaultSource, none) stay unchanged.
		const pt = { x: -28, y: 70 };
		const rotated = { ...UNIT, rotation: Math.PI / 2, scaleX: 2, scaleY: 2 };
		assert.deepEqual(computeHeldControl("defaultTail", pt, UNIT, rotated), pt);
		assert.deepEqual(
			computeHeldControl("defaultSource", { x: 0, y: 0 }, UNIT, rotated),
			{ x: 0, y: 0 },
		);
		assert.deepEqual(computeHeldControl("none", pt, UNIT, rotated), pt);
	});
});

describe("computeLineEndDrag", () => {
	const lineStart: Transform = {
		x: 100,
		y: 100,
		scaleX: 2,
		scaleY: 2,
		rotation: 0,
	};
	// With scaleX = 2 and halfLength = 25, endpoints are at x = 50 (tail) and x = 150 (head).
	const halfLength = 25;

	it("drags the right (head) end while keeping the tail fixed", () => {
		const res = computeLineEndDrag(
			lineStart,
			halfLength,
			"right",
			{ x: 150, y: 100 },
			{ x: 250, y: 100 },
			1,
		);
		// Tail stays at 50, head moves to 250 -> center 150, width 200 -> halfWidth 200 / 2 / 2 = 50.
		close(res.x, 150);
		close(res.y, 100);
		close(res.halfWidth, 50);
		close(res.rotation, 0);
		close(res.snappedRotation ?? Number.NaN, 0);
	});

	it("drags the left (tail) end while keeping the head fixed and leaves non-quarter angle unsnapped", () => {
		const res = computeLineEndDrag(
			lineStart,
			halfLength,
			"left",
			{ x: 50, y: 100 },
			{ x: 50, y: 200 },
			1,
		);
		// Head stays at (150, 100), tail moves to (50, 200).
		close(res.x, 100);
		close(res.y, 150);
		close(res.halfWidth, Math.hypot(100, -100) / 2 / 2);
		close(res.rotation, Math.atan2(-100, 100));
		assert.equal(res.snappedRotation, null);
	});

	it("enforces minimum line length in screen pixels", () => {
		// At viewScale = 2, MIN_BOX_PX = 12 -> min length = 6 doc units -> halfWidth = 6 / 2 / 2 = 1.5.
		const res = computeLineEndDrag(
			lineStart,
			halfLength,
			"right",
			{ x: 150, y: 100 },
			{ x: 51, y: 100 },
			2,
		);
		close(res.halfWidth, 1.5);
	});
});

describe("computeControlDrag", () => {
	const across = { x: 0, y: 1 };
	const horizontal: Transform = {
		x: 200,
		y: 100,
		scaleX: 1,
		scaleY: 1,
		rotation: 0,
	};

	it("constrains bend control drags to x = 0 and snaps cleanly to 0 within SNAP_PX", () => {
		// 5 screen px at viewScale = 1 is within SNAP_PX (8) -> snaps to 0.
		assert.deepEqual(
			computeControlDrag(horizontal, "bend", { x: 245, y: 95 }, 1, across),
			{ x: 0, y: 0, snapped: true },
		);
		// Outside SNAP_PX -> keeps exact layer-local y and ignores x drift.
		const bent = computeControlDrag(
			horizontal,
			"bend",
			{ x: 245, y: 40 },
			1,
			across,
		);
		close(bent.x, 0);
		close(bent.y, -60);
		assert.equal(bent.snapped, false);
	});

	it("accounts for layer rotation and viewScale when computing bend and snap tolerance", () => {
		// Rotated 90° CW: layer +x points down, layer +y points left (-docX).
		const vertical: Transform = {
			x: 200,
			y: 100,
			scaleX: 1,
			scaleY: 1,
			rotation: Math.PI / 2,
		};
		// Moving 50px left in doc space = +50 along layer +y.
		const bent = computeControlDrag(
			vertical,
			"bend",
			{ x: 150, y: 120 },
			1,
			across,
		);
		close(bent.x, 0);
		close(bent.y, 50);
		assert.equal(bent.snapped, false);

		// At viewScale = 2, snap tolerance is 4 doc units -> 6 doc units does not snap.
		const zoomed = computeControlDrag(
			horizontal,
			"bend",
			{ x: 200, y: 94 },
			2,
			across,
		);
		close(zoomed.y, -6);
		assert.equal(zoomed.snapped, false);
	});

	it("keeps to an elbow's own axis, wherever that lies in the layer", () => {
		// The line runs down and right at 45°, and its run moves left and right.
		const tilted: Transform = { ...horizontal, rotation: Math.PI / 4 };
		const axis = { x: Math.SQRT1_2, y: -Math.SQRT1_2 };
		const pulled = computeControlDrag(
			tilted,
			"bend",
			{ x: 260, y: 175 },
			1,
			axis,
		);
		close(pulled.x, 60 * axis.x);
		close(pulled.y, 60 * axis.y);
		assert.deepEqual(
			computeControlDrag(tilted, "bend", { x: 206, y: 175 }, 1, axis),
			{ x: 0, y: 0, snapped: true },
		);
	});

	it("returns unconstrained layer-space coordinates for free point mode", () => {
		const pt = computeControlDrag(
			horizontal,
			"point",
			{ x: 240, y: 165 },
			1,
			across,
		);
		close(pt.x, 40);
		close(pt.y, 65);
		assert.equal(pt.snapped, false);
	});
});

describe("groupMemberPose", () => {
	const ends = { startSide: "right", endSide: "left" } as const;
	const line = createShapeLayer(
		"arrow",
		{ x: 500, y: 300, rotation: Math.PI + 0.5, width: 400, height: 0 },
		{
			color: "#FF3B30",
			strokeWidth: 12,
			routing: "elbow",
			bend: 50,
			startBinding: { layerId: "a", anchor: ends.startSide },
			endBinding: { layerId: "b", anchor: ends.endSide },
		},
	);
	const change = {
		pivot: { x: 100, y: 100 },
		dx: 20,
		dy: -10,
		scale: 0.5,
		rotation: 0.3,
	};

	it.each([
		["with its shapes", ["a", "b"]],
		["without its shapes", []],
	])("measures an elbow moved %s as the commit will", (_, movedWith) => {
		const member: GroupMember = {
			transform: line.transform,
			box: shapeBox(line),
			resizeMode: "endpoints",
			elbow: liveElbowOf(line, movedWith),
		};
		const moved = transformLayerAbout(line, change) as LineShape;
		const saved = movedWith.length > 0 ? moved : detachLineBindings(moved);
		const { box } = groupMemberPose(member, change);
		close(box.halfWidth, shapeBox(saved).halfWidth);
		close(box.halfHeight, shapeBox(saved).halfHeight);
	});
});

describe("liveGroupFrame", () => {
	it("measures a half-size group of a box and an arrow as the commit will", () => {
		const style = { color: "#FF3B30", strokeWidth: 12 };
		const layers = [
			createShapeLayer(
				"rectangle",
				{ x: 300, y: 200, rotation: 0, width: 200, height: 100 },
				style,
			),
			createShapeLayer(
				"arrow",
				{ x: 500, y: 300, rotation: Math.PI / 6, width: 400, height: 0 },
				style,
			),
		];
		const members = layers.map(
			(layer): GroupMember => ({
				transform: layer.transform,
				box: shapeBox(layer),
				resizeMode: layer.shape === "arrow" ? "endpoints" : "box",
			}),
		);
		const start = groupBounds(members);
		assert.ok(start);
		const change = {
			pivot: { x: start.transform.x, y: start.transform.y },
			dx: 0,
			dy: 0,
			scale: 0.5,
			rotation: 0,
		};
		const committed = groupBounds(
			layers.map((layer) => {
				const moved = transformLayerAbout(layer, change);
				return {
					transform: moved.transform,
					box: moved.type === "shape" ? shapeBox(moved) : BOX,
				};
			}),
		);
		const live = liveGroupFrame(members, change, 0);
		assert.ok(live && committed);
		close(live.transform.x, committed.transform.x);
		close(live.transform.y, committed.transform.y);
		close(live.box.halfWidth, committed.box.halfWidth);
		close(live.box.halfHeight, committed.box.halfHeight);
		assert.ok(live.box.halfHeight > start.box.halfHeight * 0.5 + 1);
	});
});
