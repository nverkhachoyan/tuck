import { afterEach, beforeEach, expect, jest, test } from "@jest/globals";
import { scheduleOnRN } from "react-native-worklets";
import { gesturesLanded } from "../gesturesLanded";

// The two threads' queues, run by hand.
let mockOnUI: Array<() => void> = [];
let mockOnRN: Array<() => void> = [];
jest.mock("react-native-worklets", () => ({
	scheduleOnUI: (work: (...args: unknown[]) => void, ...args: unknown[]) =>
		mockOnUI.push(() => work(...args)),
	scheduleOnRN: (work: (...args: unknown[]) => void, ...args: unknown[]) =>
		mockOnRN.push(() => work(...args)),
}));
let idle: Array<() => void> = [];

beforeEach(() => {
	jest.useFakeTimers();
	mockOnUI = [];
	mockOnRN = [];
	idle = [];
	Object.assign(globalThis, {
		requestIdleCallback: (callback: () => void) => idle.push(callback),
	});
});
afterEach(() => {
	jest.useRealTimers();
});

const runNext = async (queue: Array<() => void>) => {
	queue.shift()?.();
	await Promise.resolve();
};

test("comes after a stroke the UI thread had already sent", async () => {
	const order: string[] = [];
	scheduleOnRN(() => order.push("stroke"));
	void gesturesLanded().then(() => order.push("landed"));
	await runNext(mockOnUI);
	expect(order).toEqual([]);

	await runNext(mockOnRN);
	expect(order).toEqual(["stroke"]);
	await runNext(mockOnRN);
	expect(order).toEqual(["stroke", "landed"]);

	jest.runAllTimers();
	expect(idle).toHaveLength(0);
});

test("gives up on a stuck UI thread, but only once nothing else is waiting", async () => {
	const landed = jest.fn();
	void gesturesLanded().then(landed);
	jest.advanceTimersByTime(1000);
	await Promise.resolve();
	expect(landed).not.toHaveBeenCalled();

	await runNext(idle);
	expect(landed).toHaveBeenCalledTimes(1);
});
