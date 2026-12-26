import { describe, expect, jest, test } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { useRef } from "react";
import { StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import type { SharedValue } from "react-native-reanimated";
import * as reanimated from "react-native-reanimated";
import {
	EditorContext,
	type EditorContextValue,
} from "../../tools/editorContext";
import { HeaderActions, LayersButton } from "../HeaderActions";

type Tap = {
	onBegin: () => void;
	onDeactivate: (event: { canceled: boolean }) => void;
};
let mockTaps: Tap[] = [];
jest.mock("react-native-gesture-handler", () => {
	const actual = jest.requireActual<
		typeof import("react-native-gesture-handler")
	>("react-native-gesture-handler");
	return {
		...actual,
		useTapGesture: (config: Tap) => {
			mockTaps.push(config);
			return actual.useTapGesture(config as never);
		},
	};
});

const nothing = () => {};

// Android clips a line that's taller than the room inside its box, and
// `maxFontSizeMultiplier` caps the font size there but not the line height.
function expectNumberToFit(text: string) {
	const number = screen.getByText(text);
	const { lineHeight } = StyleSheet.flatten(number.props.style);
	const { height, borderWidth } = StyleSheet.flatten(
		number.parent?.props.style,
	);
	expect(number.props.allowFontScaling).toBe(false);
	expect(lineHeight).toBeLessThanOrEqual(height - 2 * borderWidth);
}

describe.each(["dock", "tile"] as const)("the %s Layers button", (variant) => {
	test.each([
		["closed", { open: false }],
		["open", { open: true }],
		["disabled", { open: false, disabled: true }],
	])("fits its count at the largest text size when %s", async (_, state) => {
		await render(
			<LayersButton
				{...state}
				variant={variant}
				count={3}
				onToggle={nothing}
			/>,
		);
		expectNumberToFit("3");
	});

	test("shows 99+ above 99 and says the true count", async () => {
		await render(
			<LayersButton
				open={false}
				variant={variant}
				count={120}
				onToggle={nothing}
			/>,
		);
		expectNumberToFit("99+");
		expect(screen.getByLabelText("Layers, 120")).toBeTruthy();
	});
});

test.each([false, true])(
	"the Inspector button fits its count (open: %s)",
	async (open) => {
		await render(
			<HeaderActions
				canUndo={false}
				canRedo={false}
				onUndo={nothing}
				onRedo={nothing}
				inspector={{ open, count: 3, showBadge: true, onToggle: nothing }}
			/>,
			{ wrapper: GestureHandlerRootView },
		);
		expectNumberToFit("3");
		const tip = open ? "Hide inspector" : "Show inspector";
		expect(screen.getByLabelText(`${tip}, 3 layers`)).toBeTruthy();
	},
);

describe("Undo and Redo", () => {
	// The mocked `scheduleOnRN` calls back from a microtask.
	const landed = () => Promise.resolve();
	const renderHistory = async (enabled: boolean) => {
		const canvasTouched = { value: false } as SharedValue<boolean>;
		// The mock's shared values drop what they're given.
		jest
			.spyOn(reanimated, "useSharedValue")
			.mockImplementation(
				((value: unknown) => useRef({ value }).current) as never,
			);
		const pressed: string[] = [];
		mockTaps = [];
		await render(
			<EditorContext.Provider
				value={{ canvasTouched } as unknown as EditorContextValue}
			>
				<HeaderActions
					canUndo={enabled}
					canRedo={enabled}
					onUndo={() => pressed.push("undo")}
					onRedo={() => pressed.push("redo")}
				/>
			</EditorContext.Provider>,
			{ wrapper: GestureHandlerRootView },
		);
		return { pressed, canvasTouched, taps: mockTaps };
	};

	test("act on the tap from the UI thread, not on the touch React hears of", async () => {
		const { pressed, taps } = await renderHistory(true);
		const touch = { nativeEvent: { touches: [] } };
		await fireEvent.press(screen.getByLabelText("Undo"), touch);
		await fireEvent.press(screen.getByLabelText("Redo"), touch);
		expect(pressed).toEqual([]);

		taps[0]?.onDeactivate({ canceled: false });
		taps[1]?.onDeactivate({ canceled: false });
		taps[0]?.onDeactivate({ canceled: true });
		await landed();
		expect(pressed).toEqual(["undo", "redo"]);
	});

	test("take a tap while dimmed, as a stroke may be on its way", async () => {
		const { pressed, taps } = await renderHistory(false);
		taps[0]?.onDeactivate({ canceled: false });
		taps[1]?.onDeactivate({ canceled: false });
		await landed();
		expect(pressed).toEqual(["undo", "redo"]);
	});

	test("ignore a tap that starts while a finger is on the canvas", async () => {
		const { pressed, canvasTouched, taps } = await renderHistory(true);
		const [undo] = taps;
		canvasTouched.value = true;
		undo?.onBegin();
		canvasTouched.value = false;
		undo?.onDeactivate({ canceled: false });
		await landed();
		expect(pressed).toEqual([]);

		undo?.onBegin();
		undo?.onDeactivate({ canceled: false });
		await landed();
		expect(pressed).toEqual(["undo"]);
	});

	test("still answer a screen reader or a keyboard, which don't touch", async () => {
		const { pressed } = await renderHistory(true);
		const target = {};
		await fireEvent(screen.getByLabelText("Undo"), "click", {
			nativeEvent: {},
			target,
			currentTarget: target,
		});
		expect(pressed).toEqual(["undo"]);
	});
});
