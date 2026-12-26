import { expect, jest, test } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import { useSliderDraft } from "../SizeControls";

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
