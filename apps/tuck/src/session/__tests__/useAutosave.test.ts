import { afterEach, describe, expect, jest, test } from "@jest/globals";
import { renderHook } from "@testing-library/react-native";
import { AppState, Platform } from "react-native";
import { createBlankDocument, type EditorDocument } from "@/editor/core";
import { onFinishOpenTools } from "@/editor/openDocument";
import { gesturesLanded } from "@/platform/gesturesLanded";
import { projects } from "@/projects/projectService";
import { useAutosave } from "../useAutosave";

jest.mock("@/platform/gesturesLanded", () => ({ gesturesLanded: jest.fn() }));

const { addEventListener, removeEventListener } = window;

afterEach(() => {
	Object.assign(window, { addEventListener, removeEventListener });
});

test("closing the tab saves an open tool's work", async () => {
	jest.replaceProperty(Platform, "OS", "web");
	const listeners = new Map<string, () => void>();
	Object.assign(window, {
		addEventListener: (type: string, listener: () => void) =>
			listeners.set(type, listener),
		removeEventListener: (type: string) => listeners.delete(type),
	});
	const opened = createBlankDocument(400, 300, "#FFFFFF");
	const cropped = createBlankDocument(300, 300, "#FFFFFF");
	let latest: EditorDocument = opened;
	const unregister = onFinishOpenTools(() => {
		latest = cropped;
	});
	const queued = jest.spyOn(projects, "queueAutosave").mockReturnValue();
	const latestDocument = () => latest;
	const { unmount } = await renderHook(() =>
		useAutosave("project", opened, latestDocument),
	);

	listeners.get("pagehide")?.();

	expect(queued).toHaveBeenLastCalledWith("project", cropped);
	await unmount();
	unregister();
});

describe("going to the background", () => {
	const opened = createBlankDocument(400, 300, "#FFFFFF");
	const drawn = createBlankDocument(300, 300, "#FFFFFF");

	async function goToBackground() {
		let leave = () => {};
		jest.spyOn(AppState, "addEventListener").mockImplementation(((
			_type: string,
			listener: (state: string) => void,
		) => {
			leave = () => listener("background");
			return { remove: () => {} };
		}) as never);
		let land = () => {};
		jest.mocked(gesturesLanded).mockReturnValue(
			new Promise((resolve) => {
				land = resolve;
			}),
		);
		const queued = jest.spyOn(projects, "queueAutosave").mockReturnValue();
		const flushed = jest.spyOn(projects, "flushAutosave").mockReturnValue();
		let latest = opened;
		const latestDocument = () => latest;
		const { unmount } = await renderHook(() =>
			useAutosave("project", opened, latestDocument),
		);
		queued.mockClear();
		leave();
		return {
			queued,
			flushed,
			unmount,
			land: async (document: EditorDocument) => {
				latest = document;
				land();
				await Promise.resolve();
			},
		};
	}

	test("saves what there is at once, then a stroke that was on its way", async () => {
		const { queued, flushed, land } = await goToBackground();
		expect(queued.mock.calls).toEqual([["project", opened]]);
		expect(flushed).toHaveBeenCalledTimes(1);

		await land(drawn);

		expect(queued).toHaveBeenLastCalledWith("project", drawn);
		expect(flushed).toHaveBeenCalledTimes(2);
	});

	test("saves nothing more with nothing on its way", async () => {
		const { queued, flushed, land } = await goToBackground();
		await land(opened);
		expect(queued).toHaveBeenCalledTimes(1);
		expect(flushed).toHaveBeenCalledTimes(1);
	});

	test("leaves the rest to Home once the editor is gone", async () => {
		const { queued, land, unmount } = await goToBackground();
		await unmount();
		await land(drawn);
		expect(queued).toHaveBeenCalledTimes(1);
	});
});
