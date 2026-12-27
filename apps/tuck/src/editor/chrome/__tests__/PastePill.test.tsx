import { describe, expect, jest, test } from "@jest/globals";
import { fireEvent, render } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { PastePill } from "../PastePill";
import { SelectionBarItems } from "../SelectionBar";
import { SelectionSheets } from "../SelectionSheets";

const SAFE_METRICS = {
	frame: { x: 0, y: 0, width: 390, height: 844 },
	insets: { top: 0, right: 0, bottom: 0, left: 0 },
};

function Wrapper({ children }: { children: ReactNode }) {
	return (
		<SafeAreaProvider initialMetrics={SAFE_METRICS}>
			<GestureHandlerRootView>{children}</GestureHandlerRootView>
		</SafeAreaProvider>
	);
}

function baseSelectionProps() {
	return {
		canMoveForward: false,
		canMoveBackward: false,
		stretched: false,
		onArrange: jest.fn(),
		onCopy: jest.fn(),
		onDuplicate: jest.fn(),
		onDelete: jest.fn(),
	};
}

describe("PastePill", () => {
	test("renders Paste and Clear buttons with button roles, labels, and >= 44 pt touch targets", async () => {
		const onPaste = jest.fn();
		const onClear = jest.fn();
		const { getByRole, rerender } = await render(
			<PastePill copiedCount={1} onPaste={onPaste} onClear={onClear} />,
		);

		const paste = getByRole("button", { name: "Paste" });
		const clear = getByRole("button", { name: "Clear copied layer" });

		const pasteStyle = StyleSheet.flatten(paste.props.style);
		const clearStyle = StyleSheet.flatten(clear.props.style);
		const pasteSlop = paste.props.hitSlop as {
			top: number;
			bottom: number;
			left: number;
			right: number;
		};
		const clearSlop = clear.props.hitSlop as {
			top: number;
			bottom: number;
			left: number;
			right: number;
		};

		expect(
			(pasteStyle.minHeight as number) + pasteSlop.top + pasteSlop.bottom,
		).toBeGreaterThanOrEqual(44);
		expect(
			(clearStyle.minHeight as number) + clearSlop.top + clearSlop.bottom,
		).toBeGreaterThanOrEqual(44);
		expect(
			(clearStyle.minWidth as number) + clearSlop.left + clearSlop.right,
		).toBeGreaterThanOrEqual(44);

		await fireEvent.press(paste);
		expect(onPaste).toHaveBeenCalledTimes(1);
		expect(onClear).not.toHaveBeenCalled();

		await fireEvent.press(clear);
		expect(onClear).toHaveBeenCalledTimes(1);

		await rerender(
			<PastePill copiedCount={3} onPaste={onPaste} onClear={onClear} />,
		);
		expect(getByRole("button", { name: "Clear copied layers" })).toBeTruthy();
	});
});

describe("SelectionSheets More sheet Paste row", () => {
	test("shows Paste right after Copy when clipboard has layers, closes the sheet on press, and omits it when empty", async () => {
		const onPaste = jest.fn();
		const onClose = jest.fn();
		const { getByRole, queryByRole, getAllByRole, rerender } = await render(
			<SelectionSheets
				sheet="more"
				onClose={onClose}
				stretched={false}
				onCopy={jest.fn()}
				onPaste={onPaste}
			/>,
			{ wrapper: Wrapper },
		);

		const buttons = getAllByRole("button").map(
			(node) => node.props.accessibilityLabel as string,
		);
		const copyIndex = buttons.indexOf("Copy");
		expect(copyIndex).toBeGreaterThanOrEqual(0);
		expect(buttons[copyIndex + 1]).toBe("Paste");

		await fireEvent.press(getByRole("button", { name: "Paste" }));
		expect(onClose).toHaveBeenCalledTimes(1);
		expect(onPaste).toHaveBeenCalledTimes(1);

		await rerender(
			<SelectionSheets
				sheet="more"
				onClose={onClose}
				stretched={false}
				onCopy={jest.fn()}
				onPaste={undefined}
			/>,
		);
		expect(getByRole("button", { name: "Copy" })).toBeTruthy();
		expect(queryByRole("button", { name: "Paste" })).toBeNull();
	});

	test("wide SelectionBarItems remains unchanged (no duplicate Paste beside Copy)", async () => {
		const { getByRole, queryByRole } = await render(
			<SelectionBarItems {...baseSelectionProps()} />,
			{ wrapper: Wrapper },
		);
		expect(getByRole("button", { name: "Copy" })).toBeTruthy();
		expect(queryByRole("button", { name: "Paste" })).toBeNull();
	});
});
