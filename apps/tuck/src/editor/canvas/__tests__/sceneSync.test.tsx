/// <reference types="node" />
import assert from "node:assert/strict";
import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { renderHook } from "@testing-library/react-native";
import { useEffect, useMemo, useRef } from "react";
import type { SharedValue } from "react-native-reanimated";
import * as reanimated from "react-native-reanimated";
import { AlphaType, ColorType, Group, Skia } from "react-native-skia";
import { SkiaSGRoot } from "react-native-skia/lib/module/sksg/Reconciler";
import * as worklets from "react-native-worklets";
import {
	createBlankDocument,
	type EditorDocument,
	findLayer,
} from "../../document/document";
import type { Transform } from "../../document/geometry";
import { createDrawingLayer } from "../../layers/drawing/drawing";
import {
	eraseStroke,
	eraseWholeStrokes,
} from "../../layers/drawing/drawingEdits";
import type { Layer } from "../../layers/layer";
import {
	resizeBox,
	transformLayer,
	transformLayers,
} from "../../layers/layerEdits";
import { createLoupeLayer } from "../../layers/loupe/loupe";
import {
	createRedactionBox,
	createRedactionStrokes,
	effectSize,
	type RedactionBox,
	type RedactionEffect,
} from "../../layers/redaction/redaction";
import {
	defaultLayerBox,
	recomputeBoundLines,
} from "../../layers/shape/connectorBindings";
import { createShapeLayer, type ShapeStyle } from "../../layers/shape/shape";
import { addShape } from "../../layers/shape/shapeEdits";
import { addStroke, recenterDrawing } from "../../layers/strokes";
import { EditorScene } from "../EditorScene";
import type { CanvasTool } from "../input/canvasTool";
import { placeStroke } from "../input/strokePlaces";
import { layerBounds } from "../selection/layerBounds";
import { layerTargets } from "../selection/layerTargets";
import {
	type LiveTransform,
	measureLiveElbow,
	noteCommitted,
	SELECTION_GROUP_ID,
	SyncSelection,
	useLiveTransform,
} from "../selection/liveTransform";
import { NO_LAYERS, useSelectionFrame } from "../selection/useSelectionFrame";
import type { LiveStroke } from "../strokes/strokeTypes";
import { useEraseTracking } from "../strokes/useEraseTracking";
import { SyncViewport, useShownViewport } from "../viewport/shownViewport";
import type { DocumentViewport } from "../viewport/viewport";

const WIDTH = 240;
const HEIGHT = 120;
const HIDDEN = "#FF0000";
const secret = createShapeLayer(
	"rectangle",
	{ x: 60, y: 60, width: 20, height: 20, rotation: 0 },
	{ color: HIDDEN, strokeWidth: 12 },
);
const redaction = createRedactionBox(
	{ x: 35, y: 35, width: 50, height: 50 },
	{ type: "solid", color: "#000000" },
) as RedactionBox;

// The UI thread: queued jobs run when a frame does, then mappers until they settle.
let jobs: (() => void)[] = [];
const mappers = new Map<number, () => void>();
let nextMapper = 1;

const ignore = () => {};

function runFrame() {
	const queue = jobs;
	jobs = [];
	for (const job of queue) job();
	for (let pass = 0; pass < 4; pass++) {
		for (const mapper of [...mappers.values()]) mapper();
	}
}

function mutable<T>(value: T) {
	const shared = {
		value,
		_isReanimatedSharedValue: true,
		modify: (change: (value: T) => T) => {
			shared.value = change(shared.value);
		},
	};
	return shared as never;
}

const nothingSent: SharedValue<number> = mutable(0);

beforeEach(() => {
	// Skia's own reconciler renders outside any `act`.
	Object.assign(global, { IS_REACT_ACT_ENVIRONMENT: false });
	jobs = [];
	mappers.clear();
	jest.spyOn(worklets, "scheduleOnUI").mockImplementation(((
		job: (...args: unknown[]) => void,
		...args: unknown[]
	) => {
		jobs.push(() => job(...args));
	}) as never);
	jest.spyOn(reanimated, "makeMutable").mockImplementation(mutable);
	jest.spyOn(reanimated, "startMapper").mockImplementation((mapper) => {
		const id = nextMapper++;
		mappers.set(id, mapper);
		return id;
	});
	jest.spyOn(reanimated, "stopMapper").mockImplementation((id) => {
		mappers.delete(id);
	});
	jest.spyOn(reanimated, "useSharedValue").mockImplementation(((
		initial: unknown,
	) => {
		const ref = useRef<never | null>(null);
		ref.current ??= mutable(initial);
		return ref.current;
	}) as never);
	// As Reanimated has it: a new closure is taken up only in a passive effect.
	jest.spyOn(reanimated, "useDerivedValue").mockImplementation(((
		updater: () => unknown,
	) => {
		const ref = useRef<{ value: unknown } | null>(null);
		ref.current ??= mutable(updater()) as { value: unknown };
		const derived = ref.current;
		useEffect(() => {
			const id = nextMapper++;
			mappers.set(id, () => {
				derived.value = updater();
			});
			return () => {
				mappers.delete(id);
			};
		});
		return derived;
	}) as never);
});

function at<T extends Layer>(layer: T, dx: number): T {
	const transform: Transform = {
		...layer.transform,
		x: layer.transform.x + dx,
	};
	return { ...layer, transform };
}

function filled(
	x: number,
	size: number,
	strokeWidth: number,
	style: Partial<ShapeStyle>,
) {
	return createShapeLayer(
		"rectangle",
		{ x, y: 60, width: size, height: size, rotation: 0 },
		{ color: "#000000", strokeWidth, ...style },
	);
}

function documentOf(...layers: Layer[]): EditorDocument {
	return { ...createBlankDocument(WIDTH, HEIGHT, "#FFFFFF"), layers };
}

async function openCanvas(
	document: EditorDocument,
	selectedId: string | null | readonly string[],
	{
		stroke = null,
		zoom = 1,
	}: { stroke?: LiveStroke | null; zoom?: number } = {},
) {
	const root = new SkiaSGRoot(Skia as never);
	const app = await renderHook(
		(props: {
			document: EditorDocument;
			selectedId: string | null | readonly string[];
		}) => {
			const live = useLiveTransform();
			const ids = [props.selectedId ?? []].flat();
			const selected = props.document.layers.filter((layer) =>
				ids.includes(layer.id),
			);
			const { selectionFrame } = useSelectionFrame({
				document: props.document,
				selectionRule: "transforms",
				selectedLayer: selected[0],
				selectedLayers: selected.length > 0 ? selected : NO_LAYERS,
				live,
			} as Parameters<typeof useSelectionFrame>[0]);
			return { live, selectionFrame, document: props.document };
		},
		{ initialProps: { document, selectedId } },
	);
	const readPixels = async () => {
		const surface = Skia.Surface.MakeOffscreen(WIDTH, HEIGHT);
		assert.ok(surface);
		root.drawOnCanvas(surface.getCanvas());
		surface.flush();
		const pixels = await surface.makeImageSnapshot().readPixels(0, 0, {
			width: WIDTH,
			height: HEIGHT,
			colorType: ColorType.RGBA_8888,
			alphaType: AlphaType.Unpremul,
		});
		assert.ok(pixels);
		return pixels;
	};
	const paint = async () => {
		const pixels = await readPixels();
		let left = WIDTH;
		let right = 0;
		let hidden = 0;
		for (let i = 0; i < pixels.length; i += 4) {
			const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
			if (r - g > 100 && r - b > 100) hidden++;
			if (r + g + b > 0) continue;
			const x = (i / 4) % WIDTH;
			left = Math.min(left, x);
			right = Math.max(right, x + 1);
		}
		// To the ten, as the selection's outline covers its edges.
		const width = Math.round((right - left) / 10) * 10;
		return { hidden, center: (left + right) / 2, width };
	};
	const redAt = async (points: readonly (readonly [number, number])[]) => {
		const pixels = await readPixels();
		return points.map(([x, y]) => {
			const i = (y * WIDTH + x) * 4;
			return pixels[i] - pixels[i + 1] > 100;
		});
	};
	// Skia's tree, up to its first drawn frame: its passive effects haven't run.
	const drawTree = async (shownStroke = stroke) => {
		const { live, selectionFrame, document } = app.result.current;
		await root.render(
			<Group transform={[{ scale: zoom }]}>
				<EditorScene
					document={document}
					selectedLayerId={selectionFrame.id}
					selectedLayers={[]}
					draft={null}
					viewScale={mutable(1)}
					settledScale={1}
					live={live}
					stroke={shownStroke}
					outlinedLayer={null}
					groupMembers={[]}
					marquee={
						{ active: mutable(false), replaces: mutable(false) } as never
					}
					adjusting={null}
					cuttingOutId={null}
					dimmedIds={new Set()}
					regions={[]}
					onImageError={() => {}}
				/>
				<SyncSelection
					live={live}
					frame={selectionFrame}
					sent={nothingSent}
					landed={0}
					undos={0}
					selectDragged={ignore}
					reselected={0}
				/>
			</Group>,
		);
		runFrame();
		return paint();
	};
	await drawTree();
	await new Promise((resolve) => setTimeout(resolve, 20));
	runFrame();
	return {
		live: app.result.current.live as LiveTransform,
		readPixels,
		paint,
		redAt,
		drawTree,
		// The app's tree commits, and Skia's hasn't yet.
		commit: async (
			document: EditorDocument,
			selectedId: string | null | readonly string[],
		) => {
			await app.rerender({ document, selectedId });
			runFrame();
			return paint();
		},
	};
}

const OLD = { hidden: 0, center: 60, width: 50 };
const NEW = { hidden: 0, center: 120, width: 50 };

describe("a document change that isn't a drag", () => {
	test.each([
		["the layer under a redaction", secret.id],
		["the redaction", redaction.id],
	])(
		"draws with %s selected only once Skia has the whole of it",
		async (_, id) => {
			const canvas = await openCanvas(documentOf(secret, redaction), id);
			expect(await canvas.paint()).toEqual(OLD);
			const moved = documentOf(at(secret, 60), at(redaction, 60));
			expect(await canvas.commit(moved, id)).toEqual(OLD);
			expect(await canvas.drawTree()).toEqual(NEW);
		},
	);

	test("resizes a redaction it also deselects in the frame that moves it", async () => {
		const small = { ...at(redaction, -20), width: 10 };
		const canvas = await openCanvas(documentOf(secret, small), small.id);
		const canvasAfter = documentOf(secret, { ...redaction });
		await canvas.commit(canvasAfter, secret.id);
		expect(await canvas.drawTree()).toEqual(OLD);
	});

	test.each([
		["fill", { fillMode: "filled" as const }],
		["fill and outline", { fillMode: "filled" as const, fill: "#010101" }],
	])(
		"resizes a shape with a %s it also deselects in the frame that moves it",
		async (_, style) => {
			const shape = filled(60, 50, 12, style);
			const small = { ...shape, ...filled(40, 10, 4, style), id: shape.id };
			const canvas = await openCanvas(documentOf(secret, small), small.id);
			await canvas.commit(documentOf(secret, shape), secret.id);
			expect(await canvas.drawTree()).toEqual(OLD);
		},
	);

	test("resizes the connector of a shape along with the shape it deselects", async () => {
		const gray = { color: "#CCCCCC", fillMode: "filled" as const };
		const shape = filled(30, 20, 4, gray);
		const wide = { ...shape, width: 120 } as typeof shape;
		const target = filled(220, 50, 4, gray);
		const line = createShapeLayer(
			"line",
			{ x: 0, y: 0, width: 1, height: 0, rotation: 0 },
			{
				color: HIDDEN,
				strokeWidth: 4,
				startBinding: { layerId: shape.id, anchor: "right" },
				endBinding: { layerId: target.id, anchor: "left" },
			},
		);
		const connected = (box: typeof shape) =>
			recomputeBoundLines(
				documentOf(box, target, line),
				[box.id],
				defaultLayerBox,
			);
		const lineOf = async (box: typeof shape, selectedId: string) =>
			(await (await openCanvas(connected(box), selectedId)).paint()).hidden;
		const long = await lineOf(shape, shape.id);
		const short = await lineOf(wide, target.id);
		expect(long - short).toBeGreaterThan(150);

		const canvas = await openCanvas(connected(shape), shape.id);
		await canvas.commit(connected(wide), target.id);
		expect((await canvas.drawTree()).hidden).toBe(short);
		await canvas.commit(connected(shape), shape.id);
		expect((await canvas.drawTree()).hidden).toBe(long);
	});
});

describe("an attached elbow", () => {
	const gray = { color: "#CCCCCC", fillMode: "filled" as const };
	const boxAt = (id: string, x: number, y: number) => {
		const box = { ...filled(x, 20, 2, gray), id };
		return { ...box, transform: { ...box.transform, y } };
	};
	const left = boxAt("left", 20, 20);
	const right = boxAt("right", 200, 20);
	const rightAt = (y: number) => boxAt("right", 200, y);
	const line = createShapeLayer(
		"line",
		{ x: 0, y: 0, width: 1, height: 0, rotation: 0 },
		{
			color: HIDDEN,
			strokeWidth: 4,
			routing: "elbow",
			bend: 0,
			startBinding: { layerId: left.id, anchor: "right" },
			endBinding: { layerId: right.id, anchor: "left" },
		},
	);
	const connected = (target: typeof right) =>
		recomputeBoundLines(
			documentOf(left, target, line),
			[left.id, target.id],
			defaultLayerBox,
		);
	// On the start's leg, the middle run, the end's leg, and the line between the ends.
	const legs = [
		[60, 20],
		[110, 42],
		[160, 100],
		[70, 40],
	] as const;
	const stepped = [true, true, true, false];

	test("is routed again as its shape moves, and lands where it was shown", async () => {
		const canvas = await openCanvas(connected(right), right.id);
		expect(await canvas.redAt(legs)).toEqual([true, false, false, false]);
		canvas.live.heldId.value = right.id;
		canvas.live.y.value = 100;
		runFrame();
		expect(await canvas.redAt(legs)).toEqual(stepped);
		canvas.live.heldId.value = null;
		await canvas.commit(connected(rightAt(100)), right.id);
		expect(await canvas.redAt(legs)).toEqual(stepped);
		await canvas.drawTree();
		expect(await canvas.redAt(legs)).toEqual(stepped);
	});

	test("lets go of its shapes while it's moved, and follows its bend", async () => {
		const canvas = await openCanvas(connected(rightAt(100)), line.id);
		expect(await canvas.redAt(legs)).toEqual(stepped);
		const { live } = canvas;
		const elbow = live.elbow.value;
		assert.ok(elbow);
		live.elbow.value = { ...elbow, bend: 30 };
		measureLiveElbow(live);
		runFrame();
		expect(
			await canvas.redAt([
				[110, 42],
				[140, 42],
			]),
		).toEqual([false, true]);
		live.elbow.value = elbow;
		live.y.value += 10;
		measureLiveElbow(live);
		runFrame();
		// Free ends this far apart sideways leave upright, into a level run.
		expect(
			await canvas.redAt([
				[60, 70],
				[150, 70],
				[60, 30],
			]),
		).toEqual([true, true, false]);
	});
});

describe("a drag", () => {
	test("stays where it was let go until and after its document is drawn", async () => {
		const canvas = await openCanvas(documentOf(redaction), redaction.id);
		canvas.live.heldId.value = redaction.id;
		canvas.live.x.value += 60;
		runFrame();
		expect(await canvas.paint()).toEqual(NEW);
		canvas.live.heldId.value = null;
		const moved = documentOf(at(redaction, 60));
		expect(await canvas.commit(moved, redaction.id)).toEqual(NEW);
		expect(await canvas.drawTree()).toEqual(NEW);
	});

	test("keeps its pose while held, through a commit", async () => {
		const canvas = await openCanvas(documentOf(redaction), redaction.id);
		canvas.live.heldId.value = redaction.id;
		canvas.live.x.value += 60;
		const renamed = documentOf({ ...redaction });
		expect(await canvas.commit(renamed, redaction.id)).toEqual(NEW);
		expect(await canvas.drawTree()).toEqual(NEW);
		expect(canvas.live.halfWidth.value).toBe(layerBounds(redaction).halfWidth);
	});
});

describe("a document that commits while a second drag is running", () => {
	const strokes = createRedactionStrokes(
		{ type: "pen", width: 24, points: [50, 60, 70, 60] },
		{ type: "blur", radius: 4 },
	);

	const shape = (
		kind: "line" | "callout",
		style: Partial<ShapeStyle> = {},
		rotation = 0,
	) =>
		createShapeLayer(
			kind,
			{ x: 75, y: 55, width: 40, height: 20, rotation },
			{ color: "#000000", strokeWidth: 4, ...style },
		);
	const loupe = (source?: { x: number; y: number }) =>
		createLoupeLayer({ x: 75, y: 45, width: 30, height: 30 }, { source });

	test.each([
		["a straight line in a group", shape("line"), true],
		[
			"a curved line in a group",
			shape("line", { routing: "curved", bend: 12 }),
			true,
		],
		[
			"an elbow in a group",
			shape("line", { routing: "elbow", bend: 6 }, Math.PI / 6),
			true,
		],
		[
			"a callout in a group",
			{ ...shape("callout"), tail: { x: -10, y: 24 } },
			true,
		],
		["a loupe in a group", loupe({ x: -30, y: 4 }), true],
		["a loupe without a source of its own in a group", loupe(), true],
		["a redaction alone", redaction, false],
		["a redaction in a group", redaction, true],
		["blurred strokes alone", strokes, false],
		["blurred strokes in a group", strokes, true],
	])("leaves %s with the drag", async (_, layer, grouped) => {
		const document = documentOf(secret, layer);
		const selected = grouped ? [secret.id, layer.id] : layer.id;
		const canvas = await openCanvas(document, selected);
		const { live } = canvas;
		const held = grouped ? SELECTION_GROUP_ID : layer.id;
		const dragTo = (dx: number, scale: number) => {
			live.heldId.value = held;
			live.x.value += dx;
			live.scaleX.value = scale;
			live.scaleY.value = scale;
			runFrame();
		};
		const { x, y } = live.coversFrom.value.transform;
		dragTo(30, 1.5);
		noteCommitted(live);
		live.heldId.value = null;
		dragTo(30, 2);
		const dragged = await canvas.readPixels();

		const first = grouped
			? transformLayers(
					document,
					[secret.id, layer.id],
					{ pivot: { x, y }, dx: 30, dy: 0, scale: 1.5, rotation: 0 },
					layerBounds,
				)
			: transformLayer(
					document,
					layer.id,
					{
						...layer.transform,
						x: layer.transform.x + 30,
						scaleX: 1.5,
						scaleY: 1.5,
					},
					layerBounds,
				);
		await canvas.commit(first, selected);
		await canvas.drawTree();
		expect(await canvas.readPixels()).toEqual(dragged);
	});
});

describe("a redaction dragged larger along with what it hides", () => {
	const middle = { x: 120, y: 60 };
	const stripes = [-9, -3, 3, 9].map((dx) => ({
		...createShapeLayer(
			"rectangle",
			{ x: middle.x + dx, y: middle.y, width: 3, height: 20, rotation: 0 },
			{ color: "#000000", strokeWidth: 0, fillMode: "filled" },
		),
	}));
	const shapes = {
		box: (effect: RedactionEffect) =>
			createRedactionBox({ x: 100, y: 48, width: 40, height: 24 }, effect),
		strokes: (effect: RedactionEffect) =>
			createRedactionStrokes(
				{ type: "pen", width: 24, points: [106, 60, 134, 60] },
				effect,
			),
	};
	const blur: RedactionEffect = { type: "blur", radius: 4 };
	const pixels: RedactionEffect = { type: "pixelate", size: 10 };

	function drag(live: LiveTransform, scale: number) {
		live.heldId.value = SELECTION_GROUP_ID;
		live.scaleX.value = scale;
		live.scaleY.value = scale;
		runFrame();
	}
	function release(live: LiveTransform) {
		noteCommitted(live);
		live.heldId.value = null;
	}
	const saved = (document: EditorDocument, ids: string[], scale: number) =>
		transformLayers(
			document,
			ids,
			{
				pivot: middle,
				dx: 0,
				dy: 0,
				scale,
				rotation: 0,
			},
			layerBounds,
		);
	// Along the middle, clear of the selection's outline and the redaction's edges.
	const across = (pixels: ArrayLike<number>) =>
		Array.from(
			{ length: 21 },
			(_, i) => pixels[(middle.y * WIDTH + middle.x - 10 + i) * 4],
		);
	const contrast = (values: number[]) =>
		Math.max(...values) - Math.min(...values);
	const settle = async () => {
		await new Promise((resolve) => setTimeout(resolve, 20));
		runFrame();
	};
	const furthest = (left: number[], right: number[]) =>
		Math.max(...left.map((value, i) => Math.abs(value - right[i])));

	test.each([
		["blurred box", shapes.box(blur)],
		["pixelated box", shapes.box(pixels)],
		["blurred strokes", shapes.strokes(blur)],
		["pixelated strokes", shapes.strokes(pixels)],
	])("a %s looks the same before and after it's saved", async (_, layer) => {
		const document = documentOf(...stripes, layer);
		const ids = document.layers.map(({ id }) => id);
		const canvas = await openCanvas(document, ids);
		const look = async () => across(await canvas.readPixels());
		drag(canvas.live, 3);
		const dragged = await look();
		release(canvas.live);
		const large = saved(document, ids, 3);
		await canvas.commit(large, ids);
		expect(await look()).toEqual(dragged);
		await canvas.drawTree();
		expect(furthest(await look(), dragged)).toBeLessThanOrEqual(1);
		const fresh = await openCanvas(large, ids);
		expect(
			furthest(across(await fresh.readPixels()), dragged),
		).toBeLessThanOrEqual(1);
	});

	test.each([
		["blurred box", shapes.box(blur)],
		["pixelated box", shapes.box(pixels)],
		["blurred strokes", shapes.strokes(blur)],
		["pixelated strokes", shapes.strokes(pixels)],
	])(
		"a %s dragged back before that's drawn keeps what was saved",
		async (_, layer) => {
			const document = documentOf(...stripes, layer);
			const ids = document.layers.map(({ id }) => id);
			const canvas = await openCanvas(document, ids);
			const look = async () => across(await canvas.readPixels());
			drag(canvas.live, 3);
			release(canvas.live);
			drag(canvas.live, 1.5);
			const dragged = await look();
			const hidden = contrast(dragged) + 5;
			const large = saved(document, ids, 3);
			await canvas.commit(large, ids);
			await canvas.drawTree();
			// Layers held through a commit show it for this frame.
			expect(contrast(await look())).toBeLessThanOrEqual(hidden);
			await settle();
			expect(furthest(await look(), dragged)).toBeLessThanOrEqual(1);
			release(canvas.live);
			const back = saved(large, ids, 0.5);
			await canvas.commit(back, ids);
			await canvas.drawTree();
			expect(furthest(await look(), dragged)).toBeLessThanOrEqual(1);
			const fresh = await openCanvas(back, ids);
			expect(
				furthest(across(await fresh.readPixels()), dragged),
			).toBeLessThanOrEqual(1);
		},
	);
});

describe("a redaction over what's dragged larger without it", () => {
	const middle = { x: 120, y: 60 };
	const stripes = (id: string) => {
		const [first, ...rest] = [-9, -3, 3, 9].map((dx) => ({
			type: "pen" as const,
			color: "#000000",
			width: 3,
			points: [middle.x + dx, 50, middle.x + dx, 70],
		}));
		return rest.reduce(addStroke, { ...createDrawingLayer(first), id });
	};
	// Apart from the stripes and the redaction, to be dragged in a group.
	const aside = {
		...stripes("aside"),
		transform: { ...stripes("aside").transform, x: 20 },
	};
	const blur: RedactionEffect = { type: "blur", radius: 4 };
	const pixels: RedactionEffect = { type: "pixelate", size: 10 };
	const rect = { x: 100, y: 48, width: 40, height: 24 };
	const brush = { type: "pen" as const, width: 24, points: [106, 60, 134, 60] };
	const redactions = [
		["blurred box", createRedactionBox(rect, blur)],
		["pixelated box", createRedactionBox(rect, pixels)],
		["blurred strokes", createRedactionStrokes(brush, blur)],
		["pixelated strokes", createRedactionStrokes(brush, pixels)],
	] as const;
	// Along the middle, clear of the selection's outline and the redaction's edges.
	const across = (pixels: ArrayLike<number>) =>
		Array.from(
			{ length: 21 },
			(_, i) => pixels[(middle.y * WIDTH + middle.x - 10 + i) * 4],
		);
	const furthest = (left: number[], right: number[]) =>
		Math.max(...left.map((value, i) => Math.abs(value - right[i])));

	describe.each([
		["alone", ["stripes"]],
		["in a group", ["stripes", "aside"]],
	])("dragged %s", (_, ids) => {
		const grouped = ids.length > 1;
		const saved = (document: EditorDocument, scale: number): EditorDocument => {
			if (grouped) {
				return transformLayers(
					document,
					ids,
					{ pivot: middle, dx: 0, dy: 0, scale, rotation: 0 },
					layerBounds,
				);
			}
			const layer = findLayer(document, ids[0]);
			assert.ok(layer);
			return transformLayer(
				document,
				layer.id,
				{ ...layer.transform, scaleX: scale, scaleY: scale },
				layerBounds,
			);
		};
		// A group's drag scales about its own middle, so keep it on the stripes'.
		const layers = (redaction: Layer) =>
			grouped
				? [
						{ ...aside, transform: { ...aside.transform, x: middle.x } },
						stripes("stripes"),
						redaction,
					]
				: [stripes("stripes"), redaction];

		function drag(live: LiveTransform, scale: number) {
			live.heldId.value = grouped ? SELECTION_GROUP_ID : ids[0];
			live.scaleX.value = scale;
			live.scaleY.value = scale;
			runFrame();
		}
		function release(live: LiveTransform) {
			noteCommitted(live);
			live.heldId.value = null;
		}

		test.each(redactions)(
			"a %s looks the same during the drag as saved, through the next one",
			async (_, redaction) => {
				const document = documentOf(...layers(redaction));
				const selected = grouped ? ids : ids[0];
				const canvas = await openCanvas(document, selected);
				const look = async () => across(await canvas.readPixels());
				drag(canvas.live, 2);
				const dragged = await look();
				release(canvas.live);
				const large = saved(document, 2);
				const size = findLayer(large, redaction.id);
				assert.ok(size?.type === "redaction");
				expect(effectSize(size.effect)).toBe(effectSize(redaction.effect) * 2);
				await canvas.commit(large, selected);
				expect(furthest(await look(), dragged)).toBeLessThanOrEqual(1);
				await canvas.drawTree();
				expect(furthest(await look(), dragged)).toBeLessThanOrEqual(1);
				const fresh = await openCanvas(large, selected);
				expect(
					furthest(across(await fresh.readPixels()), dragged),
				).toBeLessThanOrEqual(1);
			},
		);

		test.each(redactions)(
			"a %s is right in a second drag before the first is drawn",
			async (_, redaction) => {
				const document = documentOf(...layers(redaction));
				const selected = grouped ? ids : ids[0];
				const canvas = await openCanvas(document, selected);
				const look = async () => across(await canvas.readPixels());
				drag(canvas.live, 2);
				release(canvas.live);
				drag(canvas.live, 3);
				const dragged = await look();
				const large = saved(document, 2);
				await canvas.commit(large, selected);
				await canvas.drawTree();
				await new Promise((resolve) => setTimeout(resolve, 20));
				runFrame();
				expect(furthest(await look(), dragged)).toBeLessThanOrEqual(1);
				release(canvas.live);
				// From the document with the first drag, on to where this one ended.
				const larger = saved(large, grouped ? 1.5 : 3);
				await canvas.commit(larger, selected);
				await canvas.drawTree();
				expect(furthest(await look(), dragged)).toBeLessThanOrEqual(1);
				const fresh = await openCanvas(larger, selected);
				expect(
					furthest(across(await fresh.readPixels()), dragged),
				).toBeLessThanOrEqual(1);
			},
		);
	});
});

test("the viewport eases from where it is once Skia has the new document", async () => {
	const root = new SkiaSGRoot(Skia as never);
	const first = { scale: 1, offsetX: 0, offsetY: 0 };
	const next = { scale: 2, offsetX: 10, offsetY: 20 };
	const app = await renderHook(
		(props: { target: DocumentViewport }) => useShownViewport(props.target),
		{ initialProps: { target: { scale: 0, offsetX: 0, offsetY: 0 } } },
	);
	await app.rerender({ target: first });
	const shown = app.result.current;
	expect(shown.scale.value).toBe(1);
	await app.rerender({ target: next });
	runFrame();
	expect(shown.scale.value).toBe(1);
	await root.render(<SyncViewport shown={shown} target={next} />);
	runFrame();
	expect(shown.scale.value).toBe(2);
	expect(shown.offsetY.value).toBe(20);
});

test("draws a new callout on a large canvas as it lands, with its longer tail", async () => {
	const size = { width: 8000, height: 4000 };
	const zoom = WIDTH / size.width;
	const blank = createBlankDocument(size.width, size.height, "#FFFFFF");
	const style: ShapeStyle = {
		color: "#000000",
		strokeWidth: 80,
		fillMode: "filled",
	};
	// Dragged to a box 3000 by 2400, its bottom edge at y = 2800.
	const drawn = {
		id: mutable(1),
		points: mutable([2000, 400, 5000, 2800]),
		shares: mutable([]),
	};
	const stroke = {
		tool: { type: "drawShape", shape: "callout", style },
		...drawn,
		landedId: 0,
		places: [drawn],
		previewsInLayer: () => false,
		previewsNewLayer: true,
	} as unknown as LiveStroke;

	const live = await openCanvas(blank, null, { stroke, zoom });
	const landed = await openCanvas(
		addShape(
			blank,
			"callout",
			{ x: 3500, y: 1600, rotation: 0, width: 3000, height: 2400 },
			style,
		),
		null,
		{ zoom },
	);
	const pixels = await landed.readPixels();
	expect(await live.readPixels()).toEqual(pixels);
	let bottom = 0;
	for (let i = 0; i < pixels.length; i += 4) {
		if (Number(pixels[i]) > 128) continue;
		bottom = Math.floor(i / 4 / WIDTH);
	}
	// A 72 px tail and its outline would end at y = 2912; this one is 266 px.
	expect(bottom).toBeGreaterThan(2912 * zoom);
});

describe("the Eraser", () => {
	const wholeStrokes = {
		type: "erase",
		mode: "stroke",
		width: 1,
		scope: null,
	} as const;
	const pixels = { ...wholeStrokes, mode: "eraser", width: 16 } as const;
	const TOPS = [15, 45, 75, 105];
	const pen = (y: number) => ({
		type: "pen" as const,
		color: HIDDEN,
		width: 8,
		points: [-40, y, 40, y],
	});
	const drawingAt = (x: number, tops: readonly number[]): Layer => {
		const drawing = createDrawingLayer(pen(0));
		return recenterDrawing({
			...drawing,
			transform: { ...drawing.transform, x, y: 0 },
			strokes: tops.map(pen),
		});
	};

	// The shared values Reanimated reruns a mapper for: it looks in arrays and plain
	// objects, and not in what another worklet closes over.
	const inputsOf = (value: unknown): { value: unknown }[] => {
		if (Array.isArray(value)) return value.flatMap(inputsOf);
		if (!value || Object.getPrototypeOf(value) !== Object.prototype) return [];
		return "_isReanimatedSharedValue" in (value as object)
			? [value as { value: unknown }]
			: Object.values(value).flatMap(inputsOf);
	};

	async function openEraser(
		first: EditorDocument,
		tool: typeof wholeStrokes | typeof pixels = wholeStrokes,
	) {
		const hover = {
			x: mutable(0) as SharedValue<number>,
			y: mutable(0) as SharedValue<number>,
			shown: mutable(false) as SharedValue<boolean>,
		};
		const strokePoints = mutable([]) as SharedValue<number[]>;
		const strokeId = mutable(0) as SharedValue<number>;
		jest.spyOn(reanimated, "useAnimatedReaction").mockImplementation(((
			prepare: () => unknown,
			react: (value: unknown, before: unknown) => void,
		) => {
			useEffect(() => {
				const id = nextMapper++;
				const inputs = inputsOf((prepare as { __closure?: unknown }).__closure);
				let seen: unknown[] | null = null;
				mappers.set(id, () => {
					const now = inputs.map((input) => input.value);
					if (seen?.every((value, i) => value === now[i])) return;
					seen = now;
					react(prepare(), null);
				});
				return () => {
					mappers.delete(id);
				};
			});
		}) as never);
		const app = await renderHook(
			(props: {
				document: EditorDocument;
				landedStrokeId: number;
				tool: CanvasTool | null;
			}) => {
				const targets = useMemo(
					() => layerTargets(props.document, 1),
					[props.document],
				);
				return useEraseTracking({
					tool: props.tool,
					viewport: { scale: 1, offsetX: 0, offsetY: 0 },
					scale: 4,
					document: props.document,
					targets,
					strokePoints,
					strokeId,
					landedStrokeId: props.landedStrokeId,
					hover,
				});
			},
			{ initialProps: { document: first, landedStrokeId: 0, tool } },
		);
		let landedId = 0;
		const stroke = () =>
			({
				tool,
				points: strokePoints,
				id: strokeId,
				landedId,
				places: [],
				previewsInLayer: () => true,
				previewsNewLayer: false,
				...app.result.current.fields,
			}) as unknown as LiveStroke;
		const canvas = await openCanvas(first, null, { stroke: stroke() });
		// Each drawing's lines from the top: whole, faded, or gone.
		const look = async () => {
			const pixels = await canvas.readPixels();
			return [60, 180]
				.map((x) =>
					TOPS.map((y) => {
						const green = Number(pixels[(y * WIDTH + x) * 4 + 1]);
						return green < 60 ? "F" : green > 245 ? "-" : "f";
					}).join(""),
				)
				.join(" ");
		};
		const segment = (points: number[]) =>
			app.result.current.onSegment?.(points);
		return {
			look,
			press: (x: number, y: number) => {
				strokeId.value += 1;
				strokePoints.value = [x, y];
				segment([]);
				segment(strokePoints.value);
				runFrame();
			},
			moveTo: (x: number, y: number) => {
				const from = strokePoints.value.slice(-2);
				strokePoints.value = [...strokePoints.value, x, y];
				segment([...from, x, y]);
				runFrame();
			},
			cancel: () => {
				strokePoints.value = [];
				segment([]);
				runFrame();
			},
			hoverOver: async (x: number, y: number) => {
				await new Promise((resolve) => setTimeout(resolve, 20));
				hover.x.value = x;
				hover.y.value = y;
				hover.shown.value = true;
				runFrame();
			},
			// The app's tree has the document, and Skia's doesn't yet.
			land: async (document: EditorDocument) => {
				landedId = strokeId.value;
				await app.rerender({ document, landedStrokeId: landedId, tool });
				await canvas.commit(document, null);
			},
			undo: async (document: EditorDocument) => {
				await app.rerender({ document, landedStrokeId: landedId, tool });
				await canvas.commit(document, null);
			},
			// The app's tree has closed the tool, and Skia's hasn't yet.
			close: async (document: EditorDocument) => {
				await app.rerender({ document, landedStrokeId: landedId, tool: null });
				runFrame();
			},
			// Up to the new tree's first frame.
			draw: () => canvas.drawTree(stroke()),
			// What's queued behind it, and the state it sets.
			settle: async () => {
				await new Promise((resolve) => setTimeout(resolve, 20));
				runFrame();
			},
		};
	}

	test("keeps a line faded until it's gone, and fades only what the next swipe crosses", async () => {
		const drawing = drawingAt(60, TOPS);
		const beside = drawingAt(180, TOPS);
		const first = documentOf(drawing, beside);
		const eraser = await openEraser(first);
		eraser.press(60, 5);
		eraser.moveTo(60, 20);
		expect(await eraser.look()).toBe("fFFF FFFF");

		const landed = eraseWholeStrokes(first, [60, 5, 60, 20], 3.5, null);
		await eraser.land(landed);
		expect(await eraser.look()).toBe("fFFF FFFF");
		eraser.press(60, 60);
		expect(await eraser.look()).toBe("fFFF FFFF");
		eraser.moveTo(60, 80);
		expect(await eraser.look()).toBe("fFfF FFFF");
		eraser.moveTo(180, 80);
		expect(await eraser.look()).toBe("fFfF FFfF");

		await eraser.draw();
		expect(await eraser.look()).toBe("-FfF FFfF");
		eraser.moveTo(180, 110);
		expect(await eraser.look()).toBe("-FfF FFff");
	});

	test("keeps every swipe the canvas hasn't caught up with faded", async () => {
		const first = documentOf(drawingAt(60, TOPS), drawingAt(180, TOPS));
		const eraser = await openEraser(first);
		eraser.press(60, 15);
		const second = eraseWholeStrokes(first, [60, 15], 3.5, null);
		await eraser.land(second);
		eraser.press(60, 45);
		const third = eraseWholeStrokes(second, [60, 45], 3.5, null);
		await eraser.draw();
		await eraser.land(third);
		eraser.press(60, 105);
		expect(await eraser.look()).toBe("-fFf FFFF");
		await eraser.draw();
		expect(await eraser.look()).toBe("--Ff FFFF");
	});

	test("leaves only the erase on its way faded when the next swipe is cancelled", async () => {
		const first = documentOf(drawingAt(60, TOPS), drawingAt(180, TOPS));
		const eraser = await openEraser(first);
		eraser.press(60, 15);
		await eraser.land(eraseWholeStrokes(first, [60, 15], 3.5, null));
		eraser.press(60, 75);
		eraser.moveTo(60, 110);
		expect(await eraser.look()).toBe("fFff FFFF");
		eraser.cancel();
		expect(await eraser.look()).toBe("fFFF FFFF");
		await eraser.draw();
		expect(await eraser.look()).toBe("-FFF FFFF");
	});

	test("keeps the line under the pointer faded through an undo and a redo", async () => {
		const first = documentOf(drawingAt(60, TOPS), drawingAt(180, TOPS));
		const eraser = await openEraser(first);
		eraser.press(60, 15);
		const landed = eraseWholeStrokes(first, [60, 15], 3.5, null);
		await eraser.land(landed);
		await eraser.draw();
		await eraser.hoverOver(180, 45);
		expect(await eraser.look()).toBe("-FFF FfFF");
		await eraser.hoverOver(60, 105);
		expect(await eraser.look()).toBe("-FFf FFFF");
		for (const [document, seen] of [
			[first, "FFFf FFFF"],
			[landed, "-FFf FFFF"],
		] as const) {
			const before = await eraser.look();
			await eraser.undo(document);
			expect(await eraser.look()).toBe(before);
			await eraser.draw();
			expect(await eraser.look()).toBe(seen);
		}
	});

	const erased = (document: EditorDocument, points: number[]) =>
		eraseStroke(
			document,
			{ type: "eraser", width: pixels.width, points },
			null,
		);

	test("keeps ink gone from the erase that took it until its document is drawn", async () => {
		const first = documentOf(drawingAt(60, TOPS), drawingAt(180, TOPS));
		const eraser = await openEraser(first, pixels);
		eraser.press(60, 15);
		await eraser.settle();
		expect(await eraser.look()).toBe("-FFF FFFF");

		const second = erased(first, [60, 15]);
		await eraser.land(second);
		eraser.press(180, 45);
		expect((await eraser.look()).slice(0, 4)).toBe("-FFF");
		await eraser.settle();
		expect(await eraser.look()).toBe("-FFF F-FF");

		const third = erased(second, [180, 45]);
		await eraser.draw();
		await eraser.land(third);
		eraser.press(60, 105);
		await eraser.settle();
		expect(await eraser.look()).toBe("-FF- F-FF");
		eraser.cancel();
		expect(await eraser.look()).toBe("-FFF F-FF");
		await eraser.draw();
		expect(await eraser.look()).toBe("-FFF F-FF");
		await eraser.settle();
		expect(await eraser.look()).toBe("-FFF F-FF");
	});

	test("keeps ink gone when the tool closes before its document is drawn", async () => {
		const first = documentOf(drawingAt(60, TOPS), drawingAt(180, TOPS));
		const eraser = await openEraser(first, pixels);
		eraser.press(60, 15);
		await eraser.settle();
		const second = erased(first, [60, 15]);
		await eraser.land(second);
		await eraser.close(second);
		expect(await eraser.look()).toBe("-FFF FFFF");
	});

	test("shows ink an undo brings back in its first frame, with the next erase down", async () => {
		const first = documentOf(drawingAt(60, TOPS), drawingAt(180, TOPS));
		const eraser = await openEraser(first, pixels);
		eraser.press(60, 15);
		await eraser.settle();
		await eraser.land(erased(first, [60, 15]));
		await eraser.draw();
		eraser.press(60, 75);
		expect(await eraser.look()).toBe("-F-F FFFF");
		await eraser.undo(first);
		expect(await eraser.look()).toBe("-F-F FFFF");
		await eraser.draw();
		expect(await eraser.look()).toBe("FF-F FFFF");
	});

	test("shows ink again when its erase is undone before the canvas has drawn it", async () => {
		const first = documentOf(drawingAt(60, TOPS), drawingAt(180, TOPS));
		const eraser = await openEraser(first, pixels);
		eraser.press(60, 15);
		await eraser.settle();
		await eraser.land(erased(first, [60, 15]));
		await eraser.undo(first);
		expect(await eraser.look()).toBe("-FFF FFFF");
		await eraser.draw();
		expect(await eraser.look()).toBe("FFFF FFFF");
	});
});

test("draws a brushed redaction in place in its first frame after an undo, with the brush up", async () => {
	const effect = { type: "solid" as const, color: HIDDEN };
	const mark = (points: number[]) => ({
		type: "pen" as const,
		width: 10,
		points,
	});
	const undone = createRedactionStrokes(mark([40, 30, 100, 30]), effect);
	// The second mark moves the layer's centre, and the first one's points with it.
	const joined = addStroke(undone, mark([100, 30, 120, 100]));
	const brushing = {
		tool: {
			type: "redactBrush",
			brush: { type: "pen", width: 10 },
			effect,
		},
		points: mutable([]),
		id: mutable(0),
		landedId: 0,
		places: [],
		previewsInLayer: () => true,
		previewsNewLayer: false,
	} as unknown as LiveStroke;
	const open = (layer: Layer) =>
		openCanvas(documentOf(layer), null, { stroke: brushing });

	const fresh = await open(undone);
	const canvas = await open(joined);
	await canvas.commit(documentOf(undone), null);
	await canvas.drawTree();

	expect(await canvas.readPixels()).toEqual(await fresh.readPixels());
});

describe("a stroke begun before the canvas shows the last one", () => {
	const solid = { type: "solid" as const, color: "#000000" };
	const style: ShapeStyle = {
		color: "#000000",
		strokeWidth: 8,
		fillMode: "filled",
	};
	const pen = { type: "pen" as const, color: "#000000", width: 20 };
	const faint = { ...pen, opacity: 0.5 };
	const marker = { ...pen, color: "#808080", tip: "marker" as const };
	const line = [30, 60, 90, 60];
	const box = [30, 30, 90, 90];
	const area = { x: 30, y: 30, width: 60, height: 60 };
	const kinds: [string, CanvasTool, number[], Layer][] = [
		[
			"see-through pen",
			{ type: "draw", brush: faint },
			line,
			createDrawingLayer({ ...faint, points: line }),
		],
		[
			"highlighter",
			{ type: "draw", brush: marker },
			line,
			createDrawingLayer({ ...marker, points: line }),
		],
		[
			"brushed redaction",
			{ type: "redactBrush", brush: { type: "pen", width: 20 }, effect: solid },
			line,
			createRedactionStrokes({ type: "pen", width: 20, points: line }, solid),
		],
		[
			"boxed redaction",
			{ type: "redactBox", effect: solid },
			box,
			createRedactionBox(area, solid) as Layer,
		],
		[
			"shape",
			{ type: "drawShape", shape: "rectangle", style },
			box,
			createShapeLayer(
				"rectangle",
				{ x: 60, y: 60, width: 60, height: 60, rotation: 0 },
				style,
			),
		],
	] as never;

	test.each(kinds)(
		"leaves a %s as it was until its document is drawn",
		async (_, tool, first, landed) => {
			const places = [0, 1, 2].map(() => ({
				id: mutable(0) as SharedValue<number>,
				points: mutable([]) as SharedValue<number[]>,
				shares: mutable([]) as SharedValue<number[]>,
			}));
			let id = 0;
			// Pens and brushes join the layer the last stroke made.
			const joins = tool.type === "draw" || tool.type === "redactBrush";
			const strokeWith = (landedId: number) =>
				({
					tool,
					places,
					id: mutable(id),
					landedId,
					previewsInLayer: (layer: Layer) => joins && layer.id === landed.id,
					previewsNewLayer: !joins || landedId === 0,
				}) as unknown as LiveStroke;
			const canvas = await openCanvas(documentOf(), null, {
				stroke: strokeWith(0),
			});
			const look = async () => {
				const pixels = await canvas.readPixels();
				// To the four: a layer of its own rounds a see-through line's ink.
				return [60, 130, 200].map(
					(x) => Math.round(Number(pixels[(60 * WIDTH + x) * 4 + 1]) / 4) * 4,
				);
			};
			const press = (points: number[]) => {
				id += 1;
				placeStroke(places, id, points, []);
				runFrame();
			};

			press(first);
			const [ink, paper] = await look();
			expect(ink).toBeLessThan(paper - 60);
			press(first.map((value, i) => (i % 2 ? value : value + 140)));
			expect(await look()).toEqual([ink, paper, ink]);
			await canvas.commit(documentOf(landed), null);
			expect(await look()).toEqual([ink, paper, ink]);
			await canvas.drawTree(strokeWith(1));
			expect(await look()).toEqual([ink, paper, ink]);
			// Before the passive effects of the tree that landed the first.
			press(first.map((value, i) => (i % 2 ? value : value + 70)));
			expect(await look()).toEqual([ink, ink, ink]);
		},
	);
});

describe("a redaction beside the canvas", () => {
	const covered = [120, 60] as const;
	const below = at(secret, 60);
	const cover = at(redaction, 60);
	const narrow = (...layers: Layer[]) => ({
		...documentOf(...layers),
		width: 60,
	});
	const look = async (canvas: Awaited<ReturnType<typeof openCanvas>>) => {
		const pixels = await canvas.readPixels();
		const i = (covered[1] * WIDTH + covered[0]) * 4;
		return [...pixels.slice(i, i + 4)].map(Number);
	};

	test("covers a layer below it in the frame that shows it", async () => {
		const bare = await look(await openCanvas(narrow(), null));
		const veiled = await look(await openCanvas(narrow(below, cover), null));
		expect(veiled).not.toEqual(bare);
		expect(await look(await openCanvas(narrow(below), null))).not.toEqual(
			veiled,
		);

		const hidden = narrow({ ...below, hidden: true }, cover);
		const canvas = await openCanvas(hidden, null);
		expect(await look(canvas)).toEqual(bare);
		await canvas.commit(narrow(below, cover), null);
		expect(await look(canvas)).toEqual(bare);
		await canvas.drawTree();
		expect(await look(canvas)).toEqual(veiled);
		await canvas.commit(hidden, null);
		expect(await look(canvas)).toEqual(veiled);
		await canvas.drawTree();
		expect(await look(canvas)).toEqual(bare);
	});

	test("covers what a wider canvas brings back in its first frame", async () => {
		const red = (document: EditorDocument) => ({
			...document,
			background: HIDDEN,
		});
		const canvas = await openCanvas(red(narrow(cover)), null);
		await canvas.commit(red(documentOf(cover)), null);
		await canvas.drawTree();
		expect(await look(canvas)).toEqual([0, 0, 0, 255]);
	});
});

describe("a blurred box resized larger on its own", () => {
	const middle = { x: 120, y: 60 };
	const stripes = [-36, -12, 12, 36].reduce(
		(layer, dx) =>
			addStroke(layer, {
				type: "pen",
				color: "#000000",
				width: 10,
				points: [middle.x + dx, 20, middle.x + dx, 100],
			}),
		{
			...createDrawingLayer({
				type: "pen",
				color: "#000000",
				width: 10,
				points: [middle.x - 36, 20, middle.x - 36, 100],
			}),
			id: "stripes",
		},
	);
	const across = (pixels: ArrayLike<number>) =>
		Array.from(
			{ length: 41 },
			(_, i) => pixels[(middle.y * WIDTH + middle.x - 20 + i) * 4],
		);
	const furthest = (left: number[], right: number[]) =>
		Math.max(...left.map((value, i) => Math.abs(value - right[i])));

	test("matches the committed blur without jumping on release", async () => {
		const small = {
			...createRedactionBox(
				{ x: middle.x - 40, y: middle.y - 3, width: 80, height: 6 },
				{ type: "blur", radius: 2 },
			),
			id: "box",
		};
		const start = documentOf(stripes, small);
		const canvas = await openCanvas(start, small.id);
		const look = async () => across(await canvas.readPixels());

		// Live resize to 140 × 60 (short side 60 -> Medium floor 38.4 >> 2).
		canvas.live.heldId.value = small.id;
		canvas.live.halfWidth.value = 70;
		canvas.live.halfHeight.value = 30;
		runFrame();
		const dragged = await look();

		const committed = resizeBox(
			start,
			small.id,
			small.transform,
			140,
			60,
			layerBounds,
		);
		noteCommitted(canvas.live);
		canvas.live.heldId.value = null;
		await canvas.commit(committed, small.id);
		expect(await look()).toEqual(dragged);
		await canvas.drawTree();
		expect(furthest(await look(), dragged)).toBeLessThanOrEqual(1);
		const fresh = await openCanvas(committed, small.id);
		expect(
			furthest(across(await fresh.readPixels()), dragged),
		).toBeLessThanOrEqual(1);
	});

	test("matches the committed pixelation without jumping on release", async () => {
		const small = {
			...createRedactionBox(
				{ x: middle.x - 40, y: middle.y - 3, width: 80, height: 6 },
				{ type: "pixelate", size: 4 },
			),
			id: "box",
		};
		const start = documentOf(stripes, small);
		const canvas = await openCanvas(start, small.id);
		const look = async () => across(await canvas.readPixels());

		// Live resize to 140 × 60 (short side 60 -> Medium floor 84 >> 4).
		canvas.live.heldId.value = small.id;
		canvas.live.halfWidth.value = 70;
		canvas.live.halfHeight.value = 30;
		runFrame();
		const dragged = await look();

		const committed = resizeBox(
			start,
			small.id,
			small.transform,
			140,
			60,
			layerBounds,
		);
		noteCommitted(canvas.live);
		canvas.live.heldId.value = null;
		await canvas.commit(committed, small.id);
		expect(await look()).toEqual(dragged);
		await canvas.drawTree();
		expect(furthest(await look(), dragged)).toBeLessThanOrEqual(1);
		const fresh = await openCanvas(committed, small.id);
		expect(
			furthest(across(await fresh.readPixels()), dragged),
		).toBeLessThanOrEqual(1);
	});
});
