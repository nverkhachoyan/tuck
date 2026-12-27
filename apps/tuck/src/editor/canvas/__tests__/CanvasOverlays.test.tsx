import { expect, jest, test } from "@jest/globals";
import { fireEvent, render } from "@testing-library/react-native";
import { type ComponentProps, useEffect } from "react";
import { View } from "react-native";
import { space } from "@/ui/theme";
import { CanvasOverlays } from "../CanvasOverlays";

function Strip({ onUnmount }: { onUnmount: () => void }) {
	useEffect(() => onUnmount, [onUnmount]);
	return null;
}

function makeProps(overrides: Record<string, unknown> = {}) {
	return {
		view: {
			size: { width: 390, height: 600 },
			viewport: { scale: 1 },
			zoom: null,
		},
		interaction: {
			selection: { id: "a", layerIds: ["a"], transforms: true },
			interacting: { value: false },
		},
		insets: { bottom: 0, tray: 0 },
		showPhoneControls: true,
		...overrides,
	} as unknown as ComponentProps<typeof CanvasOverlays>;
}

test("the phone's selection strip stays mounted for another layer, with the press on it", async () => {
	const unmounted = jest.fn<() => void>();
	const overlays = (selectedId: string) => (
		<CanvasOverlays
			{...makeProps({
				interaction: {
					selection: {
						id: selectedId,
						layerIds: [selectedId],
						transforms: true,
					},
					interacting: { value: false },
				},
				selectionBar: <Strip onUnmount={unmounted} />,
			})}
		/>
	);
	const { rerender, unmount } = await render(overlays("a"));
	await rerender(overlays("b"));
	expect(unmounted).not.toHaveBeenCalled();
	await unmount();
	expect(unmounted).toHaveBeenCalledTimes(1);
});

test("reports the measured phone bottom overlay height and resets to 0 when hidden or unmounted", async () => {
	const onPhoneBottomHeight = jest.fn<(height: number) => void>();
	const { getByTestId, rerender, unmount } = await render(
		<CanvasOverlays
			{...makeProps({
				selectionBar: <View testID="strip" />,
				onPhoneBottomHeight,
			})}
		/>,
	);

	// Walk up from the strip to the `phoneBottom` container with `onLayout`.
	let node = getByTestId("strip").parent;
	while (node && typeof node.props.onLayout !== "function") {
		node = node.parent;
	}
	if (!node) throw new Error("expected phoneBottom container with onLayout");

	await fireEvent(node, "layout", {
		nativeEvent: { layout: { x: 0, y: 0, width: 366, height: 38.4 } },
	});
	expect(onPhoneBottomHeight).toHaveBeenLastCalledWith(39 + space.xs);

	// Larger height (e.g. stacked Fit or larger font scale) updates cleanly.
	await fireEvent(node, "layout", {
		nativeEvent: { layout: { x: 0, y: 0, width: 366, height: 82 } },
	});
	expect(onPhoneBottomHeight).toHaveBeenLastCalledWith(82 + space.xs);

	// Hiding the phone bottom controls resets the reported height to 0.
	await rerender(
		<CanvasOverlays
			{...makeProps({
				selectionBar: undefined,
				onPhoneBottomHeight,
			})}
		/>,
	);
	expect(onPhoneBottomHeight).toHaveBeenLastCalledWith(0);

	// Showing while editing text keeps the strip hidden and height at 0.
	await rerender(
		<CanvasOverlays
			{...makeProps({
				interaction: {
					selection: { id: "a", layerIds: ["a"], transforms: true },
					interacting: { value: false },
					editText: { editMenu: null },
				},
				selectionBar: <View testID="strip" />,
				onPhoneBottomHeight,
			})}
		/>,
	);
	expect(onPhoneBottomHeight).toHaveBeenLastCalledWith(0);

	// Re-show and unmount: cleanup resets to 0.
	await rerender(
		<CanvasOverlays
			{...makeProps({
				selectionBar: <View testID="strip" />,
				onPhoneBottomHeight,
			})}
		/>,
	);
	onPhoneBottomHeight.mockClear();
	await unmount();
	expect(onPhoneBottomHeight).toHaveBeenLastCalledWith(0);
});

test("renders the idle pastePill in phoneBottom, measures its height, and yields to selectionBar or text editing", async () => {
	const onPhoneBottomHeight = jest.fn<(height: number) => void>();
	const idleInteraction = {
		selection: { id: null, layerIds: [], transforms: true },
		interacting: { value: false },
	};
	const { getByTestId, queryByTestId, rerender } = await render(
		<CanvasOverlays
			{...makeProps({
				interaction: idleInteraction,
				pastePill: <View testID="paste-pill" />,
				onPhoneBottomHeight,
			})}
		/>,
	);

	// Idle with nothing selected shows pastePill inside phoneBottom and reports height.
	let node = getByTestId("paste-pill").parent;
	while (node && typeof node.props.onLayout !== "function") {
		node = node.parent;
	}
	if (!node) throw new Error("expected phoneBottom container with onLayout");

	await fireEvent(node, "layout", {
		nativeEvent: { layout: { x: 0, y: 0, width: 366, height: 36 } },
	});
	expect(onPhoneBottomHeight).toHaveBeenLastCalledWith(36 + space.xs);

	// Selecting a layer swaps pastePill for selectionBar in the same slot.
	await rerender(
		<CanvasOverlays
			{...makeProps({
				selectionBar: <View testID="strip" />,
				pastePill: <View testID="paste-pill" />,
				onPhoneBottomHeight,
			})}
		/>,
	);
	expect(getByTestId("strip")).toBeTruthy();
	expect(queryByTestId("paste-pill")).toBeNull();

	// Text editing hides phoneBottom and resets height to 0.
	await rerender(
		<CanvasOverlays
			{...makeProps({
				interaction: { ...idleInteraction, editText: { editMenu: null } },
				pastePill: <View testID="paste-pill" />,
				onPhoneBottomHeight,
			})}
		/>,
	);
	expect(queryByTestId("paste-pill")).toBeNull();
	expect(onPhoneBottomHeight).toHaveBeenLastCalledWith(0);

	// Clearing pastePill while idle resets height to 0.
	await rerender(
		<CanvasOverlays
			{...makeProps({
				interaction: idleInteraction,
				pastePill: undefined,
				onPhoneBottomHeight,
			})}
		/>,
	);
	expect(onPhoneBottomHeight).toHaveBeenLastCalledWith(0);
});
