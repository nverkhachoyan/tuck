import { expect, jest, test } from "@jest/globals";
import { act, render } from "@testing-library/react-native";
import { usePanGesture } from "react-native-gesture-handler";
import { echoedDrag, lateDrag, unseenDrag } from "../../__tests__/panDrags";
import { NumberField } from "../NumberField";

jest.mock("react-native-gesture-handler", () => ({
	usePanGesture: jest.fn(),
	GestureDetector: ({ children }: { children: React.ReactNode }) => children,
}));

async function scrub(play: (pan: object) => void) {
	const onCommit = jest.fn();
	await render(
		<NumberField
			accessibilityLabel="Width"
			value={10}
			scrub={{}}
			onCommit={onCommit}
		/>,
	);
	const pan = jest.mocked(usePanGesture).mock.lastCall?.[0] as object;
	await act(async () => play(pan));
	return onCommit.mock.calls;
}

test("a quick drag counts what it moved before it activated", async () => {
	// Two pixels a step, after the 6 that start it.
	expect(await scrub((pan) => lateDrag(pan, { from: 6, to: 46 }))).toEqual([
		[30],
	]);
	expect(await scrub((pan) => lateDrag(pan, { from: 26, to: 46 }))).toEqual([
		[30],
	]);
	expect(await scrub((pan) => unseenDrag(pan, { to: 46 }))).toEqual([[30]]);
	expect(await scrub((pan) => echoedDrag(pan, { to: 46 }))).toEqual([[30]]);
});

test("a canceled drag or one with two fingers that had no update changes nothing", async () => {
	expect(
		await scrub((pan) => unseenDrag(pan, { to: 46, canceled: true })),
	).toEqual([]);
	expect(await scrub((pan) => unseenDrag(pan, { to: 46, fingers: 2 }))).toEqual(
		[],
	);
});

test("a second drag before the first one renders starts from its number", async () => {
	expect(
		await scrub((pan) => {
			unseenDrag(pan, { to: 46 });
			unseenDrag(pan, { to: -46 });
		}),
	).toEqual([[30], [10]]);
});
