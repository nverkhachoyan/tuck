import { afterEach, describe, expect, jest, test } from "@jest/globals";
import { act, render } from "@testing-library/react-native";
import { Text } from "react-native";
import * as Reanimated from "react-native-reanimated";
import { FadePresence } from "../FadePresence";

describe("FadePresence", () => {
	afterEach(() => {
		jest.restoreAllMocks();
	});

	test("does not mount children while initially closed", async () => {
		const { queryByText } = await render(
			<FadePresence open={false}>
				<Text>Inspector</Text>
			</FadePresence>,
		);
		expect(queryByText("Inspector")).toBeNull();
	});

	test("mounts on open and unmounts after exit animation completes", async () => {
		const pendingCallbacks: Array<(finished?: boolean) => void> = [];
		jest
			.spyOn(Reanimated, "withTiming")
			.mockImplementation((toValue, _config, callback) => {
				if (callback) pendingCallbacks.push(callback);
				return toValue;
			});

		const { queryByText, rerender } = await render(
			<FadePresence open={false} slideX={25}>
				<Text>Inspector</Text>
			</FadePresence>,
		);
		expect(queryByText("Inspector")).toBeNull();

		await rerender(
			<FadePresence open slideX={25}>
				<Text>Inspector</Text>
			</FadePresence>,
		);
		expect(queryByText("Inspector")).not.toBeNull();

		await rerender(
			<FadePresence open={false} slideX={25}>
				<Text>Inspector</Text>
			</FadePresence>,
		);
		// Still mounted for the exit fade, but hidden from accessibility and touches.
		expect(queryByText("Inspector")).toBeNull();
		expect(
			queryByText("Inspector", { includeHiddenElements: true }),
		).not.toBeNull();
		expect(pendingCallbacks).toHaveLength(1);

		await act(async () => {
			pendingCallbacks[0]?.(true);
		});
		expect(
			queryByText("Inspector", { includeHiddenElements: true }),
		).toBeNull();
	});

	test("reopening mid-exit ignores a stale exit callback and stays mounted", async () => {
		const pendingCallbacks: Array<(finished?: boolean) => void> = [];
		jest
			.spyOn(Reanimated, "withTiming")
			.mockImplementation((toValue, _config, callback) => {
				if (callback) pendingCallbacks.push(callback);
				return toValue;
			});

		const { queryByText, rerender } = await render(
			<FadePresence open>
				<Text>Inspector</Text>
			</FadePresence>,
		);

		await rerender(
			<FadePresence open={false}>
				<Text>Inspector</Text>
			</FadePresence>,
		);
		expect(pendingCallbacks).toHaveLength(1);

		await rerender(
			<FadePresence open>
				<Text>Inspector</Text>
			</FadePresence>,
		);
		// Even if the superseded exit callback fires late, children remain mounted.
		await act(async () => {
			pendingCallbacks[0]?.(true);
		});
		expect(queryByText("Inspector")).not.toBeNull();
	});

	test("unmounts immediately without timing when reduced motion is enabled", async () => {
		jest.spyOn(Reanimated, "useReducedMotion").mockReturnValue(true);
		const timingSpy = jest.spyOn(Reanimated, "withTiming");

		const { queryByText, rerender } = await render(
			<FadePresence open slideX={25}>
				<Text>Inspector</Text>
			</FadePresence>,
		);
		expect(queryByText("Inspector")).not.toBeNull();
		expect(timingSpy).not.toHaveBeenCalled();

		await rerender(
			<FadePresence open={false} slideX={25}>
				<Text>Inspector</Text>
			</FadePresence>,
		);
		expect(queryByText("Inspector")).toBeNull();
		expect(timingSpy).not.toHaveBeenCalled();
	});
});
