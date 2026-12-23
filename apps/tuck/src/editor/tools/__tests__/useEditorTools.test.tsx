import { describe, expect, jest, test } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import { useReducer, useState } from "react";
import { createDocumentFromImage } from "../../document/document";
import { editorModeReducer, initialEditorMode } from "../../editorMode";
import { createImageLayer, type ImageLayer } from "../../layers/image/image";
import { useStore } from "../../store";
import { createActiveToolStore } from "../activeTool";
import type { ToolEnv } from "../toolEnv";
import { useEditorTools } from "../useEditorTools";

let projects = 0;

// The photo a project starts from is locked; the one added over it isn't.
async function openEditor() {
	const base = createDocumentFromImage("file:///base.jpg", 400, 300, true);
	const photo = createImageLayer(base, "file:///photo.jpg", 200, 100, true);
	useStore
		.getState()
		.actions.openDocument(
			{ ...base, layers: [...base.layers, photo] },
			`project-${++projects}`,
		);
	useStore.getState().actions.selectLayer(null);

	const { result } = await renderHook(() => {
		const [state, dispatchMode] = useReducer(
			editorModeReducer,
			initialEditorMode,
		);
		const [activeToolStore] = useState(createActiveToolStore);
		const document = useStore((store) => store.document);
		if (!document) throw new Error("no document");
		const tools = useEditorTools({
			wide: true,
			document,
			mode: state.mode,
			dispatchMode,
			targetImage: document.layers[0] as ImageLayer,
			documentSize: document,
			host: {
				addImage: jest.fn<ToolEnv["addImage"]>(),
				pickPhoto: jest.fn<ToolEnv["pickPhoto"]>(),
				importPhoto: jest.fn<ToolEnv["importPhoto"]>(),
			},
			addLayerImage: jest.fn<ToolEnv["addLayerImage"]>(),
			addPhoto: () => {},
			openKits: () => {},
			view: {} as ToolEnv["view"],
			notify: () => {},
			inform: () => {},
			activeToolStore,
		});
		return { mode: state.mode, tools };
	});

	const select = (id: string | null) =>
		act(() => useStore.getState().actions.selectLayer(id));
	const press = (start: (() => void) | undefined) => act(() => start?.());
	// The canvas crop has no layer it was opened from; a photo's crop does.
	const cropping = () => {
		const { mode } = result.current;
		if (mode.type !== "tool" || mode.tool !== "crop") return "not cropping";
		return mode.openedFromLayerId ?? "canvas";
	};
	return {
		result,
		photo,
		locked: base.layers[0],
		select,
		press,
		cropping,
	};
}

const selected = () => useStore.getState().selectedLayerIds;

describe("Crop", () => {
	test("crops the selected photo, and cancelling leaves it selected", async () => {
		const { result, photo, select, press, cropping } = await openEditor();
		await select(photo.id);

		await press(result.current.tools.startTool.crop);
		expect(cropping()).toBe(photo.id);

		await press(result.current.tools.cancel);
		expect(cropping()).toBe("not cropping");
		expect(selected()).toEqual([photo.id]);
	});

	test("crops the canvas with nothing or a locked photo selected", async () => {
		const { result, locked, select, press, cropping } = await openEditor();

		await press(result.current.tools.startTool.crop);
		expect(cropping()).toBe("canvas");

		await press(result.current.tools.cancel);
		await select(locked.id);
		await press(result.current.tools.startTool.crop);
		expect(cropping()).toBe("canvas");
	});

	test("puts down another open tool first", async () => {
		const { result, photo, select, press, cropping } = await openEditor();
		await select(photo.id);
		await press(result.current.tools.startTool.redact);

		await press(result.current.tools.startTool.crop);

		expect(cropping()).toBe(photo.id);
		expect(selected()).toEqual([photo.id]);
	});

	// The rail puts the open tool down itself, then calls the starter it was
	// rendered with.
	test("opens the canvas crop when pressed again over a photo's crop", async () => {
		const { result, photo, select, press, cropping } = await openEditor();
		await select(photo.id);
		await press(result.current.tools.startTool.crop);

		const { putDownTool, startTool } = result.current.tools;
		await press(() => {
			putDownTool();
			startTool.crop?.();
		});

		expect(cropping()).toBe("canvas");
	});
});
