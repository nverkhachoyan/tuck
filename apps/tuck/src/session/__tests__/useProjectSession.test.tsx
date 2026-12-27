import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import { createBlankDocument } from "@/editor/core";
import { closeDocument, openDocument } from "@/editor/openDocument";
import { appSession } from "../appSession";
import { useProjectSession } from "../useProjectSession";

let mockFocused = true;
const openRequests: Array<{
	routeId: string;
	stillWanted: (() => boolean) | undefined;
	resolve: (value: null) => void;
	reject: (error: Error) => void;
}> = [];

jest.mock("expo-router", () => ({
	useIsFocused: () => mockFocused,
}));
jest.mock("../appSession", () => ({
	appSession: {
		open: jest.fn(
			(routeId: string, stillWanted?: () => boolean) =>
				new Promise<null>((resolve, reject) => {
					openRequests.push({ routeId, stillWanted, resolve, reject });
				}),
		),
	},
}));

describe("useProjectSession", () => {
	beforeEach(() => {
		mockFocused = true;
		openRequests.length = 0;
		jest.mocked(appSession.open).mockClear();
		closeDocument();
	});

	test("switching routeId mid-open cancels the superseded open and opens the new project", async () => {
		const { result, rerender } = await renderHook(
			({ id }: { id: string }) => useProjectSession(id),
			{ initialProps: { id: "first" } },
		);

		expect(result.current.status).toBe("opening");
		expect(openRequests).toHaveLength(1);
		expect(openRequests[0]?.routeId).toBe("first");
		expect(openRequests[0]?.stillWanted?.()).toBe(true);

		// Second link arrives before the first finishes opening.
		await rerender({ id: "second" });
		expect(openRequests[0]?.stillWanted?.()).toBe(false);
		expect(openRequests).toHaveLength(2);
		expect(openRequests[1]?.routeId).toBe("second");
		expect(openRequests[1]?.stillWanted?.()).toBe(true);

		// A failure from the cancelled first open is ignored.
		await act(async () => {
			openRequests[0]?.reject(new Error("stale failure"));
		});
		expect(result.current.status).toBe("opening");

		const doc = createBlankDocument(100, 100, "#FFFFFF");
		await act(async () => {
			openDocument(doc, "second");
			openRequests[1]?.resolve(null);
		});
		expect(result.current).toEqual({ status: "open", document: doc });
	});

	test("retry starts a fresh open after a failure", async () => {
		const { result } = await renderHook(
			({ id }: { id: string }) => useProjectSession(id),
			{ initialProps: { id: "alpha" } },
		);

		await act(async () => {
			openRequests[0]?.reject(new Error("Disk full"));
		});
		expect(result.current.status).toBe("failed");

		const failed = result.current;
		if (failed.status !== "failed") throw new Error("expected failed");
		await act(async () => {
			failed.retry();
		});
		expect(openRequests).toHaveLength(2);
		expect(result.current.status).toBe("opening");
	});
});
