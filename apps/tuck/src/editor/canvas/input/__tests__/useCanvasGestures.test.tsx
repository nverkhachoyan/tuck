import { describe, expect, jest, test } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import { useRef } from "react";
import type { LayoutChangeEvent, ViewInstance } from "react-native";
import { makeMutable } from "react-native-reanimated";
import type { DialScale } from "../../../controls/dialDrag";
import { createDocumentFromImage } from "../../../document/document";
import type { Layer } from "../../../layers/layer";
import { createTextLayer } from "../../../layers/text/text";
import { useLiveTransform } from "../../selection/liveTransform";
import { useCanvasViewport } from "../../viewport/useCanvasViewport";
import type { CanvasInput } from "../canvasInput";
import { useCanvasGestures } from "../useCanvasGestures";

const document = createDocumentFromImage("file:///photo.jpg", 400, 200, true);
const photo = document.layers[0] as Layer;
const imageId = photo.id;
const stroke = { type: "pen", color: "#FF3B30", width: 10 } as const;
const effect = { type: "solid", color: "#000000" } as const;

const INPUTS: CanvasInput[] = [
	{ type: "select" },
	{ type: "select", marquee: true },
	{ type: "select", box: true },
	{ type: "tool", tool: { type: "draw", brush: stroke } },
	{ type: "tool", tool: { type: "draw", brush: stroke, tapered: true } },
	{
		type: "tool",
		tool: { type: "erase", mode: "stroke", width: 10, scope: null },
	},
	{
		type: "tool",
		tool: {
			type: "drawShape",
			shape: "rectangle",
			style: { color: "#FF3B30", strokeWidth: 8 },
		},
	},
	{ type: "tool", tool: { type: "redactBox", effect } },
	{ type: "tool", tool: { type: "redactBrush", brush: stroke, effect } },
	{ type: "tool", tool: { type: "cutBrush", layerId: imageId, brush: stroke } },
	{ type: "tool", tool: { type: "pickSubject", layerId: imageId } },
	{ type: "tool", tool: { type: "fillBrush", width: 10, filling: [] } },
	{ type: "tool", tool: { type: "pickColor" } },
	{
		type: "editText",
		layer: createTextLayer(document, "Hello"),
		textTransform: createTextLayer(document, "Hello").transform,
		text: "Hello",
		indexAt: () => 0,
		onSelect: () => {},
		onTap: () => {},
		onDone: () => {},
	},
	{ type: "regions", imageId, regions: [], onTap: () => {} },
	{ type: "view" },
	{
		type: "dial",
		imageId,
		drag: {
			value: makeMutable(0),
			scale: {} as DialScale,
			max: 100,
			onBegin: () => {},
			onChange: () => {},
			onEnd: () => {},
		},
	},
];

type Props = { input: CanvasInput; selectedLayers: Layer[]; undo?: () => void };

async function renderGestures(initialProps: Props) {
	const hook = await renderHook(
		({ input, selectedLayers, undo }: Props) => {
			const live = useLiveTransform();
			const view = useCanvasViewport({
				document,
				insets: { bottom: 0, tray: 0 },
				rulers: false,
				containerRef: useRef<ViewInstance>(null),
			});
			const { canvasGesture } = useCanvasGestures(
				{
					document,
					undos: 0,
					live,
					touched: makeMutable(false),
					selectedLayers,
					input,
					spacePans: true,
					onSelectLayer: jest.fn(),
					onSelectLayers: jest.fn(),
					onToggleSelectLayers: jest.fn(),
					onCommitTransform: jest.fn(),
					onCommitGroupTransform: jest.fn(),
					onResizeBox: jest.fn(),
					onNudgeSelection: jest.fn(),
					onToolStroke: jest.fn(),
					onToolInteractionEnd: jest.fn(),
					onUndo: undo,
				},
				view,
			);
			return { canvasGesture, handleLayout: view.handleLayout };
		},
		{ initialProps },
	);
	const layout = { width: 400, height: 400 };
	await act(() =>
		hook.result.current.handleLayout({
			nativeEvent: { layout },
		} as LayoutChangeEvent),
	);
	return hook;
}

describe("useCanvasGestures", () => {
	// Gesture Handler attaches its handlers again when the list changes, which
	// drops a drag, and warns about it on web.
	test("keeps the same gestures whatever the input and the selection", async () => {
		const [first, ...rest] = INPUTS;
		const { result, rerender } = await renderGestures({
			input: first as CanvasInput,
			selectedLayers: [],
		});
		const handlers = result.current.canvasGesture.handlerTags;
		expect(new Set(handlers).size).toBe(handlers.length);

		for (const input of [...rest, first as CanvasInput]) {
			for (const selectedLayers of [[photo], []]) {
				for (const undo of [() => {}, undefined]) {
					await rerender({ input, selectedLayers, undo });
					expect(result.current.canvasGesture.handlerTags).toEqual(handlers);
				}
			}
		}
	});
});
