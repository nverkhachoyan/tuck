import { describe, expect, jest, test } from "@jest/globals";
import { fireEvent, render } from "@testing-library/react-native";
import type { ComponentProps } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { WideStatusBar } from "../WideStatusBar";

const SAFE_METRICS = {
	frame: { x: 0, y: 0, width: 1280, height: 800 },
	insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function renderBar(props: ComponentProps<typeof WideStatusBar>) {
	return render(
		<SafeAreaProvider initialMetrics={SAFE_METRICS}>
			<WideStatusBar {...props} />
		</SafeAreaProvider>,
	);
}

describe("WideStatusBar", () => {
	test("enables zoom controls when active and calls onZoom", async () => {
		const onZoom = jest.fn();
		const onToggleRulers = jest.fn();
		const { getByLabelText } = await renderBar({
			zoomPercent: 150,
			zoomed: true,
			onZoom,
			rulers: true,
			onToggleRulers,
		});

		await fireEvent.press(getByLabelText("Zoom out"));
		await fireEvent.press(getByLabelText("Zoom 150%, zoom to 100%"));
		await fireEvent.press(getByLabelText("Zoom in"));
		await fireEvent.press(getByLabelText("Zoom to fit"));
		await fireEvent.press(getByLabelText("Rulers"));

		expect(onZoom.mock.calls).toEqual([["out"], ["actual"], ["in"], ["fit"]]);
		expect(onToggleRulers).toHaveBeenCalledTimes(1);
	});

	test("disables all zoom buttons during a covering stage while showing its zoom and keeping Rulers active", async () => {
		const onZoom = jest.fn();
		const onToggleRulers = jest.fn();
		const { getByLabelText, getByText } = await renderBar({
			zoomPercent: 46,
			zoomed: true,
			zoomDisabled: true,
			onZoom,
			rulers: true,
			onToggleRulers,
		});

		expect(getByText("46%")).toBeTruthy();

		const zoomOut = getByLabelText("Zoom out");
		const zoomReadout = getByLabelText("Zoom 46%");
		const zoomIn = getByLabelText("Zoom in");
		const zoomFit = getByLabelText("Zoom to fit");
		const rulers = getByLabelText("Rulers");

		for (const button of [zoomOut, zoomReadout, zoomIn, zoomFit]) {
			expect(button.props.accessibilityState?.disabled).toBe(true);
			await fireEvent.press(button);
		}
		expect(onZoom).not.toHaveBeenCalled();

		expect(rulers.props.accessibilityState?.disabled).toBe(false);
		await fireEvent.press(rulers);
		expect(onToggleRulers).toHaveBeenCalledTimes(1);
	});

	test("shows an em dash before zoom is measured", async () => {
		const { getByText, getByLabelText } = await renderBar({
			zoomPercent: 0,
			zoomed: false,
			zoomDisabled: true,
			onZoom: jest.fn(),
			rulers: false,
			onToggleRulers: jest.fn(),
		});

		expect(getByText("—")).toBeTruthy();
		expect(getByLabelText("Zoom —").props.accessibilityState?.disabled).toBe(
			true,
		);
	});
});
