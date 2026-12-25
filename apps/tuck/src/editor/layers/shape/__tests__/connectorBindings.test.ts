/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { PROJECT_VERSION, parseSavedProject } from "@/projects/projectFile";
import { layerBounds } from "../../../canvas/selection/layerBounds";
import {
	createBlankDocument,
	type EditorDocument,
} from "../../../document/document";
import { flipDocumentLayer } from "../../../document/documentEdits";
import type { Point, Transform } from "../../../document/geometry";
import { createTestStore } from "../../../store/__tests__/testStore";
import { createDrawingLayer } from "../../drawing/drawing";
import { createImageLayer, type ImageLayer } from "../../image/image";
import type { Layer } from "../../layer";
import {
	copyLayers,
	deleteLayer,
	deleteLayerGroup,
	deleteLayers,
	duplicateLayers,
	duplicateLayersAt,
	groupLayers,
	nudgeLayer,
	nudgeLayers,
	pasteLayers,
	resizeBox,
	setLayerFlag,
	setLayersFlag,
	transformLayer,
	transformLayers,
} from "../../layerEdits";
import { alignLayers } from "../../layerLayout";
import { copyLayerStyle } from "../../layerStyle";
import { createLoupeLayer } from "../../loupe/loupe";
import {
	createRedactionBox,
	createRedactionStrokes,
} from "../../redaction/redaction";
import { createSpotlightLayer } from "../../spotlight/spotlight";
import { createTextLayer } from "../../text/text";
import {
	type ConnectorPortTarget,
	connectorPortLocalPoint,
	connectorPortPoint,
	countSequenceBadges,
	defaultLayerBox,
	detachLineBindings,
	isConnectableTarget,
	lineEndpoints,
	lineFromEndpoints,
	nearestConnectorPort,
	recomputeBoundLines,
	remapBindingsOnDuplicate,
	resequenceStepBadges,
} from "../connectorBindings";
import {
	type BoxShape,
	createShapeLayer,
	isConnectorBinding,
	isLine,
	isShapeLayer,
	type LineShape,
	type ShapeStyle,
	shapeBadgeText,
} from "../shape";
import { flipShape, restyleShape, setLineEndpoints } from "../shapeEdits";

const style = { color: "#FF3B30", strokeWidth: 8 };

function boxLayer(x: number, y: number, width = 100, height = 60): BoxShape {
	return createShapeLayer(
		"rectangle",
		{ x, y, rotation: 0, width, height },
		style,
	) as BoxShape;
}

function arrowLayer(
	x: number,
	y: number,
	rotation: number,
	length: number,
	extra: Partial<ShapeStyle> = {},
): LineShape {
	return createShapeLayer(
		"arrow",
		{ x, y, rotation, width: length, height: 0 },
		{ ...style, ...extra },
	) as LineShape;
}

function badgeLayer(
	x: number,
	text: string,
	sequence: "numbers" | "letters" = "numbers",
): BoxShape {
	return createShapeLayer(
		"badge",
		{ x, y: 50, rotation: 0, width: 60, height: 60 },
		{ ...style, badgeText: text, badgeSequence: sequence },
	) as BoxShape;
}

function docWith(...layers: Layer[]): EditorDocument {
	return { ...createBlankDocument(1000, 800, "#ffffff"), layers };
}

function layerOf<T extends Layer>(document: EditorDocument, id: string): T {
	const layer = document.layers.find((candidate) => candidate.id === id);
	assert.ok(layer, `missing layer ${id}`);
	return layer as T;
}

function lineOf(document: EditorDocument, id: string): LineShape {
	return layerOf<LineShape>(document, id);
}

function assertPoint(actual: Point, expected: Point, epsilon = 1e-6) {
	assert.ok(
		Math.abs(actual.x - expected.x) <= epsilon,
		`x ${actual.x} != ${expected.x}`,
	);
	assert.ok(
		Math.abs(actual.y - expected.y) <= epsilon,
		`y ${actual.y} != ${expected.y}`,
	);
}

function boundScene() {
	const a = boxLayer(100, 100);
	const b = boxLayer(400, 100);
	const arrow = createShapeLayer(
		"arrow",
		{ x: 250, y: 100, rotation: 0, width: 150, height: 0 },
		{
			...style,
			startBinding: { layerId: a.id, anchor: "right" },
			endBinding: { layerId: b.id, anchor: "left" },
		},
	) as LineShape;
	const document = docWith(a, b, arrow);
	return {
		document: recomputeBoundLines(document, [a.id, b.id], defaultLayerBox),
		a,
		b,
		arrow,
	};
}

function badgeTexts(document: EditorDocument): string[] {
	return document.layers.flatMap((layer) =>
		layer.type === "shape" && !isLine(layer) && layer.shape === "badge"
			? [shapeBadgeText(layer)]
			: [],
	);
}

describe("isConnectableTarget", () => {
	const base = createBlankDocument(400, 300, "#ffffff");
	const box = boxLayer(100, 100);
	const text = createTextLayer(base, "Hello");
	const image = createImageLayer(base, "file:///a.jpg", 400, 300, true);
	const spotlight = createSpotlightLayer({
		x: 10,
		y: 20,
		width: 100,
		height: 80,
	});
	const loupe = createLoupeLayer({ x: 10, y: 20, width: 100, height: 80 });
	const line = arrowLayer(100, 100, 0, 100);
	const drawing = createDrawingLayer({
		type: "pen",
		color: "#000000",
		width: 8,
		points: [0, 0, 50, 50],
	});
	const redactionBox = createRedactionBox(
		{ x: 0, y: 0, width: 50, height: 50 },
		{ type: "solid", color: "#000000" },
	);
	const redactionStrokes = createRedactionStrokes(
		{ type: "pen", width: 8, points: [0, 0, 50, 50] },
		{ type: "solid", color: "#000000" },
	);

	test("accepts visible unlocked boxes, text, images, spotlights, and loupes", () => {
		for (const layer of [box, text, image, spotlight, loupe]) {
			assert.equal(isConnectableTarget(layer), true, layer.type);
		}
	});

	test("rejects lines, arrows, drawings, redactions, and hidden or locked layers", () => {
		for (const layer of [line, drawing, redactionBox, redactionStrokes]) {
			assert.equal(isConnectableTarget(layer), false, layer.type);
		}
		assert.equal(isConnectableTarget({ ...box, hidden: true }), false);
		assert.equal(isConnectableTarget({ ...box, locked: true }), false);
		assert.equal(isConnectableTarget({ ...text, hidden: true }), false);
		assert.equal(isConnectableTarget({ ...image, locked: true }), false);
	});
});

describe("connectorPortPoint", () => {
	const box = (transform: Partial<Transform>): BoxShape => ({
		...boxLayer(0, 0, 100, 50),
		transform: {
			x: 100,
			y: 200,
			scaleX: 2,
			scaleY: 3,
			rotation: 0,
			...transform,
		},
	});

	test("maps all five anchors through translation and non-uniform scale", () => {
		const layer = box({});
		assertPoint(connectorPortPoint(layer, "top"), { x: 100, y: 125 });
		assertPoint(connectorPortPoint(layer, "right"), { x: 200, y: 200 });
		assertPoint(connectorPortPoint(layer, "bottom"), { x: 100, y: 275 });
		assertPoint(connectorPortPoint(layer, "left"), { x: 0, y: 200 });
		assertPoint(connectorPortPoint(layer, "center"), { x: 100, y: 200 });
	});

	test("computes local port points for all five anchors", () => {
		const localBox = { halfWidth: 50, halfHeight: 25 };
		assertPoint(connectorPortLocalPoint("top", localBox), { x: 0, y: -25 });
		assertPoint(connectorPortLocalPoint("right", localBox), { x: 50, y: 0 });
		assertPoint(connectorPortLocalPoint("bottom", localBox), { x: 0, y: 25 });
		assertPoint(connectorPortLocalPoint("left", localBox), { x: -50, y: 0 });
		assertPoint(connectorPortLocalPoint("center", localBox), { x: 0, y: 0 });
	});

	test("rotates ports by 90 degrees and 45 degrees", () => {
		const quarter = box({ rotation: Math.PI / 2 });
		assertPoint(connectorPortPoint(quarter, "right"), { x: 100, y: 300 });
		assertPoint(connectorPortPoint(quarter, "top"), { x: 175, y: 200 });

		const diagonal = box({ rotation: Math.PI / 4 });
		const c = Math.SQRT1_2;
		assertPoint(connectorPortPoint(diagonal, "right"), {
			x: 100 + 100 * c,
			y: 200 + 100 * c,
		});
		assertPoint(connectorPortPoint(diagonal, "top"), {
			x: 100 + 75 * c,
			y: 200 - 75 * c,
		});
	});

	test("uses imageFrameBounds for framed images with chrome", () => {
		const base = createBlankDocument(800, 600, "#ffffff");
		const image: ImageLayer = {
			...createImageLayer(base, "file:///shot.png", 400, 300, true),
			transform: { x: 500, y: 400, scaleX: 1, scaleY: 1, rotation: 0 },
			chrome: { style: "browser", theme: "light" },
		};
		assertPoint(connectorPortPoint(image, "top"), { x: 500, y: 400 - 164 });
		assertPoint(connectorPortPoint(image, "bottom"), { x: 500, y: 400 + 164 });
	});

	test("accepts a custom boxOf override", () => {
		const layer = box({});
		const point = connectorPortPoint(layer, "right", () => ({
			halfWidth: 10,
			halfHeight: 5,
		}));
		assertPoint(point, { x: 120, y: 200 });
	});
});

describe("nearestConnectorPort", () => {
	const target = (
		id: string,
		x: number,
		y: number,
		halfWidth = 50,
		halfHeight = 25,
	): ConnectorPortTarget => ({
		id,
		transform: { x, y, scaleX: 1, scaleY: 1, rotation: 0 },
		box: { halfWidth, halfHeight },
	});

	test("snaps to the closest port inside the radius", () => {
		const a = target("a", 100, 100);
		const b = target("b", 300, 100);
		const hit = nearestConnectorPort({ x: 152, y: 101 }, [a, b], 20);
		assert.ok(hit);
		assert.equal(hit.layerId, "a");
		assert.equal(hit.anchor, "right");
		assertPoint(hit.point, { x: 150, y: 100 });
		assert.ok(Math.abs(hit.distance - Math.hypot(2, 1)) < 1e-9);
	});

	test("returns null outside the snap radius", () => {
		const a = target("a", 100, 100);
		assert.equal(nearestConnectorPort({ x: 200, y: 100 }, [a], 20), null);
	});

	test("excludes the given layer id", () => {
		const a = target("a", 100, 100);
		const b = target("b", 300, 100);
		assert.equal(
			nearestConnectorPort({ x: 150, y: 100 }, [a, b], 20, "a"),
			null,
		);
		const nearB = nearestConnectorPort({ x: 250, y: 100 }, [a, b], 20, "a");
		assert.equal(nearB?.layerId, "b");
		assert.equal(nearB?.anchor, "left");
	});

	test("prefers an edge anchor over center on a tie", () => {
		const a = target("a", 0, 0, 50, 50);
		const hit = nearestConnectorPort({ x: 25, y: 0 }, [a], 30);
		assert.equal(hit?.anchor, "right");
	});

	test("snaps at the exact radius boundary and handles zero or negative radius", () => {
		const a = target("a", 100, 100);
		const boundary = nearestConnectorPort({ x: 170, y: 100 }, [a], 20);
		assert.ok(boundary);
		assert.equal(boundary.anchor, "right");
		assert.equal(boundary.distance, 20);

		const exact = nearestConnectorPort({ x: 150, y: 100 }, [a], 0);
		assert.ok(exact);
		assert.equal(exact.anchor, "right");
		assert.equal(exact.distance, 0);
		assert.equal(nearestConnectorPort({ x: 150.001, y: 100 }, [a], 0), null);

		assert.equal(nearestConnectorPort({ x: 150, y: 100 }, [a], -1), null);
	});
});

describe("lineEndpoints and lineFromEndpoints", () => {
	test("computes endpoints from transform and length, and round-trips", () => {
		const line = arrowLayer(100, 50, Math.PI / 4, 200);
		const { start, end } = lineEndpoints(line);
		const c = Math.SQRT1_2;
		assertPoint(start, { x: 100 - 100 * c, y: 50 - 100 * c });
		assertPoint(end, { x: 100 + 100 * c, y: 50 + 100 * c });
		assert.equal(lineFromEndpoints(line, start, end), line);
	});

	test("preserves style, geometry fields, scale, and bindings", () => {
		const line: LineShape = {
			...arrowLayer(100, 50, 0, 200, {
				startTip: "dot",
				endTip: "chevron",
				routing: "curved",
				bend: 40,
				label: "step",
				labelStyle: {
					font: "serif",
					color: "#fff",
					fontSize: 24,
					align: "left",
				},
				startBinding: { layerId: "a", anchor: "right" },
				endBinding: { layerId: "b", anchor: "left" },
			}),
			transform: { x: 100, y: 50, scaleX: 2, scaleY: 1, rotation: 0 },
		};
		const next = lineFromEndpoints(line, { x: 0, y: 0 }, { x: 400, y: 0 });
		assert.equal(next.length, 200);
		assert.equal(next.transform.x, 200);
		assert.equal(next.transform.y, 0);
		assert.equal(next.transform.scaleX, 2);
		assert.equal(next.transform.rotation, 0);
		assert.equal(next.startTip, "dot");
		assert.equal(next.endTip, "chevron");
		assert.equal(next.routing, "curved");
		assert.equal(next.bend, 40);
		assert.equal(next.label, "step");
		assert.deepEqual(next.labelStyle, line.labelStyle);
		assert.deepEqual(next.startBinding, { layerId: "a", anchor: "right" });
		assert.deepEqual(next.endBinding, { layerId: "b", anchor: "left" });
	});

	test("round-trips endpoints with negative scaleX and non-zero rotation", () => {
		const cases: LineShape[] = [
			{
				...arrowLayer(100, 50, 0, 200),
				transform: { x: 100, y: 50, scaleX: -2, scaleY: 1, rotation: 0 },
			},
			{
				...arrowLayer(100, 50, 1.2, 200),
				transform: {
					x: 100,
					y: 50,
					scaleX: -2,
					scaleY: 1,
					rotation: 1.2,
				},
			},
		];
		for (const line of cases) {
			const { start, end } = lineEndpoints(line);
			const next = lineFromEndpoints(line, start, end);
			const roundTripped = lineEndpoints(next);
			assertPoint(roundTripped.start, start);
			assertPoint(roundTripped.end, end);
			assert.ok(Math.abs(next.length - 200) <= 1e-6);
			assert.ok(Math.abs(next.transform.x - line.transform.x) <= 1e-6);
			assert.ok(Math.abs(next.transform.y - line.transform.y) <= 1e-6);
		}
	});

	test("handles near-zero length without NaN", () => {
		const line = arrowLayer(100, 50, 0.7, 200);
		const next = lineFromEndpoints(line, { x: 10, y: 20 }, { x: 10, y: 20 });
		assert.ok(Number.isFinite(next.length));
		assert.ok(Number.isFinite(next.transform.x));
		assert.ok(Number.isFinite(next.transform.y));
		assert.ok(Number.isFinite(next.transform.rotation));
		assert.equal(next.length, 1);
		assert.equal(next.transform.x, 10);
		assert.equal(next.transform.y, 20);
		assert.equal(next.transform.rotation, line.transform.rotation);
	});

	test("detachLineBindings strips bindings and returns the same line when none", () => {
		const plain = arrowLayer(0, 0, 0, 100);
		assert.equal(detachLineBindings(plain), plain);
		const bound = {
			...plain,
			startBinding: { layerId: "a", anchor: "right" as const },
			endBinding: { layerId: "b", anchor: "left" as const },
		};
		const detached = detachLineBindings(bound);
		assert.equal(detached.startBinding, undefined);
		assert.equal(detached.endBinding, undefined);
		assert.equal("startBinding" in detached, false);
		assert.equal("endBinding" in detached, false);
	});
});

describe("recomputeBoundLines and layer edit wiring", () => {
	test("moving, resizing, rotating, aligning, and flipping a target updates attached endpoints", () => {
		const { document, a, b, arrow } = boundScene();

		const moved = transformLayer(
			document,
			a.id,
			{
				...a.transform,
				x: 200,
				y: 150,
			},
			layerBounds,
		);
		let line = lineOf(moved, arrow.id);
		assertPoint(
			lineEndpoints(line).start,
			connectorPortPoint(layerOf(moved, a.id), "right"),
		);
		assertPoint(
			lineEndpoints(line).end,
			connectorPortPoint(layerOf(moved, b.id), "left"),
		);

		const resized = resizeBox(
			moved,
			a.id,
			{ ...a.transform, x: 200, y: 150 },
			200,
			100,
			defaultLayerBox,
		);
		line = lineOf(resized, arrow.id);
		assertPoint(
			lineEndpoints(line).start,
			connectorPortPoint(layerOf(resized, a.id), "right"),
		);

		const rotated = transformLayer(
			resized,
			a.id,
			{
				...a.transform,
				x: 200,
				y: 150,
				rotation: Math.PI / 2,
			},
			layerBounds,
		);
		line = lineOf(rotated, arrow.id);
		assertPoint(
			lineEndpoints(line).start,
			connectorPortPoint(layerOf(rotated, a.id), "right"),
		);

		const aligned = alignLayers(rotated, [a.id, b.id], "top", defaultLayerBox);
		line = lineOf(aligned, arrow.id);
		assertPoint(
			lineEndpoints(line).start,
			connectorPortPoint(layerOf(aligned, a.id), "right"),
		);
		assertPoint(
			lineEndpoints(line).end,
			connectorPortPoint(layerOf(aligned, b.id), "left"),
		);

		const flipped = flipDocumentLayer(
			aligned,
			a.id,
			"horizontal",
			defaultLayerBox,
		);
		line = lineOf(flipped, arrow.id);
		assertPoint(
			lineEndpoints(line).start,
			connectorPortPoint(layerOf(flipped, a.id), "right"),
		);
	});

	test("moving both targets and connector together keeps zero drift", () => {
		const { document, a, b, arrow } = boundScene();
		const next = transformLayers(
			document,
			[a.id, b.id, arrow.id],
			{
				pivot: { x: 250, y: 100 },
				dx: 40,
				dy: -25,
				scale: 1,
				rotation: 0,
			},
			layerBounds,
		);
		const line = lineOf(next, arrow.id);
		assertPoint(
			lineEndpoints(line).start,
			connectorPortPoint(layerOf(next, a.id), "right"),
		);
		assertPoint(
			lineEndpoints(line).end,
			connectorPortPoint(layerOf(next, b.id), "left"),
		);
		assert.equal(line.transform.x, arrow.transform.x + 40);
		assert.equal(line.transform.y, arrow.transform.y - 25);

		const scaled = transformLayers(
			document,
			[a.id, b.id, arrow.id],
			{
				pivot: { x: 250, y: 100 },
				dx: 0,
				dy: 0,
				scale: 1.5,
				rotation: Math.PI / 2,
			},
			layerBounds,
		);
		const scaledLine = lineOf(scaled, arrow.id);
		assertPoint(
			lineEndpoints(scaledLine).start,
			connectorPortPoint(layerOf(scaled, a.id), "right"),
		);
		assertPoint(
			lineEndpoints(scaledLine).end,
			connectorPortPoint(layerOf(scaled, b.id), "left"),
		);
	});

	test("moving only the connector detaches its bindings", () => {
		const { document, a, b, arrow } = boundScene();

		const moved = transformLayer(
			document,
			arrow.id,
			{
				...arrow.transform,
				x: 300,
			},
			layerBounds,
		);
		assert.equal(lineOf(moved, arrow.id).startBinding, undefined);
		assert.equal(lineOf(moved, arrow.id).endBinding, undefined);

		const nudged = nudgeLayer(document, arrow.id, 10, 0, defaultLayerBox);
		assert.equal(lineOf(nudged, arrow.id).startBinding, undefined);

		const groupMoved = transformLayers(
			document,
			[arrow.id],
			{
				pivot: { x: 0, y: 0 },
				dx: 10,
				dy: 0,
				scale: 1,
				rotation: 0,
			},
			layerBounds,
		);
		assert.equal(lineOf(groupMoved, arrow.id).startBinding, undefined);
		assert.equal(lineOf(groupMoved, arrow.id).endBinding, undefined);

		const groupNudged = nudgeLayers(
			document,
			[arrow.id],
			10,
			0,
			defaultLayerBox,
		);
		assert.equal(lineOf(groupNudged, arrow.id).startBinding, undefined);

		const withTarget = transformLayers(
			document,
			[a.id, arrow.id],
			{
				pivot: { x: 0, y: 0 },
				dx: 10,
				dy: 0,
				scale: 1,
				rotation: 0,
			},
			layerBounds,
		);
		const boundLine = lineOf(withTarget, arrow.id);
		assert.deepEqual(boundLine.startBinding, {
			layerId: a.id,
			anchor: "right",
		});
		assert.deepEqual(boundLine.endBinding, {
			layerId: b.id,
			anchor: "left",
		});
	});

	test("hiding or locking a target via flags detaches its bindings", () => {
		const { document, a, arrow } = boundScene();
		const hidden = setLayerFlag(document, a.id, "hidden", true);
		assert.equal(lineOf(hidden, arrow.id).startBinding, undefined);
		const locked = setLayerFlag(document, a.id, "locked", true);
		assert.equal(lineOf(locked, arrow.id).startBinding, undefined);
	});

	test("deleting or hiding a target detaches its bindings, and undo restores both", () => {
		const store = createTestStore();
		const actions = store.getState().actions;
		const { document, a, b, arrow } = boundScene();
		actions.openDocument(document, "project-1");

		actions.deleteLayer(a.id);
		let line = lineOf(store.getState().document as EditorDocument, arrow.id);
		assert.equal(line.startBinding, undefined);
		assert.deepEqual(line.endBinding, { layerId: b.id, anchor: "left" });
		actions.undo();
		let restored = store.getState().document as EditorDocument;
		assert.ok(layerOf(restored, a.id));
		line = lineOf(restored, arrow.id);
		assert.deepEqual(line.startBinding, { layerId: a.id, anchor: "right" });

		actions.setLayerHidden(a.id, true);
		line = lineOf(store.getState().document as EditorDocument, arrow.id);
		assert.equal(line.startBinding, undefined);
		actions.undo();
		restored = store.getState().document as EditorDocument;
		line = lineOf(restored, arrow.id);
		assert.deepEqual(line.startBinding, { layerId: a.id, anchor: "right" });

		actions.setLayerLocked(a.id, true);
		line = lineOf(store.getState().document as EditorDocument, arrow.id);
		assert.equal(line.startBinding, undefined);
		actions.undo();
		restored = store.getState().document as EditorDocument;
		line = lineOf(restored, arrow.id);
		assert.deepEqual(line.startBinding, { layerId: a.id, anchor: "right" });
	});

	test("a window on a target moves its arrow, and undo puts both back", () => {
		const store = createTestStore();
		const { actions } = store.getState();
		const blank = createBlankDocument(1000, 1000, null);
		const photo = createImageLayer(blank, "file:///a.png", 600, 400, true);
		const port = connectorPortPoint(photo, "top");
		const arrow = lineFromEndpoints(
			createShapeLayer(
				"arrow",
				{ x: 0, y: 0, rotation: 0, width: 100, height: 0 },
				{ ...style, endBinding: { layerId: photo.id, anchor: "top" } },
			) as LineShape,
			{ x: port.x, y: port.y - 200 },
			port,
		);
		actions.openDocument({ ...blank, layers: [photo, arrow] }, "project-1");
		const original = store.getState().document as EditorDocument;

		actions.setImageStyle(photo.id, {
			chrome: { style: "macos", theme: "light" },
		});
		const framed = store.getState().document as EditorDocument;
		assertPoint(
			lineEndpoints(lineOf(framed, arrow.id)).end,
			connectorPortPoint(layerOf(framed, photo.id), "top"),
		);
		assert.ok(lineOf(framed, arrow.id).length < 200);

		actions.undo();
		assert.equal(store.getState().document, original);
	});

	test("one-sided start binding moves only the bound endpoint", () => {
		const a = boxLayer(100, 100);
		const arrow = createShapeLayer(
			"arrow",
			{ x: 250, y: 100, rotation: 0, width: 150, height: 0 },
			{ ...style, startBinding: { layerId: a.id, anchor: "right" } },
		) as LineShape;
		const initial = lineEndpoints(arrow);
		const moved = {
			...a,
			transform: { ...a.transform, x: 200, y: 150 },
		};
		const next = recomputeBoundLines(
			{ ...docWith(a, arrow), layers: [moved, arrow] },
			[a.id],
			defaultLayerBox,
		);
		const line = lineOf(next, arrow.id);
		const ends = lineEndpoints(line);
		const port = connectorPortPoint(layerOf(next, a.id), "right");
		assertPoint(ends.start, port);
		assertPoint(ends.end, initial.end);
		const dx = initial.end.x - port.x;
		const dy = initial.end.y - port.y;
		assert.ok(Math.abs(line.length - Math.hypot(dx, dy)) <= 1e-6);
		assert.ok(Math.abs(line.transform.rotation - Math.atan2(dy, dx)) <= 1e-6);
	});

	test("one-sided end binding moves only the bound endpoint", () => {
		const b = boxLayer(400, 100);
		const arrow = createShapeLayer(
			"arrow",
			{ x: 250, y: 100, rotation: 0, width: 150, height: 0 },
			{ ...style, endBinding: { layerId: b.id, anchor: "left" } },
		) as LineShape;
		const initial = lineEndpoints(arrow);
		const moved = {
			...b,
			transform: { ...b.transform, x: 500, y: 200 },
		};
		const next = recomputeBoundLines(
			{ ...docWith(b, arrow), layers: [moved, arrow] },
			[b.id],
			defaultLayerBox,
		);
		const line = lineOf(next, arrow.id);
		const ends = lineEndpoints(line);
		const port = connectorPortPoint(layerOf(next, b.id), "left");
		assertPoint(ends.start, initial.start);
		assertPoint(ends.end, port);
		const dx = port.x - initial.start.x;
		const dy = port.y - initial.start.y;
		assert.ok(Math.abs(line.length - Math.hypot(dx, dy)) <= 1e-6);
		assert.ok(Math.abs(line.transform.rotation - Math.atan2(dy, dx)) <= 1e-6);
	});

	test("strips invalid direct binding targets while keeping the valid side", () => {
		const invalidTargets: Layer[] = [
			arrowLayer(100, 100, 0, 100),
			createDrawingLayer({
				type: "pen",
				color: "#000000",
				width: 8,
				points: [0, 0, 50, 50],
			}),
			createRedactionBox(
				{ x: 0, y: 0, width: 50, height: 50 },
				{ type: "solid", color: "#000000" },
			),
			{ ...boxLayer(0, 0), locked: true },
			{ ...boxLayer(0, 0), hidden: true },
		];
		for (const target of invalidTargets) {
			const valid = boxLayer(400, 100);
			const arrow = createShapeLayer(
				"arrow",
				{ x: 250, y: 100, rotation: 0, width: 150, height: 0 },
				{
					...style,
					startBinding: { layerId: target.id, anchor: "right" },
					endBinding: { layerId: valid.id, anchor: "left" },
				},
			) as LineShape;
			const next = recomputeBoundLines(
				docWith(target, valid, arrow),
				[arrow.id],
				defaultLayerBox,
			);
			const cleaned = lineOf(next, arrow.id);
			assert.equal(cleaned.startBinding, undefined, target.type);
			assert.equal("startBinding" in cleaned, false, target.type);
			assert.deepEqual(cleaned.endBinding, {
				layerId: valid.id,
				anchor: "left",
			});
		}
	});

	test("uses a custom boxOf when recomputing moved bound targets", () => {
		const a = boxLayer(100, 100);
		const boxOf = () => ({ halfWidth: 10, halfHeight: 5 });
		const arrow = createShapeLayer(
			"arrow",
			{ x: 250, y: 100, rotation: 0, width: 150, height: 0 },
			{ ...style, startBinding: { layerId: a.id, anchor: "right" } },
		) as LineShape;
		const initial = lineEndpoints(arrow);
		const moved = {
			...a,
			transform: { ...a.transform, x: 200, y: 150 },
		};
		const next = recomputeBoundLines(
			{ ...docWith(a, arrow), layers: [moved, arrow] },
			[a.id],
			boxOf,
		);
		const line = lineOf(next, arrow.id);
		const ends = lineEndpoints(line);
		const customPort = connectorPortPoint(layerOf(next, a.id), "right", boxOf);
		assertPoint(customPort, { x: 210, y: 150 });
		assertPoint(ends.start, customPort);
		assertPoint(ends.end, initial.end);
	});

	test("returns the same document when nothing changes and strips invalid bindings", () => {
		const { document, a, b, arrow } = boundScene();
		assert.equal(recomputeBoundLines(document, [], defaultLayerBox), document);
		assert.equal(
			recomputeBoundLines(document, [a.id], defaultLayerBox),
			document,
		);

		const dangling = {
			...document,
			layers: document.layers.map((layer) =>
				layer.id === arrow.id
					? {
							...layer,
							startBinding: { layerId: "missing", anchor: "right" as const },
						}
					: layer,
			),
		};
		const cleaned = recomputeBoundLines(dangling, ["missing"], defaultLayerBox);
		const line = lineOf(cleaned, arrow.id);
		assert.equal(line.startBinding, undefined);
		assert.deepEqual(line.endBinding, { layerId: b.id, anchor: "left" });

		const selfBound = {
			...document,
			layers: document.layers.map((layer) =>
				layer.id === arrow.id
					? {
							...layer,
							startBinding: { layerId: arrow.id, anchor: "right" as const },
						}
					: layer,
			),
		};
		assert.equal(
			lineOf(
				recomputeBoundLines(selfBound, [arrow.id], defaultLayerBox),
				arrow.id,
			).startBinding,
			undefined,
		);
	});
});

describe("remapBindingsOnDuplicate and duplicate/paste wiring", () => {
	test("remaps bindings to duplicated layers and clears bindings to layers not duplicated", () => {
		const { document, a, b, arrow } = boundScene();
		const idMap = new Map([
			[a.id, "a2"],
			[b.id, "b2"],
			[arrow.id, "arrow2"],
		]);
		const remapped = remapBindingsOnDuplicate(document.layers, idMap);
		const cloned = remapped.find((layer) => layer.id === arrow.id) as LineShape;
		assert.deepEqual(cloned.startBinding, { layerId: "a2", anchor: "right" });
		assert.deepEqual(cloned.endBinding, { layerId: "b2", anchor: "left" });

		const partial = remapBindingsOnDuplicate(
			document.layers,
			new Map([[a.id, "a2"]]),
		);
		const partialArrow = partial.find(
			(layer) => layer.id === arrow.id,
		) as LineShape;
		assert.deepEqual(partialArrow.startBinding, {
			layerId: "a2",
			anchor: "right",
		});
		assert.equal(partialArrow.endBinding, undefined);
	});

	test("duplicating a bound group remaps cloned arrow to cloned targets", () => {
		const { document, a, b, arrow } = boundScene();
		const { document: next, copyIds } = duplicateLayers(document, [
			a.id,
			b.id,
			arrow.id,
		]);
		assert.equal(copyIds.length, 3);
		const [aCopy, bCopy, arrowCopy] = next.layers.slice(-3);
		const line = arrowCopy as LineShape;
		assert.deepEqual(line.startBinding, { layerId: aCopy.id, anchor: "right" });
		assert.deepEqual(line.endBinding, { layerId: bCopy.id, anchor: "left" });
	});

	test("duplicating or pasting an arrow alone clears its bindings", () => {
		const { document, arrow } = boundScene();
		const duplicated = duplicateLayers(document, [arrow.id]);
		const copy = duplicated.document.layers.at(-1) as LineShape;
		assert.equal(copy.startBinding, undefined);
		assert.equal(copy.endBinding, undefined);

		const copied = copyLayers(document, [arrow.id]);
		assert.ok(copied);
		const pasted = pasteLayers(document, copied, [], defaultLayerBox);
		const pastedArrow = pasted.document.layers.find(
			(layer) => layer.id === pasted.pastedIds[0],
		) as LineShape;
		assert.equal(pastedArrow.startBinding, undefined);
		assert.equal(pastedArrow.endBinding, undefined);
	});

	test("pasting a bound group remaps bindings to pasted targets", () => {
		const { document, a, b, arrow } = boundScene();
		const copied = copyLayers(document, [a.id, b.id, arrow.id]);
		assert.ok(copied);
		const { document: next, pastedIds } = pasteLayers(
			document,
			copied,
			[],
			defaultLayerBox,
		);
		const [aPasted, bPasted, arrowPasted] = pastedIds.map((id) =>
			layerOf(next, id),
		);
		const line = arrowPasted as LineShape;
		assert.deepEqual(line.startBinding, {
			layerId: aPasted.id,
			anchor: "right",
		});
		assert.deepEqual(line.endBinding, {
			layerId: bPasted.id,
			anchor: "left",
		});
	});

	test("duplicateLayersAt remaps and recomputes bound copies with zero drift", () => {
		const { document, a, b, arrow } = boundScene();
		const { document: next, copyIds } = duplicateLayersAt(
			document,
			[a.id, b.id, arrow.id],
			{
				pivot: { x: 250, y: 100 },
				dx: 100,
				dy: 50,
				scale: 1,
				rotation: 0,
			},
			defaultLayerBox,
		);
		const [aCopy, bCopy, arrowCopy] = copyIds.map((id) => layerOf(next, id));
		const line = arrowCopy as LineShape;
		assert.deepEqual(line.startBinding, {
			layerId: aCopy.id,
			anchor: "right",
		});
		assert.deepEqual(line.endBinding, {
			layerId: bCopy.id,
			anchor: "left",
		});
		assertPoint(lineEndpoints(line).start, connectorPortPoint(aCopy, "right"));
		assertPoint(lineEndpoints(line).end, connectorPortPoint(bCopy, "left"));
	});

	test("duplicateSelectedLayer clears bindings on a single duplicated arrow", () => {
		const store = createTestStore();
		const actions = store.getState().actions;
		const { document, arrow } = boundScene();
		actions.openDocument(document, "project-1");
		actions.selectLayer(arrow.id);
		actions.duplicateSelectedLayer();
		const copy = store.getState().document?.layers.at(-1) as LineShape;
		assert.notEqual(copy.id, arrow.id);
		assert.equal(copy.startBinding, undefined);
		assert.equal(copy.endBinding, undefined);
	});
});

describe("an arrow to a text, whose size only the UI can measure", () => {
	// Far from what `defaultLayerBox` guesses for it.
	const measured = (layer: Layer) =>
		layer.type === "text"
			? { halfWidth: 250, halfHeight: 90 }
			: defaultLayerBox(layer);

	function textScene(from: Layer) {
		const text = createTextLayer(
			createBlankDocument(1000, 800, "#ffffff"),
			"Hello",
		);
		text.transform = { ...text.transform, x: 600, y: 300 };
		const arrow = createShapeLayer(
			"arrow",
			{ x: 300, y: 300, rotation: 0, width: 100, height: 0 },
			{
				...style,
				startBinding: { layerId: from.id, anchor: "right" },
				endBinding: { layerId: text.id, anchor: "left" },
			},
		) as LineShape;
		const document = recomputeBoundLines(
			docWith(from, text, arrow),
			[text.id],
			measured,
		);
		return { document, text, arrow };
	}

	function assertOnText(document: EditorDocument, arrow: string, text: string) {
		assertPoint(
			lineEndpoints(lineOf(document, arrow)).end,
			connectorPortPoint(layerOf(document, text), "left", measured),
		);
	}

	test("an Alt-drag copy keeps its end on the copied text", () => {
		const box = boxLayer(100, 300);
		const { document, text, arrow } = textScene(box);
		const { document: next, copyIds } = duplicateLayersAt(
			document,
			[box.id, text.id, arrow.id],
			{ pivot: { x: 0, y: 0 }, dx: 40, dy: 200, scale: 1, rotation: 0 },
			measured,
		);
		const [, textCopy, arrowCopy] = copyIds;
		assertOnText(next, arrowCopy, textCopy);
	});

	test("replacing the photo it starts on keeps its end on the text", () => {
		const image = createImageLayer(
			createBlankDocument(1000, 800, "#ffffff"),
			"file:///old.jpg",
			400,
			300,
			true,
		);
		const { document, text, arrow } = textScene(image);
		const store = createTestStore();
		const actions = store.getState().actions;
		actions.openDocument(document, "project-1");
		actions.replaceImageLayer(
			image.id,
			{ uri: "file:///new.jpg", width: 300, height: 600, opaque: true },
			measured,
		);
		const next = store.getState().document;
		assert.ok(next && next !== document);
		assertOnText(next, arrow.id, text.id);
	});

	test("filling the photo slot it starts on keeps its end on the text", () => {
		const slot: BoxShape = { ...boxLayer(100, 300), photoSlot: true };
		const { document, text, arrow } = textScene(slot);
		const store = createTestStore();
		const actions = store.getState().actions;
		actions.openDocument(document, "project-1");
		actions.fillPhotoSlots(
			slot.id,
			[{ uri: "file:///a.jpg", width: 600, height: 400, opaque: true }],
			measured,
		);
		const next = store.getState().document;
		assert.ok(next && next !== document);
		assertOnText(next, arrow.id, text.id);
	});

	test("hiding, locking and deleting an end's layer leave the line exactly in place", () => {
		const box = boxLayer(100, 300);
		const other = boxLayer(100, 600);
		const scene = textScene(box);
		const document = { ...scene.document, layers: [...scene.document.layers] };
		document.layers.push(other);
		const group = groupLayers(document, [box.id, other.id]);
		assert.ok(group.groupId);
		const before = lineOf(document, scene.arrow.id);
		const edits = [
			setLayerFlag(document, box.id, "hidden", true),
			setLayerFlag(document, box.id, "locked", true),
			setLayersFlag(document, [box.id], "hidden", true),
			deleteLayer(document, box.id),
			deleteLayers(document, [box.id]),
			deleteLayerGroup(group.document, group.groupId),
		];
		for (const next of edits) {
			const line = lineOf(next, scene.arrow.id);
			assert.equal(line.startBinding, undefined);
			assert.deepEqual(line.endBinding, before.endBinding);
			assert.equal(line.transform, before.transform);
			assert.equal(line.length, before.length);
		}
	});
});

describe("an arrow to a layer whose size or kind an edit changes", () => {
	// Every field a text's size depends on counts, so skipping any would show.
	const measured = (layer: Layer) =>
		layer.type === "text"
			? {
					halfWidth:
						layer.text.length * 10 +
						(layer.letterSpacing ?? 0) * 100 +
						(layer.font === "mono" ? 40 : 0) +
						(layer.backgroundColor === null ? 0 : 15),
					halfHeight: 30 * (layer.lineHeight ?? 1),
				}
			: defaultLayerBox(layer);

	function scene() {
		const canvas = createBlankDocument(1000, 800, "#ffffff");
		const [a, b] = ["Hello", "World"].map((text, i) => {
			const layer = createTextLayer(canvas, text);
			layer.transform = { ...layer.transform, x: 300, y: 200 + i * 300 };
			return layer;
		});
		const box = boxLayer(700, 600);
		const joining = arrowLayer(0, 0, 0, 100, {
			routing: "elbow",
			bend: 20,
			startBinding: { layerId: a.id, anchor: "right" },
			endBinding: { layerId: b.id, anchor: "right" },
		});
		const pointing = arrowLayer(800, 200, Math.PI, 200, {
			endBinding: { layerId: a.id, anchor: "right" },
		});
		const toBox = arrowLayer(700, 300, 0, 100, {
			endBinding: { layerId: box.id, anchor: "top" },
		});
		const document = recomputeBoundLines(
			docWith(a, b, box, joining, pointing, toBox),
			[a.id, b.id, box.id],
			measured,
		);
		const store = createTestStore();
		const { actions } = store.getState();
		actions.openDocument(document, "project-1");
		const current = () => {
			const { document: next } = store.getState();
			assert.ok(next);
			return next;
		};
		const assertAttached = () => {
			const next = current();
			const joined = lineEndpoints(lineOf(next, joining.id));
			const [portA, portB] = [a, b].map(({ id }) =>
				connectorPortPoint(layerOf(next, id), "right", measured),
			);
			assertPoint(joined.start, portA);
			assertPoint(joined.end, portB);
			const pointed = lineEndpoints(lineOf(next, pointing.id));
			assertPoint(pointed.end, portA);
			assertPoint(
				pointed.start,
				lineEndpoints(lineOf(document, pointing.id)).start,
			);
		};
		assertAttached();
		return {
			store,
			actions,
			document,
			a,
			b,
			box,
			pointing,
			toBox,
			current,
			assertAttached,
		};
	}

	test("typing and restyling a text move the arrow in the same undo step", () => {
		for (const patch of [
			{ text: "Hello and more" },
			{ font: "mono" as const },
			{ letterSpacing: 0.2 },
			{ lineHeight: 2 },
			{ backgroundColor: "#000000" },
		]) {
			const { store, actions, document, a, current, assertAttached } = scene();
			actions.updateTextLayer(a.id, patch, measured);
			assert.notEqual(current(), document);
			assertAttached();
			assert.equal(store.getState().past.length, 1);
			actions.undo();
			assert.equal(current(), document);
			actions.redo();
			assertAttached();
		}
	});

	test("an edit that changes nothing is no undo step", () => {
		const { store, actions, document, a, current } = scene();
		actions.updateTextLayer(a.id, { text: a.text, font: a.font }, measured);
		assert.equal(current(), document);
		assert.equal(store.getState().past.length, 0);
	});

	test("restyling several layers moves an arrow between two of them", () => {
		const { store, actions, document, a, b, box, current, assertAttached } =
			scene();
		actions.selectLayers([a.id, b.id, box.id]);
		actions.restyleSelectedLayers({ font: "mono" }, measured);
		assertAttached();
		assert.equal(store.getState().past.length, 1);
		actions.undo();
		assert.equal(current(), document);
	});

	test("a pasted style moves the arrow, and pasting it again does nothing", () => {
		const { store, actions, a, b, current, assertAttached } = scene();
		const copied = copyLayerStyle({ ...a, font: "mono", letterSpacing: 0.3 });
		actions.selectLayers([a.id, b.id]);
		actions.pasteLayerStyle(copied, measured);
		assertAttached();
		const pasted = current();
		actions.pasteLayerStyle(copied, measured);
		assert.equal(current(), pasted);
		assert.equal(store.getState().past.length, 1);
	});

	test("a box turned into a line lets go of its arrow where it is", () => {
		const { actions, document, box, toBox, current } = scene();
		const before = lineOf(document, toBox.id);
		actions.setShapeStyle(box.id, { shape: "ellipse" });
		assert.equal(lineOf(current(), toBox.id), before);
		actions.setShapeStyle(box.id, { shape: "line" });
		const after = lineOf(current(), toBox.id);
		assert.equal(after.endBinding, undefined);
		assert.equal(after.transform, before.transform);
		assert.equal(after.length, before.length);
	});

	test("fonts that load later move only arrows placed with the old size", () => {
		const { store, actions, document, a, pointing, current, assertAttached } =
			scene();
		const edited = { ...a, text: "Hello, world" };
		// Placed by the text's old size.
		actions.openDocument(
			{
				...document,
				layers: document.layers.map((layer) => (layer === a ? edited : layer)),
			},
			"project-1",
		);
		actions.followRemeasuredLayers(new Map([[edited, measured(a)]]), measured);
		assertAttached();
		assert.equal(store.getState().past.length, 0);

		// Left off by an earlier version.
		const off = {
			...document,
			layers: document.layers
				.filter((layer) => layer.type === "text" || layer.id === pointing.id)
				.map((layer) =>
					layer.id === pointing.id
						? { ...layer, transform: { ...layer.transform, x: 500 } }
						: layer,
				),
		};
		actions.openDocument(off, "project-2");
		actions.followRemeasuredLayers(
			new Map([[a, { halfWidth: 1, halfHeight: 1 }]]),
			measured,
		);
		assert.equal(current(), off);
	});
});

describe("resequenceStepBadges", () => {
	test("renumbers numeric badges in z-order", () => {
		const document = docWith(
			badgeLayer(100, "1"),
			badgeLayer(200, "3"),
			badgeLayer(300, "5"),
		);
		const next = resequenceStepBadges(document);
		assert.deepEqual(badgeTexts(next), ["1", "2", "3"]);
		const badges = next.layers as BoxShape[];
		assert.equal(badges[0].badgeText, undefined);
		assert.equal(badges[1].badgeText, "2");
		assert.equal(badges[2].badgeText, "3");
		assert.equal(resequenceStepBadges(next), next);
	});

	test("reletters alphabetic badges", () => {
		const document = docWith(
			badgeLayer(100, "A", "letters"),
			badgeLayer(200, "C", "letters"),
			badgeLayer(300, "F", "letters"),
		);
		assert.deepEqual(badgeTexts(resequenceStepBadges(document)), [
			"A",
			"B",
			"C",
		]);
	});

	test("preserves custom labels, hidden badges, and locked badges", () => {
		const document = docWith(
			badgeLayer(100, "1"),
			badgeLayer(200, "OK"),
			{ ...badgeLayer(300, "★"), hidden: true },
			{ ...badgeLayer(400, "3"), locked: true },
			badgeLayer(500, "5"),
		);
		const next = resequenceStepBadges(document);
		assert.deepEqual(badgeTexts(next), ["1", "OK", "★", "3", "2"]);
	});

	test("returns the same document when only custom labels exist", () => {
		const document = docWith(badgeLayer(100, "OK"), badgeLayer(200, "★"));
		assert.equal(resequenceStepBadges(document), document);
	});

	test("deleting a sequence badge auto-resequences remaining badges", () => {
		const document = docWith(
			badgeLayer(100, "1"),
			badgeLayer(200, "2"),
			badgeLayer(300, "3"),
		);
		const middle = document.layers[1];
		assert.deepEqual(badgeTexts(deleteLayer(document, middle.id)), ["1", "2"]);
		assert.deepEqual(badgeTexts(deleteLayers(document, [middle.id])), [
			"1",
			"2",
		]);
	});

	test("deleting a group of badges resequences remaining badges", () => {
		const document = docWith(
			badgeLayer(100, "1"),
			badgeLayer(200, "2"),
			badgeLayer(300, "3"),
		);
		const { document: grouped, groupId } = groupLayers(document, [
			document.layers[0].id,
			document.layers[1].id,
		]);
		assert.ok(groupId);
		assert.deepEqual(badgeTexts(deleteLayerGroup(grouped, groupId)), ["1"]);
	});

	test("countSequenceBadges counts only visible unlocked sequence badges", () => {
		const document = docWith(
			badgeLayer(100, "1"),
			badgeLayer(200, "2"),
			badgeLayer(300, "OK"),
			{ ...badgeLayer(400, "3"), hidden: true },
			{ ...badgeLayer(500, "4"), locked: true },
		);
		assert.equal(countSequenceBadges(document.layers), 2);
		assert.equal(countSequenceBadges([badgeLayer(100, "OK")]), 0);
	});

	test("resequences numeric and letter badges independently without hidden or locked slots", () => {
		const document = docWith(
			badgeLayer(100, "1", "numbers"),
			badgeLayer(200, "A", "letters"),
			{ ...badgeLayer(300, "7", "numbers"), hidden: true },
			{ ...badgeLayer(400, "Z", "letters"), locked: true },
			badgeLayer(500, "5", "numbers"),
			badgeLayer(600, "D", "letters"),
		);
		const next = resequenceStepBadges(document);
		assert.deepEqual(badgeTexts(next), ["1", "A", "7", "Z", "2", "B"]);
		const visible = next.layers.filter(
			(layer) => !layer.hidden && !layer.locked,
		) as BoxShape[];
		assert.deepEqual(
			visible
				.filter((layer) => layer.badgeSequence !== "letters")
				.map(shapeBadgeText),
			["1", "2"],
		);
		assert.deepEqual(
			visible
				.filter((layer) => layer.badgeSequence === "letters")
				.map(shapeBadgeText),
			["A", "B"],
		);
	});
});

describe("defaultLayerBox", () => {
	const base = createBlankDocument(1000, 800, "#FFFFFF");

	test("clamps empty and long text widths while using a fixed line height", () => {
		const text = createTextLayer(base, "x");
		const empty = defaultLayerBox({
			...text,
			text: "",
			fontSize: 20,
			maxWidth: 300,
		});
		assert.deepEqual(empty, { halfWidth: 10, halfHeight: 12 });

		const long = defaultLayerBox({
			...text,
			text: "x".repeat(100),
			fontSize: 20,
			maxWidth: 200,
		});
		assert.deepEqual(long, { halfWidth: 100, halfHeight: 12 });
	});

	test("uses the box or strokes extent for redaction layers", () => {
		const effect = { type: "solid", color: "#000000" } as const;
		const box = createRedactionBox(
			{ x: 0, y: 0, width: 50, height: 20 },
			effect,
		);
		assert.deepEqual(defaultLayerBox(box), {
			halfWidth: 25,
			halfHeight: 10,
		});
		const strokes = createRedactionStrokes(
			{ type: "pen", width: 8, points: [0, 0, 50, 50] },
			effect,
		);
		assert.deepEqual(defaultLayerBox(strokes), {
			halfWidth: 29,
			halfHeight: 29,
		});
	});

	test("covers drawing, spotlight, and loupe layers", () => {
		const drawing = createDrawingLayer({
			type: "pen",
			color: "#000000",
			width: 12,
			points: [0, 0, 100, 50],
		});
		assert.deepEqual(defaultLayerBox(drawing), {
			halfWidth: 56,
			halfHeight: 31,
		});
		const area = { x: 10, y: 20, width: 100, height: 80 };
		assert.deepEqual(defaultLayerBox(createSpotlightLayer(area)), {
			halfWidth: 50,
			halfHeight: 40,
		});
		assert.deepEqual(defaultLayerBox(createLoupeLayer(area)), {
			halfWidth: 50,
			halfHeight: 40,
		});
	});
});

describe("shape edits with bindings", () => {
	test("restyleShape sets, keeps, and clears bindings", () => {
		const line = arrowLayer(100, 100, 0, 200);
		const bound = restyleShape(line, {
			startBinding: { layerId: "a", anchor: "top" },
		}) as LineShape;
		assert.deepEqual(bound.startBinding, { layerId: "a", anchor: "top" });
		const kept = restyleShape(bound, { color: "#00ff00" }) as LineShape;
		assert.deepEqual(kept.startBinding, { layerId: "a", anchor: "top" });
		const cleared = restyleShape(kept, { startBinding: null }) as LineShape;
		assert.equal(cleared.startBinding, undefined);
		assert.equal("startBinding" in cleared, false);
	});

	test("flipShape strips bindings when flipping a line", () => {
		const line = {
			...arrowLayer(100, 100, 0, 200),
			startBinding: { layerId: "a", anchor: "right" as const },
			endBinding: { layerId: "b", anchor: "left" as const },
		};
		const flipped = flipShape(line, "horizontal") as LineShape;
		assert.equal(flipped.startBinding, undefined);
		assert.equal(flipped.endBinding, undefined);
	});

	test("setLineEndpoints updates endpoints and bindings in one edit", () => {
		const { document, a, arrow } = boundScene();
		const next = setLineEndpoints(
			document,
			arrow.id,
			{ x: 150, y: 100 },
			{ x: 350, y: 100 },
			{
				startBinding: { layerId: a.id, anchor: "right" },
				endBinding: null,
			},
		);
		const line = lineOf(next, arrow.id);
		assert.deepEqual(line.startBinding, { layerId: a.id, anchor: "right" });
		assert.equal(line.endBinding, undefined);
		assert.deepEqual(lineEndpoints(line), {
			start: { x: 150, y: 100 },
			end: { x: 350, y: 100 },
		});
		assert.equal(
			setLineEndpoints(
				next,
				arrow.id,
				{ x: 150, y: 100 },
				{ x: 350, y: 100 },
				{
					startBinding: { layerId: a.id, anchor: "right" },
					endBinding: null,
				},
			),
			next,
		);
		assert.equal(
			setLineEndpoints(document, a.id, { x: 0, y: 0 }, { x: 1, y: 0 }),
			document,
		);
	});
});

describe("legacy line JSON", () => {
	test("a line without bindings still passes isShapeLayer and parseSavedProject", () => {
		const arrow = arrowLayer(100, 100, 0.5, 200);
		const json = JSON.parse(JSON.stringify(arrow));
		assert.equal("startBinding" in json, false);
		assert.equal(isShapeLayer(json), true);

		const document = docWith(arrow);
		const saved = JSON.stringify({
			version: PROJECT_VERSION,
			createdAt: 1,
			updatedAt: 2,
			document,
		});
		const parsed = parseSavedProject(saved);
		assert.ok(parsed);
		assert.deepEqual(parsed.document.layers[0], arrow);
	});

	test("isConnectorBinding validates layer ids and anchors", () => {
		assert.equal(isConnectorBinding({ layerId: "a", anchor: "right" }), true);
		assert.equal(isConnectorBinding({ layerId: "", anchor: "right" }), false);
		assert.equal(isConnectorBinding({ layerId: "a", anchor: "nope" }), false);
		assert.equal(isConnectorBinding({ layerId: "a" }), false);
		assert.equal(isConnectorBinding(null), false);
	});

	test("isShapeLayer validates bindings on lines and rejects them on boxes", () => {
		const arrow = arrowLayer(100, 100, 0, 200);
		assert.equal(
			isShapeLayer({
				...arrow,
				startBinding: { layerId: "a", anchor: "right" },
			}),
			true,
		);
		assert.equal(
			isShapeLayer({
				...arrow,
				startBinding: { layerId: "", anchor: "right" },
			}),
			false,
		);
		assert.equal(
			isShapeLayer({
				...arrow,
				startBinding: { layerId: "a", anchor: "nope" },
			}),
			false,
		);
		const box = boxLayer(100, 100);
		assert.equal(
			isShapeLayer({
				...box,
				startBinding: { layerId: "a", anchor: "right" },
			}),
			false,
		);
	});
});
