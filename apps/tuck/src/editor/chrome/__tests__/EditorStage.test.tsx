import { expect, jest, test } from "@jest/globals";
import { act, render } from "@testing-library/react-native";
import type { ComponentProps } from "react";
import { Text } from "react-native";
import { EditorCanvas } from "../../canvas/EditorCanvas";
import { EditorStage } from "../EditorStage";

jest.mock("../../canvas/EditorCanvas", () => ({
	EditorCanvas: jest.fn(() => null),
}));
jest.mock("../StageNotices", () => ({ StageNotices: () => null }));

const lastCanvas = () => {
	const props = jest.mocked(EditorCanvas).mock.lastCall?.[0];
	if (!props) throw new Error("expected a canvas");
	return props;
};

function stage(activeTool: { sessionId: number; title: string } | null) {
	const renderStage = () => <Text>{activeTool?.title}</Text>;
	const props = {
		layout: { coveredBottom: 0, trayInset: 0, coveredRight: 0 },
		activeTool: activeTool && { ...activeTool, renderStage },
		content: { canvas: {}, notices: {} },
	} as unknown as ComponentProps<typeof EditorStage>;
	return <EditorStage {...props} />;
}

const crop = { sessionId: 1, title: "Crop" };

test("a closed tool's stage stays up until the canvas has drawn again", async () => {
	const { queryByText, rerender } = await render(stage(crop));
	expect(lastCanvas()).toMatchObject({ covered: true, onUncovered: undefined });

	await rerender(stage(null));
	expect(queryByText("Crop")).not.toBeNull();
	expect(lastCanvas().covered).toBe(false);

	await act(() => lastCanvas().onUncovered?.());
	expect(queryByText("Crop")).toBeNull();
	expect(lastCanvas().onUncovered).toBeUndefined();
});

test("a tool opened meanwhile covers the canvas again", async () => {
	const { queryByText, rerender } = await render(stage(crop));
	await rerender(stage(null));
	const { onUncovered } = lastCanvas();
	await rerender(stage({ sessionId: 2, title: "Crop again" }));
	expect(lastCanvas().covered).toBe(true);
	// The report from before can still arrive.
	await act(() => onUncovered?.());
	expect(queryByText("Crop")).toBeNull();
	expect(queryByText("Crop again")).not.toBeNull();
});
