import { beforeEach, describe, expect, test } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import { writePreference } from "@/platform/preferenceStore";
import {
	createDocumentFromImage,
	type EditorDocument,
} from "../../../document/document";
import type { ShapeKind } from "../../../layers/shape/shape";
import { useStore } from "../../../store";
import { selectSelectedShape } from "../../../store/selectors";
import { defaultShapeSettings, withShapeKind } from "../shapeSettings";
import { useSelectedShapeStyle, useShapeTool } from "../useShapeTool";

const { actions } = useStore.getState();
let projects = 0;

function current(): EditorDocument {
	const { document } = useStore.getState();
	if (!document) throw new Error("expected a document");
	return document;
}

async function openTool() {
	const { result } = await renderHook(() => {
		const document = useStore((state) => state.document);
		if (!document) throw new Error("expected a document");
		return useShapeTool({ document, documentSize: document });
	});
	return result;
}

type Tool = Awaited<ReturnType<typeof openTool>>;

const choose = (tool: Tool, shape: ShapeKind) =>
	act(() => tool.current.change((current) => withShapeKind(current, shape)));

function nextStyle(tool: Tool) {
	const input = tool.current.canvasInput;
	if (input.type !== "tool" || input.tool.type !== "drawShape") {
		throw new Error("expected the shape tool");
	}
	return input.tool.style;
}

async function draw(tool: Tool) {
	await act(() =>
		tool.current.finishStroke({
			type: "drawShape",
			shape: tool.current.settings.shape,
			placement: { x: 100, y: 100, rotation: 0, width: 200, height: 100 },
			style: nextStyle(tool),
		}),
	);
}

async function restyleSelected() {
	const drawn = current().layers[current().layers.length - 1];
	await act(() => actions.selectLayer(drawn.id));
	const { result, unmount } = await renderHook(() => {
		const layer = useStore(selectSelectedShape);
		if (!layer) throw new Error("expected a selected shape");
		return useSelectedShapeStyle(layer, current());
	});
	await act(() =>
		result.current.change((current) => ({ ...current, color: "#0A84FF" })),
	);
	await unmount();
}

beforeEach(() => {
	writePreference("shapeSettings", defaultShapeSettings);
	actions.openDocument(
		createDocumentFromImage("photo.jpg", 800, 600, true),
		`project-${++projects}`,
	);
});

describe("useShapeTool", () => {
	for (const kind of ["callout", "badge"] as const) {
		test(`drawing and restyling a ${kind} leaves the next rectangle as it was`, async () => {
			const tool = await openTool();
			await choose(tool, kind);
			await draw(tool);
			await restyleSelected();
			await choose(tool, "rectangle");
			expect(nextStyle(tool).cornerRadius).toBeUndefined();
			expect(nextStyle(tool).fillMode).toBeUndefined();
		});
	}
});

describe("a second change made before the first one renders", () => {
	const BLUE = "#0A84FF";

	async function selectRectangle() {
		const tool = await openTool();
		await draw(tool);
		const { layers } = current();
		await act(() => actions.selectLayer(layers[layers.length - 1].id));
		return tool;
	}

	async function openStyle() {
		await selectRectangle();
		const { result } = await renderHook(() => {
			const layer = useStore(selectSelectedShape);
			if (!layer) throw new Error("expected a selected shape");
			return useSelectedShapeStyle(layer, current());
		});
		return result;
	}

	for (const [name, open] of [
		["the shape tool", selectRectangle],
		["Properties", openStyle],
	] as const) {
		test(`can go back to the first color in ${name}`, async () => {
			const style = await open();
			const { color } = style.current.settings;
			await act(() => {
				style.current.change((now) => ({ ...now, color: BLUE }));
				style.current.change((now) => ({ ...now, color }));
			});
			expect(selectSelectedShape(useStore.getState())?.color).toBe(color);
			expect(style.current.settings.color).toBe(color);
		});

		test(`keeps the first change to another setting in ${name}`, async () => {
			const style = await open();
			await act(() => {
				style.current.change((now) => ({ ...now, color: BLUE }));
				style.current.change((now) => ({ ...now, strokeStyle: "dashed" }));
			});
			expect(selectSelectedShape(useStore.getState())).toMatchObject({
				color: BLUE,
				strokeStyle: "dashed",
			});
			expect(style.current.settings).toMatchObject({
				color: BLUE,
				strokeStyle: "dashed",
			});
		});
	}

	test("picking what's already chosen adds no undo step", async () => {
		const style = await openStyle();
		const { document } = useStore.getState();
		await act(() => style.current.change((now) => ({ ...now })));
		expect(useStore.getState().document).toBe(document);
	});
});
