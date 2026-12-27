import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { act, render, screen } from "@testing-library/react-native";
import { useCallback, useRef, useState } from "react";
import * as gestures from "react-native-gesture-handler";
import * as reanimated from "react-native-reanimated";
import * as worklets from "react-native-worklets";
import {
	createBlankDocument,
	type EditorDocument,
	findLayer,
} from "../../../document/document";
import { toDocumentSpace } from "../../../document/geometry";
import { createDrawingLayer } from "../../../layers/drawing/drawing";
import type { Layer } from "../../../layers/layer";
import {
	deleteLayers,
	resizeBox,
	setControlPoint,
	transformLayer,
	transformLayers,
} from "../../../layers/layerEdits";
import { createRedactionBox } from "../../../layers/redaction/redaction";
import { createShapeLayer } from "../../../layers/shape/shape";
import { setLineEndpoints } from "../../../layers/shape/shapeEdits";
import type { DocumentViewport } from "../../viewport/viewport";
import { handlePosition } from "../handleGeometry";
import { handleMetrics } from "../handleMetrics";
import { layerBounds } from "../layerBounds";
import { layerTargets, redactionCovers } from "../layerTargets";
import {
	type LiveTransform,
	liveBoxOf,
	liveTransformOf,
	readLiveBox,
	readLiveHandleExtras,
	readLiveTransform,
	SELECTION_GROUP_ID,
	SyncSelection,
	useLiveTransform,
} from "../liveTransform";
import { useLayerTransformGesture } from "../useLayerTransformGesture";
import { useSelectionFrame } from "../useSelectionFrame";

jest.mock("react-native-gesture-handler", () => ({
	...jest.requireActual<object>("react-native-gesture-handler"),
	usePanGesture: jest.fn(),
	usePinchGesture: jest.fn(),
	useCompetingGestures: () => ({}),
	useSimultaneousGestures: () => ({}),
}));

// A worklet at the top of a module keeps the `scheduleOnRN` it was loaded with.
const mockSend =
	jest.fn<(job: (...args: unknown[]) => void, ...args: unknown[]) => void>();
jest.mock("react-native-worklets", () => ({
	...jest.requireActual<object>("react-native-worklets/src/mock"),
	scheduleOnRN: (...args: Parameters<typeof mockSend>) => mockSend(...args),
}));

const box = (x: number) =>
	createShapeLayer(
		"rectangle",
		{ x, y: 100, width: 40, height: 40, rotation: 0 },
		{ color: "#000000", strokeWidth: 2, fillMode: "filled" },
	);
const left = box(100);
const right = box(600);
const start: EditorDocument = {
	...createBlankDocument(2000, 1000, "#FFFFFF"),
	layers: [left, right],
};

const portTargets = [
	{ id: right.id, transform: right.transform, box: layerBounds(right) },
];

type PanConfig = NonNullable<Parameters<typeof gestures.usePanGesture>[0]>;
type Pan = Omit<PanConfig, "onUpdate"> & { onUpdate?: (event: never) => void };
type Hook = Parameters<typeof useLayerTransformGesture>[0];
type Shown = {
	live: LiveTransform;
	document: EditorDocument;
	selected: readonly string[];
	edit: (change: (document: EditorDocument) => EditorDocument) => void;
	select: (ids: readonly string[]) => void;
	// Puts back an earlier document, with the selection it had.
	undo: (document: EditorDocument, selected?: readonly string[]) => void;
};

let pan: Pan;
let pinch: Pan;
let shown: Shown;
let alone = { value: true };
let altHeld = { value: false };
let singleHeld = { value: false };
const onCopy = jest.fn<NonNullable<Hook["onDuplicateCommit"]>>();
const onResize = jest.fn<Hook["onResize"]>();
const onLineEnds = jest.fn<NonNullable<Hook["onCommitLineEndpoints"]>>();
// What each thread has been sent and hasn't run yet.
let toApp: (() => void)[] = [];
let toCanvas: (() => void)[] = [];

beforeEach(() => {
	toApp = [];
	toCanvas = [];
	alone = { value: true };
	altHeld = { value: false };
	singleHeld = { value: false };
	jest.clearAllMocks();
	jest.mocked(gestures.usePinchGesture).mockImplementation(((config: Pan) => {
		pinch = config;
		return {};
	}) as never);
	jest.mocked(gestures.usePanGesture).mockImplementation(((config: Pan) => {
		pan = config;
		return {};
	}) as never);
	mockSend.mockImplementation((job, ...args) => {
		toApp.push(() => job(...args));
	});
	jest.spyOn(worklets, "scheduleOnUI").mockImplementation(((
		job: (...args: unknown[]) => void,
		...args: unknown[]
	) => {
		toCanvas.push(() => job(...args));
	}) as never);
	jest.spyOn(reanimated, "useSharedValue").mockImplementation(((
		initial: unknown,
	) => {
		const ref = useRef<{ value: unknown } | null>(null);
		ref.current ??= { value: initial };
		return ref.current;
	}) as never);
});

function Canvas({
	initial,
	refuses,
	from,
}: {
	initial: readonly string[];
	refuses: boolean;
	from: EditorDocument;
}) {
	const live = useLiveTransform();
	const [document, setDocument] = useState(from);
	const [selected, setSelected] = useState(initial);
	const [undos, setUndos] = useState(0);
	const selectedNow = useRef(initial);
	const select = useCallback((ids: readonly string[]) => {
		selectedNow.current = ids;
		setSelected(ids);
	}, []);
	const edit = (change: (document: EditorDocument) => EditorDocument) => {
		if (!refuses) setDocument(change);
	};
	const layers = document.layers.filter(({ id }) => selected.includes(id));
	const {
		selectionFrame,
		groups,
		poseInDocument,
		reselect,
		handleCommitGroup,
		handleResize,
	} = useSelectionFrame({
		document,
		selectionRule: "transforms",
		selectedLayer: layers.length === 1 ? layers[0] : undefined,
		selectedLayers: layers,
		onSelectLayers: select,
		onCommitGroupTransform: (change) => {
			const ids = selectedNow.current;
			edit((now) => transformLayers(now, ids, change, layerBounds));
		},
		onResizeBox: (id, transform, width, height) =>
			edit((now) => resizeBox(now, id, transform, width, height, layerBounds)),
	});
	const viewport: DocumentViewport = { scale: 1, offsetX: 0, offsetY: 0 };
	const { transformGesture: _, ...sync } = useLayerTransformGesture({
		live,
		aspectLocked: { value: false } as never,
		altHeld: altHeld as never,
		layers: { value: layerTargets(document, 1) } as never,
		connectorTargets: { value: portTargets } as never,
		groups: { value: groups } as never,
		singleHeld: singleHeld as never,
		viewport,
		documentSize: { width: document.width, height: document.height },
		alone: alone as never,
		onTap: () => {},
		onSelect: (id) => select([id]),
		onSelectGroup: select,
		onCommit: (id, transform) =>
			edit((now) => transformLayer(now, id, transform, layerBounds)),
		onCommitGroup: handleCommitGroup,
		onDuplicateCommit: onCopy,
		onResize: (...args) => {
			onResize(...args);
			handleResize(...args);
		},
		onCommitLineEndpoints: (...args) => {
			onLineEnds(...args);
			edit((now) => setLineEndpoints(now, ...args));
		},
		onCommitControl: (id, point) =>
			edit((now) => setControlPoint(now, id, point)),
		poseInDocument,
		undos,
		onReselect: reselect,
		onHover: () => {},
		onHoverEnd: () => {},
	});
	const undo: Shown["undo"] = (previous, ids = selected) => {
		setDocument(previous);
		select(ids);
		setUndos((count) => count + 1);
	};
	shown = { live, document, selected, edit, select, undo };
	return (
		<SyncSelection live={live} frame={selectionFrame} {...sync} undos={undos} />
	);
}

// The app runs what drags sent it, each in a render of its own.
async function app() {
	for (const job of toApp.splice(0)) await act(async () => job());
}
function canvas() {
	for (const job of toCanvas.splice(0)) job();
}
const event = (x: number, y: number, numberOfPointers = 1) =>
	({ x, y, numberOfPointers, canceled: false }) as never;

function press(x: number, y: number) {
	pan.onBegin?.(event(x, y));
	pan.onActivate?.(event(x, y));
}
function move(x: number, y: number) {
	pan.onUpdate?.(event(x, y));
}
function release(x: number, y: number, canceled = false) {
	const lifted = { ...(event(x, y, 0) as object), canceled } as never;
	pan.onDeactivate?.(lifted);
	pan.onFinalize?.(lifted);
}

const poses = () =>
	[left, right].map(({ id, transform }) => {
		const now = findLayer(shown.document, id)?.transform;
		return now && [now.x - transform.x, now.y - transform.y];
	});
const liveOffset = ({ transform } = left) => [
	shown.live.x.value - transform.x,
	shown.live.y.value - transform.y,
];
async function open(initial: readonly string[], refuses = false, from = start) {
	await render(<Canvas initial={initial} refuses={refuses} from={from} />);
	canvas();
}
// One drag of whatever is at `x`, by `dy`, up to its release.
function drag(x: number, y: number, dy: number) {
	press(x, y);
	move(x, y + dy);
	release(x, y + dy);
}

describe("a document that reaches the canvas after later drags", () => {
	test.each([
		["a layer", [left.id], [0, 111]],
		["a group", [left.id, right.id], [0, 111]],
	])("doesn't move %s back or change what's saved", async (_, ids, end) => {
		await open(ids);
		const from = [...liveOffset()];
		const shownMove = () => liveOffset().map((value, i) => value - from[i]);
		drag(100, 100, 137);
		await app();
		drag(100, 237, 137);
		// The first drag's document, with the second's on its way to the app.
		canvas();
		expect(shownMove()).toEqual([0, 274]);
		drag(100, 374, -163);
		await app();
		canvas();
		expect(shownMove()).toEqual(end);
		expect(poses()).toEqual([end, ids.length > 1 ? end : [0, 0]]);
	});

	test("doesn't take a drag of another layer from it", async () => {
		await open([left.id]);
		drag(100, 100, 137);
		await app();
		press(600, 100);
		canvas();
		move(600, 237);
		expect(shown.live.activeId.value).toBe(right.id);
		release(600, 237);
		await app();
		canvas();
		expect(liveOffset(right)).toEqual([0, 137]);
		expect(poses()).toEqual([
			[0, 137],
			[0, 137],
		]);
	});
});

test("a drag of a layer that wasn't selected knows the blurs above it", async () => {
	jest
		.spyOn(reanimated, "makeMutable")
		.mockImplementation(((value: unknown) => ({ value })) as never);
	const blur = {
		...createRedactionBox(
			{ x: 580, y: 80, width: 40, height: 40 },
			{ type: "blur", radius: 12 },
		),
		locked: true,
	};
	const covered = { ...start, layers: [left, right, blur] };
	await open([left.id], false, covered);
	press(600, 100);
	expect(shown.live.activeId.value).toBe(right.id);
	expect(shown.live.covers.value).toEqual(redactionCovers(covered, [right]));
	expect(shown.live.covers.value).toHaveLength(1);
});

describe("the document wins over a drag", () => {
	test("that it refuses", async () => {
		await open([left.id], true);
		drag(100, 100, 137);
		expect(liveOffset()).toEqual([0, 137]);
		await app();
		canvas();
		expect(liveOffset()).toEqual([0, 0]);
	});

	test.each([
		["an undo", [0, 0]],
		["another edit", [0, 50]],
	])("with %s after it", async (_, end) => {
		await open([left.id]);
		drag(100, 100, 137);
		await app();
		canvas();
		await act(async () =>
			shown.edit((now) =>
				transformLayer(
					now,
					left.id,
					{ ...left.transform, y: left.transform.y + end[1] },
					layerBounds,
				),
			),
		);
		canvas();
		expect(liveOffset()).toEqual(end);
	});

	test("with an undo between two drags, the second still under way", async () => {
		await open([left.id]);
		drag(100, 100, 137);
		await app();
		canvas();
		press(100, 237);
		await act(async () => shown.undo(start));
		canvas();
		move(100, 374);
		expect(liveOffset()).toEqual([0, 137]);
		release(100, 374, true);
		await app();
		canvas();
		expect(liveOffset()).toEqual([0, 0]);
	});

	test.each([
		["selects something else", (): void => shown.select([right.id]), right.id],
		["selects nothing", (): void => shown.select([]), null],
		[
			"deletes it",
			(): void => shown.edit((now) => deleteLayers(now, [left.id])),
			null,
		],
	])("when the app %s", async (_, change, active) => {
		await open([left.id]);
		drag(100, 100, 137);
		await app();
		await act(async () => change());
		canvas();
		expect(shown.live.activeId.value).toBe(active);
	});
});

describe("a lift that comes before any update", () => {
	// iOS counts no pointers when the drag activates as late as the lift.
	const flick = (
		x: number,
		y: number,
		dx: number,
		dy: number,
		late = false,
	) => {
		pan.onBegin?.(event(x, y));
		pan.onActivate?.(event(x + dx, y + dy, late ? 0 : 1));
		release(x + dx, y + dy);
	};

	test.each([
		["a layer", [left.id], [0, 0]],
		["a group", [left.id, right.id], [0, 137]],
	])("moves %s to the lift, in one edit", async (_, ids, other) => {
		await open(ids);
		flick(100, 100, 0, 137);
		expect(toApp).toHaveLength(1);
		await app();
		canvas();
		expect(poses()).toEqual([[0, 137], other]);
	});

	test.each([[false], [true]])(
		"picks up and moves another layer (activated late: %s)",
		async (late) => {
			await open([left.id]);
			flick(600, 100, 0, 137, late);
			await app();
			canvas();
			expect(shown.selected).toEqual([right.id]);
			expect(poses()).toEqual([
				[0, 0],
				[0, 137],
			]);
		},
	);

	test("resizes by a handle", async () => {
		// Large enough to show its corner handles.
		const large = createShapeLayer(
			"rectangle",
			{ x: 300, y: 500, width: 200, height: 200, rotation: 0 },
			{ color: "#000000", strokeWidth: 2, fillMode: "filled" },
		);
		await open([large.id], false, { ...start, layers: [large] });
		const { halfWidth, halfHeight } = layerBounds(large);
		flick(300 + halfWidth, 500 + halfHeight, 80, 60);
		await app();
		expect(onResize).toHaveBeenCalledTimes(1);
		const [id, transform, size] = onResize.mock.calls[0];
		expect(id).toBe(large.id);
		expect(transform.x + size.halfWidth * transform.scaleX).toBeCloseTo(
			300 + halfWidth + 80,
		);
	});

	test("snaps a line's end to a port", async () => {
		const line = createShapeLayer(
			"line",
			{ x: 300, y: 500, width: 200, height: 0, rotation: 0 },
			{ color: "#000000", strokeWidth: 2, fillMode: "outline" },
		);
		await open([line.id], false, { ...start, layers: [left, right, line] });
		const port = right.transform.x - layerBounds(right).halfWidth;
		flick(400, 500, port - 3 - 400, 100 + 3 - 500);
		await app();
		expect(onLineEnds).toHaveBeenCalledTimes(1);
		expect(onLineEnds.mock.calls[0][3]).toEqual({
			endBinding: expect.objectContaining({ layerId: right.id }),
		});
	});

	test.each([[false], [true]])(
		"drops an Alt-drag's copy there (activated late: %s)",
		async (late) => {
			altHeld.value = true;
			await open([left.id]);
			flick(100, 100, 30, 137, late);
			await app();
			expect(onCopy).toHaveBeenCalledTimes(1);
			expect(onCopy.mock.calls[0].slice(0, 2)).toEqual([
				[left.id],
				expect.objectContaining({ dx: 30, dy: 137 }),
			]);
			expect(poses()[0]).toEqual([0, 0]);
		},
	);

	test("changes nothing when it's canceled or back where it began", async () => {
		await open([left.id]);
		press(100, 100);
		release(100, 237, true);
		expect(liveOffset()).toEqual([0, 0]);
		flick(100, 100, 0, 3);
		await app();
		canvas();
		expect(liveOffset()).toEqual([0, 0]);
		expect(shown.document).toBe(start);
	});

	test("doesn't add to a pinch", async () => {
		await open([left.id]);
		alone.value = false;
		pan.onBegin?.(event(100, 100));
		pan.onActivate?.(event(110, 100, 2));
		pinch.onActivate?.({} as never);
		pinch.onUpdate?.({ scale: 1.5 } as never);
		pinch.onDeactivate?.({ canceled: false } as never);
		release(140, 100);
		await app();
		canvas();
		expect(liveOffset()).toEqual([0, 0]);
		expect(shown.live.scaleX.value).toBe(1.5);
	});

	test("follows the finger again after a drag with updates", async () => {
		await open([left.id]);
		drag(100, 100, 137);
		await app();
		flick(100, 237, 0, 137);
		canvas();
		expect(liveOffset()).toEqual([0, 274]);
		await app();
		canvas();
		expect(poses()[0]).toEqual([0, 274]);
	});
});

test("a lift after an update doesn't move the layer further", async () => {
	await open([left.id]);
	press(100, 100);
	move(100, 237);
	release(100, 245);
	await app();
	expect(poses()[0]).toEqual([0, 137]);
});

describe("a drag around an undo", () => {
	const style = { color: "#000000", strokeWidth: 2 } as const;
	const large = createShapeLayer(
		"rectangle",
		{ x: 500, y: 400, width: 200, height: 160, rotation: 0 },
		{ ...style, fillMode: "filled" },
	);
	const line = createShapeLayer(
		"line",
		{ x: 500, y: 400, width: 300, height: 0, rotation: 0 },
		{ ...style, fillMode: "outline" },
	);
	const curve = createShapeLayer(
		"line",
		{ x: 500, y: 400, width: 300, height: 0, rotation: 0 },
		{ ...style, fillMode: "outline", routing: "curved", bend: 60 },
	);
	const elbow = createShapeLayer(
		"line",
		{ x: 500, y: 400, width: 300, height: 200, rotation: 0.6 },
		{ ...style, fillMode: "outline", routing: "elbow", bend: 30 },
	);
	const drawing = createDrawingLayer({
		type: "pen",
		color: "#000000",
		width: 40,
		points: [420, 400, 580, 400, 580, 460, 420, 460],
	});
	const pair = [
		large,
		createShapeLayer(
			"ellipse",
			{ x: 700, y: 460, width: 120, height: 90, rotation: 0 },
			{ ...style, fillMode: "filled" },
		),
	];
	type Grab = "body" | "rotate" | "corner" | "right" | "control";
	const turned = { dx: 160, dy: 40, scale: 1, rotation: 0.5 };
	const moved = { dx: 160, dy: 40, scale: 1, rotation: 0 };
	const grown = { dx: 0, dy: 0, scale: 1.5, rotation: 0 };

	const spot = (grab: Grab) => {
		const { live } = shown;
		const frame = readLiveTransform(live);
		const box = readLiveBox(live);
		if (grab === "body") {
			const { halfWidth, halfHeight } = box;
			return toDocumentSpace(frame, {
				x: halfWidth * 0.3,
				y: halfHeight * 0.2,
			});
		}
		return handlePosition(
			frame,
			box,
			grab === "corner" ? "bottom-right" : grab,
			handleMetrics.knobOffset,
			readLiveHandleExtras(live),
		);
	};
	const pull = (grab: Grab, dx: number, dy: number) => {
		const { x, y } = spot(grab);
		press(x, y);
		return {
			half: () => move(x + dx / 2, y + dy / 2),
			rest: () => {
				move(x + dx, y + dy);
				release(x + dx, y + dy);
			},
		};
	};
	const settle = async () => {
		await app();
		canvas();
		await app();
		canvas();
	};
	const changed = (
		document: EditorDocument,
		ids: readonly string[],
		change: typeof moved,
	) => {
		const { x, y } = document.layers[0].transform;
		return transformLayers(
			document,
			ids,
			{ ...change, pivot: { x, y } },
			layerBounds,
		);
	};
	const figures = (layers: readonly Layer[]) =>
		layers.map((layer) => {
			const { transform } = layer;
			const box = layerBounds(layer);
			return [
				transform.x,
				transform.y,
				transform.scaleX,
				transform.scaleY,
				transform.rotation,
				box.halfWidth,
				box.halfHeight,
				"bend" in layer ? (layer.bend ?? 0) : 0,
			];
		});
	const expectSame = (actual: readonly Layer[], expected: readonly Layer[]) => {
		const [got, want] = [figures(actual), figures(expected)];
		expect(got).toHaveLength(want.length);
		for (const [i, row] of want.entries()) {
			for (const [k, value] of row.entries()) {
				expect(got[i][k]).toBeCloseTo(value, 6);
			}
		}
	};

	// Each drag, and what the undo takes back or the redo brings.
	const cases: [string, readonly Layer[], Grab, typeof moved][] = [
		["moves a layer", [large], "body", moved],
		["moves a layer that was turned", [large], "body", turned],
		["moves a layer that was scaled", [drawing], "body", grown],
		["resizes a layer by a corner", [large], "corner", moved],
		["resizes a layer by a corner after a resize", [large], "corner", grown],
		["resizes a layer by a side", [large], "right", grown],
		["turns a layer", [large], "rotate", moved],
		["scales a drawing", [drawing], "corner", moved],
		["drags a line's end", [line], "right", moved],
		["bends a curve", [curve], "control", moved],
		["moves an elbow's run", [elbow], "control", moved],
		["moves a group", pair, "body", moved],
		["moves a group that was turned", pair, "body", turned],
		["scales a group", pair, "corner", moved],
		["turns a group", pair, "rotate", moved],
	];

	describe.each(cases)("%s", (_, layers, grab, change) => {
		const ids = layers.map(({ id }) => id);
		const before = { ...start, layers: [...layers] };
		const after = changed(before, ids, change);
		const [dx, dy] = grab === "control" ? [37, 61] : [43, 71];

		describe.each([
			["undo", after, before],
			["redo", before, after],
		])("%s", (_, from, to) => {
			// The same drag with the canvas up to date.
			const wanted = async () => {
				await open(ids, false, to);
				const { half, rest } = pull(grab, dx, dy);
				half();
				rest();
				await settle();
				const { layers } = shown.document;
				await screen.unmount();
				toApp = [];
				toCanvas = [];
				return layers;
			};

			test.each([["after the drag"], ["while it's dragged"]])(
				"that the canvas shows %s",
				async (when) => {
					const want = await wanted();
					await open(ids, false, from);
					await act(async () => shown.undo(to));
					const { half, rest } = pull(grab, dx, dy);
					half();
					if (when !== "after the drag") canvas();
					rest();
					await settle();
					expectSame(shown.document.layers, want);
				},
			);
		});
	});

	// The handle was elsewhere, so what counts is how far it went as it was dragged.
	test.each([
		["turns a layer", [large], "rotate", turned, false],
		["turns a layer", [large], "rotate", turned, true],
		["turns a group", pair, "rotate", turned, false],
		["turns a group", pair, "rotate", turned, true],
		["scales a drawing", [drawing], "corner", grown, false],
		["scales a drawing", [drawing], "corner", grown, true],
		["scales a group", pair, "corner", grown, false],
		["scales a group", pair, "corner", grown, true],
	] as const)(
		"%s as far as it went, about its new center",
		async (_, layers, grab, change, seen) => {
			const ids = layers.map(({ id }) => id);
			const before = { ...start, layers: [...layers] };
			const after = changed(before, ids, change);
			// How far the first layer turned and grew.
			const outcome = (from: EditorDocument) => {
				const now = shown.document.layers;
				const [was, is] = [from.layers[0], now[0]];
				const width = (layer: Layer) =>
					layerBounds(layer).halfWidth * layer.transform.scaleX;
				return {
					turn: is.transform.rotation - was.transform.rotation,
					growth: width(is) / width(was),
				};
			};
			await open(ids, false, after);
			const alone = pull(grab, 43, 71);
			alone.half();
			alone.rest();
			await settle();
			const want = outcome(after);
			await screen.unmount();
			toApp = [];
			toCanvas = [];

			await open(ids, false, before);
			const center = readLiveTransform(shown.live);
			await act(async () => shown.edit(() => after));
			canvas();
			await act(async () => shown.undo(before));
			const { half, rest } = pull(grab, 43, 71);
			half();
			if (seen) canvas();
			rest();
			await settle();
			const got = outcome(before);
			expect(got.turn).toBeCloseTo(want.turn, 6);
			expect(got.growth).toBeCloseTo(want.growth, 6);
			expect(want.turn !== 0 || want.growth !== 1).toBe(true);
			// The group's box is measured again once it's turned.
			if (grab === "corner") {
				expect(shown.live.x.value).toBeCloseTo(center.x, 6);
				expect(shown.live.y.value).toBeCloseTo(center.y, 6);
			}
		},
	);

	test("goes on from where an undo under way puts it, before the next move", async () => {
		await open([left.id]);
		drag(100, 100, 137);
		await settle();
		press(100, 237);
		move(130, 237);
		await act(async () => shown.undo(start));
		canvas();
		expect(liveOffset()).toEqual([30, 0]);
		release(130, 237);
		await settle();
		expect(poses()[0]).toEqual([30, 0]);
		expect(liveOffset()).toEqual([30, 0]);
	});

	test("counts later drags and undos from it too", async () => {
		await open([left.id]);
		drag(100, 100, 137);
		await settle();
		const once = shown.document;
		drag(100, 237, 137);
		await settle();
		await act(async () => shown.undo(once));
		await act(async () => shown.undo(start));
		drag(100, 374, 50);
		drag(100, 424, 50);
		await settle();
		expect(poses()[0]).toEqual([0, 100]);
		expect(liveOffset()).toEqual([0, 100]);
	});

	test.each([[true], [false]])(
		"keeps what it holds when an undo selects something else (canvas shows it: %s)",
		async (seen) => {
			await open([left.id]);
			drag(100, 100, 137);
			await settle();
			await act(async () => shown.select([right.id]));
			canvas();
			press(600, 100);
			move(600, 200);
			await act(async () => shown.undo(start, [left.id]));
			if (seen) canvas();
			move(600, 237);
			release(600, 237);
			await settle();
			expect(shown.selected).toEqual([right.id]);
			expect(shown.live.activeId.value).toBe(right.id);
			expect(poses()).toEqual([
				[0, 0],
				[0, 137],
			]);
			expect(liveOffset(right)).toEqual([0, 137]);
		},
	);

	test.each([[true], [false]])(
		"moves a group, not what the undo selects (canvas shows it: %s)",
		async (seen) => {
			await open([left.id, right.id]);
			press(100, 100);
			await act(async () => shown.undo(start, [left.id]));
			if (seen) canvas();
			move(100, 237);
			release(100, 237);
			await settle();
			expect(shown.selected).toEqual([left.id, right.id]);
			expect(poses()).toEqual([
				[0, 137],
				[0, 137],
			]);
		},
	);

	test.each([[true], [false]])(
		"does nothing to a layer the undo removes (canvas shows it: %s)",
		async (seen) => {
			const without = deleteLayers(start, [right.id]);
			await open([right.id]);
			press(600, 100);
			move(600, 200);
			await act(async () => shown.undo(without, [left.id]));
			if (seen) canvas();
			move(600, 237);
			release(600, 237);
			await settle();
			expect(shown.document).toBe(without);
			expect(shown.selected).toEqual([left.id]);
			expect(shown.live.activeId.value).toBe(left.id);
			expect(liveOffset()).toEqual([0, 0]);
		},
	);

	test("draws a layer as the undo leaves it, wherever it's dragged", async () => {
		const resized = resizeBox(
			start,
			left.id,
			left.transform,
			120,
			80,
			layerBounds,
		);
		await open([left.id], false, resized);
		press(100, 100);
		move(100, 237);
		await act(async () => shown.undo(start));
		canvas();
		expect(liveOffset()).toEqual([0, 137]);
		expect(readLiveBox(shown.live)).toEqual(layerBounds(left));
	});

	test("cancels to where the undo put it", async () => {
		await open([left.id]);
		drag(100, 100, 137);
		await settle();
		press(100, 237);
		move(100, 300);
		await act(async () => shown.undo(start));
		canvas();
		release(100, 300, true);
		expect(liveOffset()).toEqual([0, 0]);
	});

	test("copies a layer from where the undo put it", async () => {
		altHeld.value = true;
		await open([left.id]);
		await act(async () =>
			shown.undo(changed(start, [left.id], moved), [right.id]),
		);
		drag(100, 100, 137);
		await app();
		expect(shown.selected).toEqual([left.id]);
		expect(onCopy).toHaveBeenCalledWith(
			[left.id],
			expect.objectContaining({ dx: 0, dy: 137 }),
		);
	});
});

describe("group transforms with a locked redaction", () => {
	const card = createShapeLayer(
		"rectangle",
		{ x: 300, y: 300, width: 200, height: 120, rotation: 0 },
		{ color: "#0A84FF", strokeWidth: 4, fillMode: "filled" },
	);
	const cover = {
		...createRedactionBox(
			{ x: 240, y: 280, width: 120, height: 40 },
			{ type: "blur", radius: 12 },
		),
		locked: true,
	};
	const singleGroupDoc: EditorDocument = {
		...createBlankDocument(2000, 1000, "#FFFFFF"),
		layers: [card, cover],
		groups: [{ id: "g", name: "Group 1", layerIds: [card.id, cover.id] }],
	};

	test("immediate drag from unselected moves locked redaction live and matches commit with no jump", async () => {
		await open([], false, singleGroupDoc);
		press(300, 300);
		move(440, 390);
		// Live preview moves both layers together as a group before release.
		expect(shown.live.activeId.value).toBe(SELECTION_GROUP_ID);
		expect(shown.live.groupIds.value).toEqual([card.id, cover.id]);
		const liveCover = liveTransformOf(shown.live, cover.id, cover.transform);
		expect(liveCover.x).toBeCloseTo(cover.transform.x + 140, 6);
		expect(liveCover.y).toBeCloseTo(cover.transform.y + 90, 6);

		release(440, 390);
		await app();
		canvas();
		expect(shown.selected).toEqual([card.id]);
		const committedCard = findLayer(shown.document, card.id);
		const committedCover = findLayer(shown.document, cover.id);
		expect(committedCard?.transform.x).toBeCloseTo(card.transform.x + 140, 6);
		expect(committedCard?.transform.y).toBeCloseTo(card.transform.y + 90, 6);
		expect(committedCover?.transform.x).toBeCloseTo(liveCover.x, 6);
		expect(committedCover?.transform.y).toBeCloseTo(liveCover.y, 6);
		expect(committedCover?.locked).toBe(true);
	});

	test("scaling and rotating via handles keep live and committed redaction poses aligned", async () => {
		await open([card.id], false, singleGroupDoc);
		const corner = handlePosition(
			readLiveTransform(shown.live),
			readLiveBox(shown.live),
			"bottom-right",
			handleMetrics.knobOffset,
			readLiveHandleExtras(shown.live),
		);
		press(corner.x, corner.y);
		move(corner.x + 50, corner.y + 30);
		const liveScaledTransform = liveTransformOf(
			shown.live,
			cover.id,
			cover.transform,
		);
		const liveScaledBox = liveBoxOf(shown.live, cover.id, layerBounds(cover));
		release(corner.x + 50, corner.y + 30);
		await app();
		canvas();
		const scaledCover = findLayer(shown.document, cover.id);
		expect(scaledCover?.type).toBe("redaction");
		expect(scaledCover?.transform.x).toBeCloseTo(liveScaledTransform.x, 5);
		expect(scaledCover?.transform.y).toBeCloseTo(liveScaledTransform.y, 5);
		expect(
			scaledCover?.type === "redaction" &&
				scaledCover.shape === "box" &&
				scaledCover.width / 2,
		).toBeCloseTo(liveScaledBox.halfWidth, 5);
		expect(scaledCover?.locked).toBe(true);

		const knob = handlePosition(
			readLiveTransform(shown.live),
			readLiveBox(shown.live),
			"rotate",
			handleMetrics.knobOffset,
			readLiveHandleExtras(shown.live),
		);
		press(knob.x, knob.y);
		move(knob.x + 120, knob.y + 80);
		const liveTurned = liveTransformOf(
			shown.live,
			cover.id,
			scaledCover?.transform ?? cover.transform,
		);
		release(knob.x + 120, knob.y + 80);
		await app();
		canvas();
		const turnedCover = findLayer(shown.document, cover.id);
		expect(turnedCover?.transform.x).toBeCloseTo(liveTurned.x, 5);
		expect(turnedCover?.transform.y).toBeCloseTo(liveTurned.y, 5);
		expect(turnedCover?.transform.rotation).toBeCloseTo(liveTurned.rotation, 5);
	});

	test("does not snap to its own locked redaction and snaps using the protruding redaction edge", async () => {
		const protruding = {
			...createRedactionBox(
				{ x: 380, y: 280, width: 120, height: 40 },
				{ type: "solid", color: "#000000" },
			),
			locked: true,
		};
		const guide = createShapeLayer(
			"rectangle",
			{ x: 580, y: 700, width: 100, height: 40, rotation: 0 },
			{ color: "#FF3B30", strokeWidth: 2, fillMode: "filled" },
		);
		// Card right edge is 400; protruding redaction right edge is 500; guide left edge is 530.
		const doc: EditorDocument = {
			...createBlankDocument(2000, 1000, "#FFFFFF"),
			layers: [card, protruding, guide],
			groups: [{ id: "g", name: "G", layerIds: [card.id, protruding.id] }],
		};
		await open([card.id], false, doc);
		// Move by +3 px: would snap to protruding's own old right edge (500) if it were in snapLines.
		press(300, 300);
		move(303, 300);
		expect(shown.live.guideX.value).toBeNull();
		move(325, 300);
		// Protruding redaction's right edge (500 + 25 = 525) snaps to guide's left edge (530).
		expect(shown.live.guideX.value).toBe(530);
		release(325, 300);
		await app();
		canvas();
		expect(findLayer(shown.document, card.id)?.transform.x).toBeCloseTo(330, 5);
		expect(findLayer(shown.document, protruding.id)?.transform.x).toBeCloseTo(
			protruding.transform.x + 30,
			5,
		);
	});

	test("singleHeld drills into one unlocked layer of a multi-unlocked group without moving its locked redaction", async () => {
		const extra = createShapeLayer(
			"rectangle",
			{ x: 600, y: 300, width: 80, height: 60, rotation: 0 },
			{ color: "#34C759", strokeWidth: 4, fillMode: "filled" },
		);
		const doc: EditorDocument = {
			...createBlankDocument(2000, 1000, "#FFFFFF"),
			layers: [card, cover, extra],
			groups: [{ id: "g", name: "G", layerIds: [card.id, cover.id, extra.id] }],
		};
		singleHeld.value = true;
		await open([], false, doc);
		press(300, 300);
		move(350, 340);
		expect(shown.live.activeId.value).toBe(card.id);
		expect(liveTransformOf(shown.live, cover.id, cover.transform)).toEqual(
			cover.transform,
		);
		release(350, 340);
		await app();
		canvas();
		expect(shown.selected).toEqual([card.id]);
		expect(findLayer(shown.document, card.id)?.transform.x).toBeCloseTo(350, 5);
		expect(findLayer(shown.document, cover.id)?.transform).toEqual(
			cover.transform,
		);
	});

	test("leaves a stationary locked redaction put when only its locked photo is beneath it", async () => {
		const lockedCard = { ...card, locked: true };
		const label = createShapeLayer(
			"rectangle",
			{ x: 700, y: 500, width: 100, height: 40, rotation: 0 },
			{ color: "#34C759", strokeWidth: 4, fillMode: "filled" },
		);
		const doc: EditorDocument = {
			...createBlankDocument(2000, 1000, "#FFFFFF"),
			layers: [lockedCard, cover, label],
			groups: [
				{ id: "g", name: "G", layerIds: [lockedCard.id, cover.id, label.id] },
			],
		};
		await open([label.id], false, doc);
		expect(shown.live.activeId.value).toBe(label.id);
		press(700, 500);
		move(780, 560);
		expect(liveTransformOf(shown.live, cover.id, cover.transform)).toEqual(
			cover.transform,
		);
		release(780, 560);
		await app();
		canvas();
		expect(findLayer(shown.document, label.id)?.transform.x).toBeCloseTo(
			780,
			5,
		);
		expect(findLayer(shown.document, cover.id)?.transform).toEqual(
			cover.transform,
		);
	});

	test("moves a hidden locked redaction on commit without expanding visible bounds", async () => {
		const hiddenFar = {
			...createRedactionBox(
				{ x: 900, y: 700, width: 120, height: 40 },
				{ type: "solid", color: "#000000" },
			),
			locked: true,
			hidden: true,
		};
		const doc: EditorDocument = {
			...createBlankDocument(2000, 1000, "#FFFFFF"),
			layers: [card, hiddenFar],
			groups: [{ id: "g", name: "G", layerIds: [card.id, hiddenFar.id] }],
		};
		await open([card.id], false, doc);
		expect(shown.live.activeId.value).toBe(SELECTION_GROUP_ID);
		expect(readLiveBox(shown.live)).toEqual(layerBounds(card));
		press(300, 300);
		move(360, 340);
		release(360, 340);
		await app();
		canvas();
		expect(findLayer(shown.document, card.id)?.transform.x).toBeCloseTo(360, 5);
		expect(findLayer(shown.document, hiddenFar.id)?.transform.x).toBeCloseTo(
			hiddenFar.transform.x + 60,
			5,
		);
	});

	test("mid-drag undo keeps only unlocked ids in selection", async () => {
		await open([card.id], false, singleGroupDoc);
		press(300, 300);
		move(340, 320);
		await act(async () => shown.undo(singleGroupDoc, []));
		canvas();
		await app();
		canvas();
		expect(shown.selected).toEqual([card.id]);
		release(340, 320);
		await app();
		canvas();
		expect(shown.selected).toEqual([card.id]);
		expect(findLayer(shown.document, cover.id)?.transform.x).toBeCloseTo(
			cover.transform.x + 40,
			5,
		);
	});
});
