import { afterAll, describe, expect, jest, test } from "@jest/globals";
import { act, render, renderHook, screen } from "@testing-library/react-native";
import { Dimensions, StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { MAX_TEXT_SCALE } from "@/ui/Text";
import {
	sliderColumnWidths,
	ToolSlider,
	useSliderDraft,
} from "../SizeControls";

const noop = () => {};
const defaultWindow = Dimensions.get("window");

afterAll(() => Dimensions.set({ window: defaultWindow }));

async function openSlider(at: number) {
	const commit = jest.fn();
	const { result } = await renderHook(() =>
		useSliderDraft(at, jest.fn(), jest.fn(), commit),
	);
	const drag = (...stops: number[]) => {
		for (const along of stops) result.current.move(along);
		result.current.end();
	};
	return { drag, commits: () => commit.mock.calls.flat() };
}

test("a second drag before the first one renders can end where the first began", async () => {
	const { drag, commits } = await openSlider(0);
	await act(() => {
		drag(0.2, 0.5);
		drag(0.3, 0);
	});
	expect(commits()).toEqual([0.5, 0]);
});

test("a drag that ends where it began commits nothing", async () => {
	const { drag, commits } = await openSlider(0.25);
	await act(() => drag(0.5, 0.25));
	await act(() => {
		drag(0.5);
		drag(0.75, 0.5);
	});
	expect(commits()).toEqual([0.5]);
});

describe("sliderColumnWidths", () => {
	test("keeps default widths at or below 1x and grows up to MAX_TEXT_SCALE", () => {
		const base = sliderColumnWidths(1);
		expect(base).toEqual({ label: 50, value: 44, field: 72 });
		expect(sliderColumnWidths(0.85)).toEqual(base);

		const at110 = sliderColumnWidths(1.1);
		expect(at110.value).toBeGreaterThan(base.value);
		expect(at110.field).toBeGreaterThan(base.field);

		const max = sliderColumnWidths(MAX_TEXT_SCALE);
		expect(max.value).toBeGreaterThan(at110.value);
		expect(sliderColumnWidths(2)).toEqual(max);
	});
});

describe("ToolSlider column sizing", () => {
	async function renderSlider(
		fontScale: number,
		props: Partial<Parameters<typeof ToolSlider>[0]> = {},
	) {
		Dimensions.set({ window: { ...defaultWindow, fontScale } });
		return render(
			<GestureHandlerRootView>
				<ToolSlider
					label="Line height"
					showLabel
					value={0.5}
					valueText="Auto"
					thumbColor="#000"
					onMove={noop}
					onEnd={noop}
					onStep={noop}
					{...props}
				/>
			</GestureHandlerRootView>,
		);
	}

	test("uses scaled value width instead of field width for labeled text sliders", async () => {
		const view = await renderSlider(1.1);
		const value = StyleSheet.flatten(screen.getByText("Auto").props.style);
		const label = StyleSheet.flatten(
			screen.getByText("Line height").props.style,
		);
		expect(value.minWidth).toBe(sliderColumnWidths(1.1).value);
		expect(value.flexShrink).toBe(0);
		expect(label.minWidth).toBe(sliderColumnWidths(1.1).label);
		expect(label.flexShrink).toBe(1);
		await view.unmount();

		await renderSlider(2.0, { valueText: "1.50×" });
		const maxValue = StyleSheet.flatten(screen.getByText("1.50×").props.style);
		expect(maxValue.minWidth).toBe(sliderColumnWidths(MAX_TEXT_SCALE).value);
	});

	test("matches the numeric field width only when alignWithField is set", async () => {
		await renderSlider(1.3, {
			label: "Opacity",
			valueText: "100%",
			alignWithField: true,
		});
		const value = StyleSheet.flatten(screen.getByText("100%").props.style);
		expect(value.minWidth).toBe(sliderColumnWidths(1.3).field);
	});

	test("scales the numeric field width with fontScale", async () => {
		await renderSlider(1.3, {
			label: "Size",
			valueText: "24 px",
			numeric: {
				value: 24,
				unit: "px",
				accessibilityLabel: "Brush size in pixels",
				onCommit: noop,
			},
		});
		const input = screen.getByLabelText("Brush size in pixels");
		const field = StyleSheet.flatten(input.parent?.props.style);
		expect(field.width).toBe(sliderColumnWidths(1.3).field);
		expect(field.flexBasis).toBe(sliderColumnWidths(1.3).field);
	});
});
