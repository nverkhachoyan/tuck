import { expect, jest, test } from "@jest/globals";
import { renderHook } from "@testing-library/react-native";
import { usePanGesture } from "react-native-gesture-handler";
import { makeMutable } from "react-native-reanimated";
import { usePaintGesture } from "../usePaintGesture";

jest.mock("react-native-gesture-handler", () => ({
	usePanGesture: jest.fn(() => ({})),
}));

type Callbacks = Record<
	"onTouchesDown" | "onBegin" | "onUpdate" | "onFinalize",
	(event: object) => void
>;

test("resets only the stroke being drawn when a second finger cancels it", async () => {
	const segments: number[][] = [];
	await renderHook(() =>
		usePaintGesture({
			viewport: { scale: 1, offsetX: 0, offsetY: 0 },
			points: makeMutable<number[]>([]),
			strokeId: makeMutable(0),
			onStroke: () => {},
			onSegment: (points) => segments.push([...points]),
		}),
	);
	const gesture = jest.mocked(usePanGesture).mock
		.lastCall?.[0] as unknown as Callbacks;
	const touch = { x: 5, y: 5, numberOfPointers: 1, numberOfTouches: 1 };
	const twoTouches = { ...touch, numberOfTouches: 2 };

	gesture.onTouchesDown(touch);
	gesture.onBegin(touch);
	gesture.onFinalize(touch);
	expect(segments).toEqual([[], [5, 5]]);
	// Both at once, before the stroke that just ended reaches the document.
	gesture.onTouchesDown(twoTouches);
	expect(segments).toHaveLength(2);

	gesture.onTouchesDown(touch);
	gesture.onBegin(touch);
	gesture.onTouchesDown(twoTouches);
	expect(segments.slice(2)).toEqual([[], [5, 5], []]);
});
