import { expect, test } from "@jest/globals";
import { render } from "@testing-library/react-native";
import { Text } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import { Modal } from "../Modal";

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
