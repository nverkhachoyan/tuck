import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import type { useRouter } from "expo-router";
import { BackHandler, Platform } from "react-native";
import { onFinishOpenTools } from "@/editor/openDocument";
import { gesturesLanded } from "@/platform/gesturesLanded";
import { useLeaveProject } from "../useLeaveProject";

jest.mock("@/platform/gesturesLanded", () => ({ gesturesLanded: jest.fn() }));

let land = () => {};
let pressBack: () => boolean | null | undefined = () => undefined;
let order: string[] = [];
let canGoBack = true;

const router = {
	canGoBack: () => canGoBack,
	back: () => order.push("back"),
	replace: (href: string) => order.push(`replace ${href}`),
} as unknown as ReturnType<typeof useRouter>;

beforeEach(() => {
	order = [];
	canGoBack = true;
	jest.replaceProperty(Platform, "OS", "android");
	jest.mocked(gesturesLanded).mockClear();
	jest.mocked(gesturesLanded).mockImplementation(
		() =>
			new Promise((resolve) => {
				land = resolve;
			}),
	);
	jest
		.spyOn(BackHandler, "addEventListener")
		.mockImplementation((_type, listener) => {
			pressBack = listener as typeof pressBack;
			return { remove: () => {} };
		});
});

const renderLeave = (focused = true) =>
	renderHook(
		(props: { focused: boolean }) => useLeaveProject(router, props.focused),
		{ initialProps: { focused } },
	);

const landed = () => act(async () => land());

describe("Leaving a project", () => {
	test("waits for a late stroke, then finishes the tool, then goes", async () => {
		const unregister = onFinishOpenTools(() => order.push("finish tool"));
		const { result } = await renderLeave();
		void result.current();
		void result.current();
		expect(order).toEqual([]);

		await landed();
		expect(order).toEqual(["finish tool", "back"]);
		expect(gesturesLanded).toHaveBeenCalledTimes(1);

		void result.current();
		await landed();
		expect(order).toEqual(["finish tool", "back", "finish tool", "back"]);
		unregister();
	});

	test("goes Home from a project opened by a link", async () => {
		canGoBack = false;
		const { result } = await renderLeave();
		void result.current();
		await landed();
		expect(order).toEqual(["replace /"]);
	});

	test("does nothing more when the editor has gone meanwhile", async () => {
		const { result, unmount } = await renderLeave();
		void result.current();
		await unmount();
		await landed();
		expect(order).toEqual([]);
	});

	test("Android's Back waits the same way", async () => {
		await renderLeave();
		expect(pressBack()).toBe(true);
		expect(order).toEqual([]);
		await landed();
		expect(order).toEqual(["back"]);
	});

	test("Back is left to others behind another screen, or with nothing to go back to", async () => {
		const { rerender } = await renderLeave(false);
		expect(pressBack()).toBe(false);
		await rerender({ focused: true });
		canGoBack = false;
		expect(pressBack()).toBe(false);
		expect(gesturesLanded).not.toHaveBeenCalled();
	});
});
