/// <reference types="node" />
import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { renderHook } from "@testing-library/react-native";
import { useStartParam } from "../useStartParam";

const mockParams: { new?: string } = {};
const mockSetParams = jest.fn();
const mockRouter = { setParams: mockSetParams };

jest.mock("expo-router", () => ({
	useLocalSearchParams: () => mockParams,
	useRouter: () => mockRouter,
}));

const ready = { focused: true, idle: true, sessionOpen: false };

async function read(value: string, state = ready) {
	mockParams.new = value;
	const actions = {
		canvas: jest.fn(),
		template: jest.fn(),
		imported: jest.fn(),
	};
	const hook = await renderHook(
		(current: typeof ready) => useStartParam(current, actions),
		{ initialProps: state },
	);
	const ran = () =>
		Object.entries(actions)
			.filter(([, action]) => action.mock.calls.length > 0)
			.map(([name]) => name);
	return { hook, ran };
}

beforeEach(() => {
	mockSetParams.mockClear();
});

describe("useStartParam", () => {
	for (const value of ["canvas", "template", "imported"]) {
		test(`reads new=${value} once and clears it`, async () => {
			const { ran } = await read(value);
			expect(ran()).toEqual([value]);
			expect(mockSetParams).toHaveBeenCalledWith({ new: undefined });
		});
	}

	test("ignores any other value", async () => {
		const { ran } = await read("toString");
		expect(ran()).toEqual([]);
		expect(mockSetParams).not.toHaveBeenCalled();
	});

	test("waits until Home is in front and idle", async () => {
		const { hook, ran } = await read("template", { ...ready, idle: false });
		expect(ran()).toEqual([]);
		await hook.rerender(ready);
		expect(ran()).toEqual(["template"]);
	});

	test("says imported only once the session has ended", async () => {
		const { hook, ran } = await read("imported", {
			...ready,
			sessionOpen: true,
		});
		expect(ran()).toEqual([]);
		await hook.rerender(ready);
		expect(ran()).toEqual(["imported"]);
	});
});
