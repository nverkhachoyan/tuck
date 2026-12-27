import { expect, jest, test } from "@jest/globals";
import { renderHook } from "@testing-library/react-native";
import { usePanGesture } from "react-native-gesture-handler";
import type { SharedValue } from "react-native-reanimated";
import { useLoneFinger } from "../useCanvasTap";

jest.mock("react-native-gesture-handler", () => ({
	usePanGesture: jest.fn(),
}));

type Callbacks = {
	onTouchesDown: (event: { numberOfTouches: number }) => void;
	onTouchesUp: (event: { numberOfTouches: number }) => void;
	onFinalize: () => void;
};

test("the canvas is touched from the first finger down to the last one up", async () => {
	const touched = { value: false } as SharedValue<boolean>;
	await renderHook(() => useLoneFinger(touched));
	const pan = jest.mocked(usePanGesture).mock
		.lastCall?.[0] as unknown as Callbacks;

	pan.onTouchesDown({ numberOfTouches: 1 });
	expect(touched.value).toBe(true);
	pan.onTouchesDown({ numberOfTouches: 2 });
	expect(touched.value).toBe(true);
	pan.onTouchesUp({ numberOfTouches: 1 });
	expect(touched.value).toBe(true);
	// Before the gesture is finalized, which iOS can put off.
	pan.onTouchesUp({ numberOfTouches: 0 });
	expect(touched.value).toBe(false);

	pan.onTouchesDown({ numberOfTouches: 1 });
	pan.onFinalize();
	expect(touched.value).toBe(false);
});
