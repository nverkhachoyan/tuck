import { afterEach, expect, jest, test } from "@jest/globals";
import { renderHook } from "@testing-library/react-native";
import { Platform } from "react-native";
import { createBlankDocument, type EditorDocument } from "@/editor/core";
import { onFinishOpenTools } from "@/editor/openDocument";
import { projects } from "@/projects/projectService";
import { useAutosave } from "../useAutosave";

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
