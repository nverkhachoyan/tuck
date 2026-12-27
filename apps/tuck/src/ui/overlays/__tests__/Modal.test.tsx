import { expect, jest, test } from "@jest/globals";
import { act, render } from "@testing-library/react-native";
import { Text } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import { dismissOpenModals, Modal } from "../Modal";

function Draggable() {
	return (
		<GestureDetector gesture={usePanGesture({})}>
			<Text>Drag me</Text>
		</GestureDetector>
	);
}

// Without a root above it, rendering a gesture throws.
test("a modal is a gesture root of its own", async () => {
	const { getByText } = await render(
		<Modal visible>
			<Draggable />
		</Modal>,
	);
	expect(getByText("Drag me")).toBeTruthy();
});

test("dismissOpenModals closes only visible modals", async () => {
	const closeVisible = jest.fn<() => void>();
	const closeHidden = jest.fn<() => void>();
	const { rerender, unmount } = await render(
		<>
			<Modal visible onRequestClose={closeVisible}>
				<Text>Open</Text>
			</Modal>
			<Modal visible={false} onRequestClose={closeHidden}>
				<Text>Hidden</Text>
			</Modal>
		</>,
	);

	await act(() => dismissOpenModals());
	expect(closeVisible).toHaveBeenCalledTimes(1);
	expect(closeHidden).not.toHaveBeenCalled();

	closeVisible.mockClear();
	await rerender(
		<Modal visible={false} onRequestClose={closeVisible}>
			<Text>Closed</Text>
		</Modal>,
	);
	await act(() => dismissOpenModals());
	expect(closeVisible).not.toHaveBeenCalled();
	await unmount();
});
