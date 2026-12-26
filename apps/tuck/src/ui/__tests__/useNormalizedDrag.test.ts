import { expect, jest, test } from "@jest/globals";
import { renderHook } from "@testing-library/react-native";
import { usePanGesture } from "react-native-gesture-handler";
import { useNormalizedDrag } from "../useNormalizedDrag";
import { echoedDrag, unseenDrag } from "./panDrags";

jest.mock("react-native-gesture-handler", () => ({
	usePanGesture: jest.fn(),
}));

async function drag(
	options: Parameters<typeof unseenDrag>[1],
	play = unseenDrag,
) {
	const moves: number[] = [];
	const onEnd = jest.fn();
	const { result } = await renderHook(() =>
		useNormalizedDrag((x) => moves.push(x), onEnd),
	);
	result.current.onLayout({
		nativeEvent: { layout: { width: 200, height: 200 } },
	} as never);
	const pan = jest.mocked(usePanGesture).mock.lastCall?.[0] as object;
	play(pan, options);
	expect(onEnd).toHaveBeenCalledTimes(1);
	return moves;
}

test("a drag whose only news is its lift ends where the finger did", async () => {
	expect(await drag({ to: 50 })).toEqual([0.5, 0.75]);
	expect(await drag({ to: 50 }, echoedDrag)).toEqual([0.5, 0.625, 0.75]);
});

test("a tap, a second finger and a canceled drag stay at the press", async () => {
	expect(await drag({ to: 4 })).toEqual([0.5]);
	expect(await drag({ to: 50, fingers: 2 })).toEqual([0.5]);
	expect(await drag({ to: 50, canceled: true })).toEqual([0.5]);
});
