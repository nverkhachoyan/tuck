import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { act, render } from "@testing-library/react-native";
import { useState } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import type { TidyOptions } from "../../layers/layerLayout";
import { TidyControls } from "../TidyControls";

type SliderProps = { onMove: (along: number) => void; onEnd?: () => void };
let mockSlider: SliderProps | undefined;
jest.mock("@/ui/controls/Slider", () => {
	const actual = jest.requireActual<typeof import("@/ui/controls/Slider")>(
		"@/ui/controls/Slider",
	);
	return {
		...actual,
		Slider: (props: SliderProps) => {
			mockSlider = props;
			return null;
		},
	};
});

let shown: TidyOptions | null = null;
const onTidy = jest.fn<(options: TidyOptions) => void>();

// Renders the controls again on every preview, as the editor does.
function Bar() {
	const [preview, setPreview] = useState<TidyOptions | null>(null);
	shown = preview;
	const [endPreview] = useState(() => () => {
		shown = null;
		setPreview(null);
	});
	return (
		<GestureHandlerRootView>
			<TidyControls
				itemCount={3}
				defaultGap={20}
				maxGap={100}
				onTidy={onTidy}
				onPreviewTidy={setPreview}
				onEndPreviewTidy={endPreview}
			/>
		</GestureHandlerRootView>
	);
}

const move = (along: number) => act(async () => mockSlider?.onMove(along));
const letGo = () => act(async () => mockSlider?.onEnd?.());
const row = (gap: number): TidyOptions => ({
	layout: "row",
	gap,
	columns: null,
});

describe("the Gap slider", () => {
	beforeEach(() => {
		shown = null;
		onTidy.mockClear();
	});

	test("shows each gap while it's dragged and applies the last one once", async () => {
		await render(<Bar />);
		await move(0.4);
		expect(shown).toEqual(row(40));
		await move(0.7);
		expect(shown).toEqual(row(70));
		expect(onTidy).not.toHaveBeenCalled();
		await letGo();
		expect(shown).toBeNull();
		expect(onTidy.mock.calls).toEqual([[row(70)]]);
	});

	test("puts everything back when let go where it began", async () => {
		await render(<Bar />);
		await move(0.7);
		await move(0.2);
		await letGo();
		expect(shown).toBeNull();
		expect(onTidy).not.toHaveBeenCalled();
	});

	test("puts everything back when it's closed mid-drag", async () => {
		const { unmount } = await render(<Bar />);
		await move(0.7);
		expect(shown).toEqual(row(70));
		await unmount();
		expect(shown).toBeNull();
		expect(onTidy).not.toHaveBeenCalled();
	});
});
