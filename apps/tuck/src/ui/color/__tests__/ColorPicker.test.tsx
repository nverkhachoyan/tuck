import { expect, jest, test } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Platform } from "react-native";
import { ColorPicker } from "../ColorPicker";

jest.mock("react-native-gesture-handler", () => ({
	Gesture: { Pan: jest.fn() },
	usePanGesture: jest.fn(),
	GestureDetector: ({ children }: { children: React.ReactNode }) => children,
}));

test("HexField Escape cancels typed draft and marks the event handled, while IME Escape does not", async () => {
	jest.replaceProperty(Platform, "OS", "web");
	const onChangeEnd = jest.fn();
	await render(<ColorPicker value="#FF3B30" onChangeEnd={onChangeEnd} />);

	const input = screen.getByLabelText("Hex color");
	await fireEvent(input, "focus");
	await fireEvent.changeText(input, "#00FF00");

	const imePrevent = jest.fn();
	await fireEvent(input, "keyPress", {
		nativeEvent: { key: "Escape", isComposing: true },
		preventDefault: imePrevent,
	});
	expect(imePrevent).not.toHaveBeenCalled();
	expect(input.props.value).toBe("#00FF00");

	const escPrevent = jest.fn();
	await fireEvent(input, "keyPress", {
		nativeEvent: { key: "Escape" },
		preventDefault: escPrevent,
	});
	await fireEvent(input, "blur");
	expect(escPrevent).toHaveBeenCalledTimes(1);
	expect(input.props.value).toBe("#FF3B30");
	expect(onChangeEnd).not.toHaveBeenCalled();
});
