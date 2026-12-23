import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { act, render, renderHook, screen } from "@testing-library/react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useLiveTransform } from "../../canvas/selection/liveTransform";
import { createBlankDocument } from "../../document/document";
import { addShape } from "../../layers/shape/shapeEdits";
import { useStore } from "../../store";
import {
	selectSelectedLayer,
	selectSelectedLayers,
} from "../../store/selectors";
import type { EditorTools } from "../../tools/useEditorTools";
import { PropertiesPanel } from "../PropertiesPanel";
import { useEditorChrome } from "../useEditorChrome";

// The sections under the title need the editor around them.
jest.mock("../../tools/shape/ShapeProperties", () => ({
	ShapeProperties: () => null,
}));
jest.mock("../../tools/shape/ShapeLabelControls", () => ({
	ShapeLabelProperties: () => null,
}));
jest.mock("../useSharedStyle", () => ({ useSharedStyle: () => ({}) }));
jest.mock("../../controls/BlendControls", () => ({ BlendChip: () => null }));

const { actions } = useStore.getState();
let projects = 0;

const tools = {
	variants: {},
	busyTools: [],
	layerStarters: {},
	startTool: {},
	addToStickers: () => null,
} as unknown as EditorTools;

function useChromeTitle() {
	const selectedLayer = useStore(selectSelectedLayer);
	const selectedLayers = useStore(selectSelectedLayers);
	return useEditorChrome({
		mode: { type: "idle" },
		activeTool: null,
		selectedLayer,
		selectedLayers,
		documentSize: { width: 800, height: 600 },
		wide: true,
		tools,
		entries: [],
		sections: [],
		addBusy: false,
	}).panel.modeActions?.title;
}

function Inspector() {
	const layers = useStore(selectSelectedLayers);
	const live = useLiveTransform();
	return (
		<PropertiesPanel
			layers={layers}
			live={live}
			callbacks={{
				documentSize: { width: 800, height: 600 },
				adjustReveal: 0,
				takeAdjustReveal: () => false,
				onAdjusting: () => {},
				onRestylePreview: () => {},
				onEditCut: () => {},
				onRemoveBg: () => {},
				onEditShapeLabel: () => {},
			}}
		/>
	);
}

async function renderTitles() {
	const chrome = await renderHook(useChromeTitle);
	await render(
		<GestureHandlerRootView>
			<Inspector />
		</GestureHandlerRootView>,
	);
	return (title: string) => {
		expect(chrome.result.current).toBe(title);
		expect(screen.getByRole("header", { name: title })).toBeTruthy();
	};
}

const layerIds = () =>
	useStore.getState().document?.layers.map((layer) => layer.id) ?? [];

beforeEach(() => {
	let document = createBlankDocument(800, 600, "#ffffff");
	for (let index = 0; index < 2; index++) {
		document = addShape(
			document,
			"rectangle",
			{ x: 100, y: 100, width: 100, height: 80, rotation: 0 },
			{ color: "#000000", strokeWidth: 4 },
		);
	}
	actions.openDocument(document, `project-${++projects}`);
});

describe("the header and inspector titles", () => {
	test("follow a layer's name as it's given and undone", async () => {
		const [id = ""] = layerIds();
		actions.selectLayers([id]);
		const titled = await renderTitles();
		titled("Rectangle");
		await act(() => actions.renameLayer(id, "Red box"));
		titled("Red box");
		await act(() => actions.undo());
		titled("Rectangle");
	});

	test("follow a group's name", async () => {
		actions.selectLayers(layerIds());
		const titled = await renderTitles();
		titled("2 layers");
		await act(() => actions.groupSelectedLayers());
		titled("Group 1");
		const groupId = useStore.getState().document?.groups?.[0]?.id ?? "";
		await act(() => actions.renameLayerGroup(groupId, "Labels"));
		titled("Labels");
	});
});
