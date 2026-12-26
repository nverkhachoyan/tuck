/// <reference types="node" />
import assert from "node:assert/strict";
import { beforeEach, expect, jest, test } from "@jest/globals";
import type { ReactNode } from "react";
import * as reanimated from "react-native-reanimated";
import { AlphaType, ColorType, Fill, Group, Skia } from "react-native-skia";
import { SkiaSGRoot } from "react-native-skia/lib/module/sksg/Reconciler";
import { createBlankDocument } from "../../../document/document";
import { identityTransform } from "../../../layers/base";
import { createDrawingLayer } from "../../../layers/drawing/drawing";
import { taperWidths } from "../../../layers/drawing/penWidths";
import {
	type CutStroke,
	createImageLayer,
	type ImageLayer,
} from "../../../layers/image/image";
import { LayerContent } from "../../../layers/LayerContent";
import { toTransformList } from "../../../layers/layerTransform";
import {
	createShapeLayer,
	type ShapeKind,
	type ShapeStyle,
} from "../../../layers/shape/shape";
import {
	useDecodedFills,
	useDecodedImage,
} from "../../../render/useDecodedImage";
import type { CanvasTool } from "../../input/canvasTool";
import { shapeFromDrag } from "../../selection/shapeDrag";
import { strokeRendererOf } from "../strokeRenderers";
import { dragEnds, type LiveStroke } from "../strokeTypes";

jest.mock("../../../render/useDecodedImage");

const SIZE = 120;
const ACROSS = [20, 50, 100, 50];
const DOWN = [60, 20, 60, 100];
const TILTED = [
	[15, 20, 80, 70],
	[100, 105, 45, 40],
];
const cyan: ImageLayer = {
	...createImageLayer(
		createBlankDocument(SIZE, SIZE, "#FFFFFF"),
		"cyan.png",
		SIZE,
		SIZE,
		true,
	),
	transform: { ...identityTransform, x: SIZE / 2, y: SIZE / 2 },
};

// Reanimated's own mock returns derived values Skia doesn't take for shared ones.
function mutable<T>(value: T) {
	return { value, _isReanimatedSharedValue: true } as never;
}

// As Worklets does in development to what it hands to the UI thread.
function frozen<T>(value: T): T {
	if (typeof value !== "object" || value === null) return value;
	Object.values(value).forEach(frozen);
	return Object.freeze(value);
}

function cyanImage() {
	const surface = Skia.Surface.MakeOffscreen(SIZE, SIZE);
	assert.ok(surface);
	surface.getCanvas().drawColor(Skia.Color("#00C8C8"));
	return surface.makeImageSnapshot();
}

beforeEach(() => {
	jest
		.spyOn(reanimated, "useDerivedValue")
		.mockImplementation((updater) => mutable(updater()));
	jest.mocked(useDecodedImage).mockReturnValue(cyanImage());
	jest.mocked(useDecodedFills).mockReturnValue(new Map());
});

async function pixelsOf(node: ReactNode) {
	const root = new SkiaSGRoot(Skia as never);
	await root.render(
		<Group>
			<Fill color="white" />
			{node}
		</Group>,
	);
	const surface = Skia.Surface.MakeOffscreen(SIZE, SIZE);
	assert.ok(surface);
	root.drawOnCanvas(surface.getCanvas());
	surface.flush();
	const pixels = surface.makeImageSnapshot().readPixels(0, 0, {
		width: SIZE,
		height: SIZE,
		colorType: ColorType.RGBA_8888,
		alphaType: AlphaType.Unpremul,
	});
	assert.ok(pixels);
	return pixels;
}

// Two that cross, the second begun before the document has the first.
function crossing(
	tool: CanvasTool,
	landedId = 0,
	strokes = [ACROSS, DOWN],
): LiveStroke {
	const places = [[], ...strokes].map((points, id) => ({
		id: mutable(id),
		points: mutable(points),
		shares: mutable([]),
	}));
	return { tool, places, ...places[2], landedId } as unknown as LiveStroke;
}

function inPixels(points: number[]) {
	return points.map((value) => value - SIZE / 2);
}

test.each<[string, Omit<CutStroke, "points">]>([
	["hard", { type: "eraser", width: 20 }],
	["soft", { type: "eraser", width: 20, feather: 6 }],
])("draws %s cuts that cross as they'll land", async (_, brush) => {
	const tool: CanvasTool = { type: "cutBrush", layerId: cyan.id, brush };
	const cut = (layer: ImageLayer, landedId: number) =>
		pixelsOf(
			<Group transform={[{ translateX: SIZE / 2 }, { translateY: SIZE / 2 }]}>
				{strokeRendererOf(tool).renderInLayer?.({
					layer,
					stroke: crossing(tool, landedId),
					tool,
					onImageError: () => {},
				} as never)}
			</Group>,
		);
	const first = { ...brush, points: inPixels(ACROSS) };
	const second = { ...brush, points: inPixels(DOWN) };
	const landed = await pixelsOf(
		<Group transform={[{ translateX: SIZE / 2 }, { translateY: SIZE / 2 }]}>
			<LayerContent
				layer={{ ...cyan, maskStrokes: [first, second] }}
				onImageError={() => {}}
			/>
		</Group>,
	);

	expect(landed).not.toEqual(await cut(cyan, 2));
	expect(await cut(cyan, 0)).toEqual(landed);
	expect(await cut({ ...cyan, maskStrokes: [first] }, 1)).toEqual(landed);
});

test("draws Heal's marks that cross as they'll land", async () => {
	// The mock ends the pulse at once. A mark lands at the opacity it starts from.
	jest.spyOn(reanimated, "withRepeat").mockReturnValue(0.55);
	const mark = { type: "pen" as const, width: 20 };
	const [first, second] = [ACROSS, DOWN].map((points) => ({ ...mark, points }));
	const marks = (filling: (typeof first)[], landedId: number) => {
		const tool = { type: "fillBrush", width: 20, filling } as CanvasTool;
		return pixelsOf(
			strokeRendererOf(tool).renderNewLayer?.(
				crossing(tool, landedId),
				tool,
				mutable(1),
			),
		);
	};
	const landed = await marks([first, second], 2);

	expect(landed).not.toEqual(await marks([], 2));
	expect(await marks([], 0)).toEqual(landed);
	expect(await marks([first], 1)).toEqual(landed);
});

test.each<[string, ShapeKind, Partial<ShapeStyle>]>([
	["see-through boxes", "rectangle", { fillMode: "tinted" }],
	["elbow arrows", "arrow", { routing: "elbow" }],
])("draws %s that cross as they'll land", async (_, shape, extra) => {
	const style: ShapeStyle = { color: "#C81E1E", strokeWidth: 6, ...extra };
	const tool: CanvasTool = { type: "drawShape", shape, style };
	const live = await pixelsOf(
		strokeRendererOf(tool).renderNewLayer?.(
			crossing(tool, 0, TILTED),
			tool,
			mutable(1),
			{ width: SIZE, height: SIZE },
		),
	);
	const landed = await pixelsOf(
		TILTED.map((points) => {
			const layer = createShapeLayer(
				shape,
				shapeFromDrag(shape, ...dragEnds(points)),
				style,
			);
			return (
				<Group key={layer.id} transform={toTransformList(layer.transform)}>
					<LayerContent layer={layer} onImageError={() => {}} />
				</Group>
			);
		}),
	);

	expect(live).toEqual(landed);
});

// Mounted only once the stroke has points, as a slow canvas does.
test("draws a tapered line already begun as it'll land", async () => {
	jest
		.spyOn(reanimated, "useSharedValue")
		.mockImplementation((initial) => mutable(frozen(initial)));
	const brush = { type: "pen" as const, color: "#C81E1E", width: 8 };
	const shares = Array.from({ length: 20 }, (_, i) => 1 - i / 50);
	const points = shares.flatMap((_, i) => [12 + i * 5, 60 + (i % 9)]);
	const tool: CanvasTool = { type: "draw", brush, tapered: true };
	const stroke = {
		tool,
		places: [
			{ id: mutable(1), points: mutable(points), shares: mutable(shares) },
		],
		landedId: 0,
	} as unknown as LiveStroke;
	const live = await pixelsOf(
		strokeRendererOf(tool).renderNewLayer?.(stroke, tool, mutable(1)),
	);
	const widths = taperWidths(points, shares, brush.width);
	const layer = createDrawingLayer({ ...brush, points, widths });
	const landed = await pixelsOf(
		<Group transform={toTransformList(layer.transform)}>
			<LayerContent layer={layer} onImageError={() => {}} />
		</Group>,
	);

	expect(live).toEqual(landed);
});
