import { describe, expect, jest, test } from "@jest/globals";
import { renderHook } from "@testing-library/react-native";
import { usePanGesture } from "react-native-gesture-handler";
import type { SharedValue } from "react-native-reanimated";
import type { StrokePlaces } from "../strokePlaces";
import { usePaintGesture } from "../usePaintGesture";

jest.mock("react-native-gesture-handler", () => ({
	usePanGesture: jest.fn(() => ({})),
}));

type Callbacks = Record<
	"onTouchesDown" | "onBegin" | "onUpdate" | "onFinalize",
	(event: object) => void
>;

// The mock's `makeMutable` drops the value.
function mutable<T>(value: T): SharedValue<T> {
	const shared = {
		value,
		modify: (change: (value: T) => T) => {
			shared.value = change(shared.value);
		},
	};
	return shared as unknown as SharedValue<T>;
}

const place = () => ({
	id: mutable(0),
	points: mutable<number[]>([]),
	shares: mutable<number[]>([]),
});

async function paint(
	options: Partial<Parameters<typeof usePaintGesture>[0]> = {},
) {
	await renderHook(() =>
		usePaintGesture({
			viewport: { scale: 1, offsetX: 0, offsetY: 0 },
			points: mutable<number[]>([]),
			strokeId: mutable(0),
			places: [],
			onStroke: () => {},
			...options,
		}),
	);
	return jest.mocked(usePanGesture).mock.lastCall?.[0] as unknown as Callbacks;
}

const touchAt = (x: number, numberOfTouches = 1) => ({
	x,
	y: 5,
	numberOfPointers: 1,
	numberOfTouches,
});

test("resets only the stroke being drawn when a second finger cancels it", async () => {
	const segments: number[][] = [];
	const gesture = await paint({
		onSegment: (points) => segments.push([...points]),
	});
	const touch = touchAt(5);
	const twoTouches = touchAt(5, 2);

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

describe("strokes the document doesn't have yet", () => {
	const setup = async () => {
		const points = mutable<number[]>([]);
		const places: StrokePlaces = [place(), place(), place()];
		const gesture = await paint({ points, places });
		const placed = () =>
			places.map(({ id, points }) => [id.value, [...points.value]]);
		const stroke = (x: number) => {
			gesture.onTouchesDown(touchAt(x));
			gesture.onBegin(touchAt(x));
			gesture.onUpdate(touchAt(x + 10));
			gesture.onFinalize(touchAt(x + 10));
		};
		return { gesture, points, placed, stroke };
	};

	test("keep their places as the next ones are drawn, the oldest giving way", async () => {
		const { points, placed, stroke } = await setup();
		stroke(10);
		stroke(30);
		stroke(50);
		expect(placed()).toEqual([
			[3, [50, 5, 60, 5]],
			[1, [10, 5, 20, 5]],
			[2, [30, 5, 40, 5]],
		]);
		stroke(70);
		expect(placed()).toEqual([
			[3, [50, 5, 60, 5]],
			[4, [70, 5, 80, 5]],
			[2, [30, 5, 40, 5]],
		]);
		expect(points.value).toEqual([70, 5, 80, 5]);
	});

	test("survive two fingers, whose own stroke draws nothing", async () => {
		const { gesture, placed, stroke } = await setup();
		stroke(10);
		gesture.onTouchesDown(touchAt(30, 2));
		expect(placed()[1]).toEqual([1, [10, 5, 20, 5]]);
		gesture.onBegin(touchAt(30, 2));
		gesture.onFinalize(touchAt(30, 2));
		expect(placed()).toEqual([
			[0, []],
			[1, [10, 5, 20, 5]],
			[2, []],
		]);
	});
});
