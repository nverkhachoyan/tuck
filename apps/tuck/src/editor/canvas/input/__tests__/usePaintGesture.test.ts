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
	"onTouchesDown" | "onBegin" | "onUpdate" | "onDeactivate" | "onFinalize",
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

describe("a lift that comes before any update", () => {
	const lift = async (
		travel: number,
		options: Parameters<typeof paint>[0] = {},
		landing = 1,
	) => {
		const points = mutable<number[]>([]);
		const gesture = await paint({ points, ...options });
		gesture.onTouchesDown(touchAt(10, landing));
		gesture.onBegin(touchAt(10));
		gesture.onDeactivate(touchAt(10 + travel));
		gesture.onFinalize(touchAt(10 + travel));
		return points.value;
	};

	test("still draws to where the finger was", async () => {
		expect(await lift(38)).toEqual([10, 5, 48, 5]);
	});

	test("stays a tap after a wobble, with Shift held too", async () => {
		expect(await lift(5)).toEqual([10, 5]);
		const shiftHeld = mutable(true);
		expect(await lift(0, { straighten: true, shiftHeld })).toEqual([10, 5]);
	});

	test("draws nothing for two fingers", async () => {
		expect(await lift(38, {}, 2)).toEqual([]);
	});
});

test("a lift after an update doesn't add to the stroke", async () => {
	const points = mutable<number[]>([]);
	const gesture = await paint({ points });
	gesture.onTouchesDown(touchAt(10));
	gesture.onBegin(touchAt(10));
	gesture.onUpdate(touchAt(40));
	gesture.onDeactivate(touchAt(43));
	gesture.onFinalize(touchAt(43));
	expect(points.value).toEqual([10, 5, 40, 5]);
});
