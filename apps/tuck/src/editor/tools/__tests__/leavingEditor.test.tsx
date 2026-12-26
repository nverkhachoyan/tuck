import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { act, render } from "@testing-library/react-native";
import { type ReactElement, useReducer, useState } from "react";
import { createDocumentFromImage } from "../../document/document";
import { editorModeReducer, initialEditorMode } from "../../editorMode";
import type { ImageLayer } from "../../layers/image/image";
import {
	finishOpenTools,
	getOpenDocument,
	subscribeToEdits,
} from "../../openDocument";
import { useStore } from "../../store";
import {
	ActiveToolSession,
	type ActiveToolStore,
	createActiveToolStore,
} from "../activeTool";
import type { CropController } from "../crop/useCropTool";
import type { ToolEnv } from "../toolEnv";
import type { ToolId } from "../toolSpecs";
import { type EditorTools, useEditorTools } from "../useEditorTools";

// The library's mock makes a new value on every render, which would start the
// crop over each time.
jest.mock("react-native-reanimated", () => {
	const { useState } = jest.requireActual<typeof import("react")>("react");
	return {
		...jest.requireActual<object>("react-native-reanimated/mock"),
		useSharedValue: <Value,>(initial: Value) =>
			useState(() => ({ value: initial }))[0],
	};
});

let tools: EditorTools;
let activeTools: ActiveToolStore;

function OpenEditor() {
	const [state, dispatchMode] = useReducer(
		editorModeReducer,
		initialEditorMode,
	);
	const [activeToolStore] = useState(createActiveToolStore);
	const document = useStore((store) => store.document);
	if (!document) throw new Error("no document");
	activeTools = activeToolStore;
	tools = useEditorTools({
		wide: false,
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
		view: {
			zoomToArea: () => {},
			fit: () => {},
			visibleArea: () => undefined,
		},
		notify: () => {},
		inform: () => {},
		activeToolStore,
	});
	return (
		<ActiveToolSession
			mode={state.mode}
			env={tools.toolEnv}
			fillQueue={tools.fillQueue}
			store={activeToolStore}
		/>
	);
}

async function openEditor(tool: ToolId) {
	const { unmount } = await render(<OpenEditor />);
	await act(() => tools.startTool[tool]?.());
	return { unmount };
}

const cropSquare = () =>
	act(() => {
		const panel = activeTools
			.getSnapshot()
			?.renderRightPanel?.() as ReactElement<{ controller: CropController }>;
		panel.props.controller.pickAspect("1:1");
	});

const saved = () => {
	const { document } = getOpenDocument();
	if (!document) throw new Error("no document");
	return document;
};
const size = () => `${saved().width}x${saved().height}`;
const undoSteps = () => useStore.getState().past.length;

let projects = 0;
beforeEach(() => {
	useStore
		.getState()
		.actions.openDocument(
			createDocumentFromImage("file:///base.jpg", 400, 300, true),
			`project-${++projects}`,
		);
});

describe("Leaving the editor with a tool open", () => {
	test("keeps the crop when only the screen goes away", async () => {
		const { unmount } = await openEditor("crop");
		await cropSquare();
		expect(size()).toBe("400x300");

		await unmount();

		expect(size()).toBe("300x300");
		expect(undoSteps()).toBe(1);
	});

	test("keeps the crop when the session ends under the editor", async () => {
		await openEditor("crop");
		await cropSquare();

		await act(finishOpenTools);

		expect(size()).toBe("300x300");
	});

	test("applies the crop once when the menu's Back is followed by the unmount", async () => {
		const { unmount } = await openEditor("crop");
		await cropSquare();
		const commit = jest.fn(activeTools.getSnapshot()?.commit);
		const open = activeTools.getSnapshot();
		if (!open) throw new Error("no tool");
		activeTools.publish({ ...open, commit });

		await act(async () => {
			tools.leaveTool();
			finishOpenTools();
		});
		await unmount();

		expect(commit).toHaveBeenCalledTimes(1);
		expect(size()).toBe("300x300");
	});

	test("keeps the selection, which a stroke still on its way may belong to", async () => {
		const { unmount } = await openEditor("redact");
		const { actions } = useStore.getState();
		const effect = { type: "solid", color: "#000000" } as const;
		const stroke = { width: 10, points: [0, 0, 50, 50] };
		await act(() => actions.paintRedaction({ ...stroke, type: "pen" }, effect));

		await unmount();
		actions.paintRedaction({ ...stroke, type: "eraser" }, effect);

		expect(saved().layers.at(-1)).toMatchObject({
			type: "redaction",
			strokes: [{ type: "pen" }, { type: "eraser" }],
		});
	});

	test("changes nothing when the crop wasn't touched", async () => {
		const before = saved();
		const { unmount } = await openEditor("crop");

		await unmount();

		expect(saved()).toBe(before);
		expect(undoSteps()).toBe(0);
	});
});

test("an edit is told at once, but not a preview, a selection or another project", async () => {
	const told: string[] = [];
	const unsubscribe = subscribeToEdits((key) => told.push(key));
	const { actions } = useStore.getState();
	const { key, layers } = { ...getOpenDocument(), layers: saved().layers };
	actions.selectLayer(layers[0]?.id ?? null);
	actions.beginToolSession(true);
	actions.setBackground("#FF0000");
	actions.cancelToolSession();
	expect(told).toEqual([]);

	actions.setBackground("#FF0000");
	expect(told).toEqual([key]);

	actions.openDocument(saved(), "another");
	actions.closeDocument();
	expect(told).toEqual([key]);
	unsubscribe();
});
