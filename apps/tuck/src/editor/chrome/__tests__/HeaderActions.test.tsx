import { describe, expect, test } from "@jest/globals";
import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { HeaderActions, LayersButton } from "../HeaderActions";

const nothing = () => {};

// Android draws no line that's taller than the room inside its box.
function expectNumberToFit(text: string) {
	const number = screen.getByText(text);
	const { lineHeight } = StyleSheet.flatten(number.props.style);
	const cap = number.props.maxFontSizeMultiplier;
	const { height, borderWidth } = StyleSheet.flatten(
		number.parent?.props.style,
	);
	// React Native reads 0 as no cap at all.
	expect(cap).toBeGreaterThanOrEqual(1);
	expect(lineHeight * cap).toBeLessThanOrEqual(height - 2 * borderWidth);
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
		);
		expectNumberToFit("3");
		const tip = open ? "Hide inspector" : "Show inspector";
		expect(screen.getByLabelText(`${tip}, 3 layers`)).toBeTruthy();
	},
);
