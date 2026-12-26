import { expect, jest, test } from "@jest/globals";
import { renderHook } from "@testing-library/react-native";
import { usePanGesture } from "react-native-gesture-handler";
import { echoedDrag, lateDrag, unseenDrag } from "@/ui/__tests__/panDrags";
import type { ShownViewport } from "../../viewport/shownViewport";
import type { ImageCropInput } from "../canvasInput";
import { useImageCropGesture } from "../useImageCropGesture";

jest.mock("react-native-gesture-handler", () => ({
	usePanGesture: jest.fn(),
	useHoverGesture: jest.fn(),
	usePinchGesture: jest.fn(),
	useSimultaneousGestures: jest.fn(),
}));

jest.mock("../../viewport/shownViewport", () => ({
	readShownViewport: () => ({ scale: 2, offsetX: 0, offsetY: 0 }),
}));

async function setup() {
	const onDragUpdate = jest.fn();
	const onDragEnd = jest.fn();
	const input = {
		hitTest: () => "left",
		onDragBegin: () => {},
		onDragUpdate,
		onDragEnd,
	} as unknown as ImageCropInput;
	await renderHook(() =>
		useImageCropGesture({
			input,
			shown: {} as ShownViewport,
			onCursor: () => {},
		}),
	);
	const pan = jest.mocked(usePanGesture).mock.lastCall?.[0] as object;
	return { pan, onDragUpdate, onDragEnd };
}

test("a quick drag of a handle ends where a slow one does", async () => {
	const { pan, onDragUpdate, onDragEnd } = await setup();
	lateDrag(pan, { to: 80 });
	expect(onDragUpdate).toHaveBeenLastCalledWith(40, 40, 2);
	onDragUpdate.mockClear();
	onDragEnd.mockClear();
	unseenDrag(pan, { to: 80 });
	expect(onDragUpdate.mock.calls).toEqual([[40, 40, 2]]);
	expect(onDragEnd).toHaveBeenCalledTimes(1);
	echoedDrag(pan, { to: 80 });
	expect(onDragUpdate).toHaveBeenLastCalledWith(40, 40, 2);
});

test("a tap, a second finger and a canceled drag move no handle", async () => {
	const { pan, onDragUpdate } = await setup();
	unseenDrag(pan, { to: 4 });
	unseenDrag(pan, { to: 80, fingers: 2 });
	unseenDrag(pan, { to: 80, canceled: true });
	expect(onDragUpdate).not.toHaveBeenCalled();
});
