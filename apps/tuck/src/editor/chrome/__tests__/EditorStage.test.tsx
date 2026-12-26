import { expect, jest, test } from "@jest/globals";
import { act, render } from "@testing-library/react-native";
import type { ComponentProps } from "react";
import { StyleSheet, Text } from "react-native";
import { EditorCanvas } from "../../canvas/EditorCanvas";
import { EditorStage } from "../EditorStage";

jest.mock("../../canvas/EditorCanvas", () => {
	const { View } =
		jest.requireActual<typeof import("react-native")>("react-native");
	return { EditorCanvas: jest.fn(() => <View testID="canvas" />) };
});
jest.mock("../StageNotices", () => ({ StageNotices: () => null }));

const lastCanvas = () => {
	const props = jest.mocked(EditorCanvas).mock.lastCall?.[0];
	if (!props) throw new Error("expected a canvas");
	return props;
};

const before = {};
const after = {};

type Tool = { sessionId: number; title: string };

async function openStage() {
	const shown = new Map<number, () => void>();
	const stage = (activeTool: Tool | null, document: object) => {
		const renderStage = (_coveredBottom: number, onShown: () => void) => {
			if (activeTool) shown.set(activeTool.sessionId, onShown);
			return <Text>{activeTool?.title}</Text>;
		};
		const props = {
			layout: { coveredBottom: 0, trayInset: 0, coveredRight: 0 },
			activeTool: activeTool && { ...activeTool, renderStage },
			content: { canvas: { document }, notices: {} },
		} as unknown as ComponentProps<typeof EditorStage>;
		return <EditorStage {...props} />;
	};
	const { queryByText, getByTestId, rerender } = await render(
		stage(null, before),
	);
	return {
		queryByText,
		show: (activeTool: Tool | null, document: object = before) =>
			rerender(stage(activeTool, document)),
		drawn: (sessionId: number) => act(() => shown.get(sessionId)?.()),
		// Of the view around the canvas.
		canvasTouches: () =>
			StyleSheet.flatten(getByTestId("canvas").parent?.props.style)
				.pointerEvents,
	};
}

const crop = { sessionId: 1, title: "Crop" };
const again = { sessionId: 2, title: "Crop again" };

test("the canvas keeps its picture until a tool's stage is drawn over it", async () => {
	const { show, drawn, canvasTouches } = await openStage();
	expect(canvasTouches()).toBeUndefined();
	await show(crop);
	expect(lastCanvas()).toMatchObject({
		covered: false,
		onUncovered: undefined,
	});
	expect(canvasTouches()).toBe("none");
	await drawn(1);
	expect(lastCanvas().covered).toBe(true);
	expect(canvasTouches()).toBe("none");
});

test("a closed tool's stage stays up until the canvas has drawn again", async () => {
	const { queryByText, show, drawn, canvasTouches } = await openStage();
	await show(crop);
	await drawn(1);
	await show(null, after);
	expect(queryByText("Crop")).not.toBeNull();
	expect(lastCanvas().covered).toBe(false);
	expect(canvasTouches()).toBeUndefined();

	await act(() => lastCanvas().onUncovered?.());
	expect(queryByText("Crop")).toBeNull();
	expect(lastCanvas().onUncovered).toBeUndefined();
});

test("a stage closed before it's drawn goes at once", async () => {
	const { queryByText, show } = await openStage();
	await show(crop);
	await show(null);
	expect(queryByText("Crop")).toBeNull();
	expect(lastCanvas()).toMatchObject({
		covered: false,
		onUncovered: undefined,
	});
});

test("a crop applied that early still has the old picture covered first", async () => {
	const { queryByText, show } = await openStage();
	await show(crop);
	await show(null, after);
	expect(queryByText("Crop")).not.toBeNull();
	expect(lastCanvas()).toMatchObject({ covered: true, onUncovered: undefined });
	await act(() => lastCanvas().onCovered?.());
	expect(queryByText("Crop")).not.toBeNull();
	expect(lastCanvas().covered).toBe(false);
	await act(() => lastCanvas().onUncovered?.());
	expect(queryByText("Crop")).toBeNull();
});

test("a tool opened while the last one's stage is still up", async () => {
	const { queryByText, show, drawn } = await openStage();
	await show(crop);
	await drawn(1);
	await show(null, after);
	const { onUncovered } = lastCanvas();
	await show(again, after);
	// The canvas hasn't drawn again, so the first stage has to stay.
	expect(queryByText("Crop")).not.toBeNull();
	expect(lastCanvas().covered).toBe(false);
	await act(() => onUncovered?.());
	expect(queryByText("Crop")).toBeNull();
	expect(queryByText("Crop again")).not.toBeNull();
	expect(lastCanvas().covered).toBe(false);
	await drawn(2);
	// A late report from the first.
	await drawn(1);
	await act(() => onUncovered?.());
	expect(queryByText("Crop again")).not.toBeNull();
	expect(lastCanvas().covered).toBe(true);
});
