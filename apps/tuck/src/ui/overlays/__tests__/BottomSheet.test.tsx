import { afterEach, expect, jest, test } from "@jest/globals";
import { render, screen } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import * as keyboard from "../../useKeyboardOverlap";
import { BottomSheet } from "../BottomSheet";
import { SheetScrollView } from "../SheetScrollView";

const SAFE_BOTTOM = 20;

async function paddingBelow(keyboardOverlap: number) {
	jest.spyOn(keyboard, "useKeyboardOverlap").mockReturnValue(keyboardOverlap);
	await render(
		<SafeAreaProvider
			initialMetrics={{
				frame: { x: 0, y: 0, width: 400, height: 800 },
				insets: { top: 40, left: 0, right: 0, bottom: SAFE_BOTTOM },
			}}
		>
			<GestureHandlerRootView>
				<BottomSheet title="Frame" closeLabel="Close" onClose={() => {}}>
					<SheetScrollView>
						<Text>Field</Text>
					</SheetScrollView>
				</BottomSheet>
			</GestureHandlerRootView>
		</SafeAreaProvider>,
	);
	let padding = 0;
	let view = screen.getByText("Field").parent;
	while (view) {
		padding += Number(StyleSheet.flatten(view.props.style)?.paddingBottom ?? 0);
		view = view.parent;
	}
	return padding;
}

afterEach(() => {
	jest.restoreAllMocks();
});

test("a sheet ends at the keyboard's top edge, or the safe area without one", async () => {
	expect(await paddingBelow(0)).toBe(SAFE_BOTTOM);
	expect(await paddingBelow(300)).toBe(300);
});

test("a sheet's scroll view knows how much the keyboard covers", async () => {
	const scrolls = jest.spyOn(keyboard, "useScrollFocusedIntoView");
	await paddingBelow(300);
	expect(scrolls).toHaveBeenLastCalledWith(
		expect.anything(),
		expect.anything(),
		300,
	);
});
