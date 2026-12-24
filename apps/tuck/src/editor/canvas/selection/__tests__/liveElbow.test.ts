/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { createBlankDocument, findLayer } from "../../../document/document";
import { toDocumentSpace } from "../../../document/geometry";
import { setLayerControl } from "../../../layers/layer";
import {
	defaultLayerBox,
	recomputeBoundLines,
} from "../../../layers/shape/connectorBindings";
import {
	elbowRouteInLayer,
	elbowStub,
	type LineFrame,
	type LineSide,
	lineFrame,
} from "../../../layers/shape/elbowRoute";
import {
	createShapeLayer,
	isLine,
	type LineShape,
	lineBend,
} from "../../../layers/shape/shape";
import { shapeBox } from "../../../layers/shape/shapeGeometry";
import {
	type LiveTransform,
	liveBoundLinePose,
	liveElbowFrameOf,
} from "../liveTransform";

const STROKE = 4;
const STUB = elbowStub(STROKE);
const START = { x: 503.7, y: 411.3 };
const SIZE = 80;
const PORTS = {
	left: { x: -SIZE / 2, y: 0 },
	right: { x: SIZE / 2, y: 0 },
	top: { x: 0, y: -SIZE / 2 },
	bottom: { x: 0, y: SIZE / 2 },
};
const SIDES = ["left", "right", "top", "bottom"] as const;

function boxAt(id: string, x: number, y: number) {
	return {
		...createShapeLayer(
			"rectangle",
			{ x, y, rotation: 0, width: SIZE, height: SIZE },
			{ color: "#000000", strokeWidth: 2 },
		),
		id,
	};
}

// The end's port lands at `offset` from the start's.
function connected(
	offset: { x: number; y: number },
	bend: number,
	startSide: LineSide,
	endSide: LineSide,
) {
	const start = boxAt(
		"start",
		START.x - PORTS[startSide].x,
		START.y - PORTS[startSide].y,
	);
	const end = boxAt(
		"end",
		START.x + offset.x - PORTS[endSide].x,
		START.y + offset.y - PORTS[endSide].y,
	);
	const line = {
		...createShapeLayer(
			"line",
			{ x: 0, y: 0, rotation: 0, width: 100, height: 0 },
			{
				color: "#000000",
				strokeWidth: STROKE,
				routing: "elbow",
				bend,
				startBinding: { layerId: "start", anchor: startSide },
				endBinding: { layerId: "end", anchor: endSide },
			},
		),
		id: "line",
	};
	const document = recomputeBoundLines(
		{
			...createBlankDocument(1000, 1000, "#FFFFFF"),
			layers: [start, end, line],
		},
		["start", "end"],
		defaultLayerBox,
	);
	const saved = findLayer(document, "line");
	assert.ok(saved?.type === "shape" && isLine(saved));
	return { start, end, line: saved };
}

function cornersOf(
	transform: LineShape["transform"],
	halfLength: number,
	bend: number,
	frame: LineFrame,
) {
	return elbowRouteInLayer(halfLength, STROKE, bend, frame).points.map(
		(point) => toDocumentSpace(transform, point),
	);
}

// The parts of `LiveTransform` a line reads while its end's shape is dragged.
function dragging({ transform }: ReturnType<typeof boxAt>): LiveTransform {
	const held = (value: unknown) => ({ value });
	return {
		activeId: held("end"),
		duplicating: held(false),
		elbow: held(null),
		x: held(transform.x),
		y: held(transform.y),
		scaleX: held(transform.scaleX),
		scaleY: held(transform.scaleY),
		rotation: held(transform.rotation),
		halfWidth: held(SIZE / 2),
		halfHeight: held(SIZE / 2),
	} as unknown as LiveTransform;
}

const offsets = [0, STUB / 2, STUB, STUB * 2, 150].flatMap((base) =>
	[0, 0.5, 1].flatMap((nudge) => [base + nudge, -base - nudge]),
);

describe("a live elbow", () => {
	test("is drawn where it's saved when its shape stops level with something", () => {
		let checked = 0;
		for (const startSide of SIDES) {
			for (const endSide of SIDES) {
				const before = connected({ x: 211, y: 97 }, 0, startSide, endSide);
				for (const x of offsets) {
					for (const y of offsets) {
						if (x === 0 && y === 0) continue;
						for (const bend of [0, y / 2, -x / 2]) {
							const after = connected({ x, y }, bend, startSide, endSide);
							const live = dragging(after.end);
							const pose = liveBoundLinePose(
								live,
								"line",
								before.line.transform,
								before.line.length,
								{
									start: {
										id: "start",
										anchor: startSide,
										transform: before.start.transform,
										box: shapeBox(before.start),
									},
									end: {
										id: "end",
										anchor: endSide,
										transform: before.end.transform,
										box: shapeBox(before.end),
									},
								},
							);
							assert.ok(pose);
							const shown = cornersOf(
								pose.transform,
								pose.halfLength,
								bend,
								liveElbowFrameOf(
									live,
									"line",
									lineFrame(before.line),
									pose.transform.rotation,
								),
							);
							const saved = cornersOf(
								after.line.transform,
								after.line.length / 2,
								lineBend(after.line),
								lineFrame(after.line),
							);
							assert.equal(shown.length, saved.length);
							shown.forEach((point, i) => {
								assert.ok(
									Math.hypot(point.x - saved[i].x, point.y - saved[i].y) < 1e-6,
									`${startSide}-${endSide} ${x},${y} bend ${bend}`,
								);
							});
							checked++;
						}
					}
				}
			}
		}
		assert.ok(checked > 10_000);
	});

	test("keeps the bend the pointer gave while its run is held off an end", () => {
		const { line } = connected({ x: -12, y: -300 }, 0, "left", "right");
		const frame = lineFrame(line);
		const half = line.length / 2;
		for (const pointer of [-149.996, -150, -150.004, 149.996, 150.004, 3]) {
			const { bendAxis } = elbowRouteInLayer(half, STROKE, 0, frame);
			assert.ok(bendAxis);
			const saved = setLayerControl(line, {
				x: bendAxis.x * pointer,
				y: bendAxis.y * pointer,
			}) as LineShape;
			assert.equal(lineBend(saved), Math.round(pointer * 100) / 100);
			const shown = cornersOf(line.transform, half, pointer, frame);
			const drawn = cornersOf(saved.transform, half, lineBend(saved), frame);
			shown.forEach((point, i) => {
				assert.ok(
					Math.hypot(point.x - drawn[i].x, point.y - drawn[i].y) < 1e-6,
				);
			});
		}
	});
});
