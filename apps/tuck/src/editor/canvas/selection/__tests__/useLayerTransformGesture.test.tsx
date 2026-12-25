import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { act, render } from "@testing-library/react-native";
import { useRef, useState } from "react";
import * as gestures from "react-native-gesture-handler";
import * as reanimated from "react-native-reanimated";
import * as worklets from "react-native-worklets";
import {
	createBlankDocument,
	type EditorDocument,
	findLayer,
} from "../../../document/document";
import {
	deleteLayers,
	transformLayer,
	transformLayers,
} from "../../../layers/layerEdits";
import { createShapeLayer } from "../../../layers/shape/shape";
import type { DocumentViewport } from "../../viewport/viewport";
import { layerBounds } from "../layerBounds";
import { layerTargets } from "../layerTargets";
import {
	type LiveTransform,
	SyncSelection,
	useLiveTransform,
} from "../liveTransform";
import { useLayerTransformGesture } from "../useLayerTransformGesture";
import { useSelectionFrame } from "../useSelectionFrame";

jest.mock("react-native-gesture-handler", () => ({
	...jest.requireActual<object>("react-native-gesture-handler"),
	usePanGesture: jest.fn(),
	useCompetingGestures: () => ({}),
	useSimultaneousGestures: () => ({}),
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

type PanConfig = NonNullable<Parameters<typeof gestures.usePanGesture>[0]>;
type Pan = Omit<PanConfig, "onUpdate"> & { onUpdate?: (event: never) => void };
type Shown = {
	live: LiveTransform;
	document: EditorDocument;
	selected: readonly string[];
	edit: (change: (document: EditorDocument) => EditorDocument) => void;
	select: (ids: readonly string[]) => void;
};

let pan: Pan;
let shown: Shown;
// What each thread has been sent and hasn't run yet.
let toApp: (() => void)[] = [];
let toCanvas: (() => void)[] = [];

beforeEach(() => {
	toApp = [];
	toCanvas = [];
	jest.mocked(gestures.usePanGesture).mockImplementation(((config: Pan) => {
		pan = config;
		return {};
	}) as never);
	jest.spyOn(worklets, "scheduleOnRN").mockImplementation(((
		job: (...args: unknown[]) => void,
		...args: unknown[]
	) => {
		toApp.push(() => job(...args));
	}) as never);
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
}: {
	initial: readonly string[];
	refuses: boolean;
}) {
	const live = useLiveTransform();
	const [document, setDocument] = useState(start);
	const [selected, select] = useState(initial);
	const edit = (change: (document: EditorDocument) => EditorDocument) => {
		if (!refuses) setDocument(change);
	};
	const layers = document.layers.filter(({ id }) => selected.includes(id));
	const { selectionFrame, handleCommitGroup } = useSelectionFrame({
		document,
		selectionRule: "transforms",
		selectedLayer: layers.length === 1 ? layers[0] : undefined,
		selectedLayers: layers,
		onCommitGroupTransform: (change) =>
			edit((now) => transformLayers(now, selected, change, layerBounds)),
	});
	const viewport: DocumentViewport = { scale: 1, offsetX: 0, offsetY: 0 };
	const { sent, landed } = useLayerTransformGesture({
		live,
		aspectLocked: { value: false } as never,
		layers: { value: layerTargets(document, 1) } as never,
		groups: { value: [] } as never,
		singleHeld: { value: false } as never,
		viewport,
		documentSize: { width: document.width, height: document.height },
		alone: { value: true } as never,
		onTap: () => {},
		onSelect: (id) => select([id]),
		onCommit: (id, transform) =>
			edit((now) => transformLayer(now, id, transform, layerBounds)),
		onCommitGroup: handleCommitGroup,
		onResize: () => {},
		onHover: () => {},
		onHoverEnd: () => {},
	});
	shown = { live, document, selected, edit, select };
	return (
		<SyncSelection
			live={live}
			frame={selectionFrame}
			sent={sent}
			landed={landed}
		/>
	);
}

// The app runs what drags sent it, each in a render of its own.
async function app() {
	for (const job of toApp.splice(0)) await act(async () => job());
}
function canvas() {
	for (const job of toCanvas.splice(0)) job();
}
const event = (x: number, y: number) =>
	({ x, y, numberOfPointers: 1, canceled: false }) as never;

function press(x: number, y: number) {
	pan.onBegin?.(event(x, y));
	pan.onActivate?.(event(x, y));
}
function move(x: number, y: number) {
	pan.onUpdate?.(event(x, y));
}
function release(x: number, y: number, canceled = false) {
	const lifted = { ...(event(x, y) as object), canceled } as never;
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
async function open(initial: readonly string[], refuses = false) {
	await render(<Canvas initial={initial} refuses={refuses} />);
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
		await act(async () => shown.edit(() => start));
		canvas();
		move(100, 374);
		expect(liveOffset()).toEqual([0, 274]);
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
