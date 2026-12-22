import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import {
	act,
	fireEvent,
	render,
	renderHook,
	screen,
} from "@testing-library/react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { GRADIENT_PRESETS } from "../../../document/background";
import {
	createBlankDocument,
	createDocumentFromImage,
	type EditorDocument,
} from "../../../document/document";
import { createShapeLayer } from "../../../layers/shape/shape";
import { useStore } from "../../../store";
import { EditorContext, type EditorContextValue } from "../../editorContext";
import { CanvasDock } from "../CanvasDock";
import { CanvasProperties } from "../CanvasProperties";
import { useCanvasTool } from "../useCanvasTool";

const { actions } = useStore.getState();
let projects = 0;

const METRICS = {
	frame: { x: 0, y: 0, width: 390, height: 844 },
	insets: { top: 47, right: 0, bottom: 34, left: 0 },
};

const context = {
	documentColors: [],
	recentColors: [],
	setCustomColor: () => {},
	startEyedropper: () => {},
} as unknown as EditorContextValue;

function current(): EditorDocument {
	const { document } = useStore.getState();
	if (!document) throw new Error("expected a document");
	return document;
}

function open(document: EditorDocument) {
	actions.openDocument(document, `project-${++projects}`);
	actions.beginToolSession(false, "each");
}

const photo = () => createDocumentFromImage("photo.jpg", 800, 600, true);
const undoSteps = () => useStore.getState().past.length;
const size = () => [current().width, current().height];

function Phone() {
	const document = useStore((state) => state.document);
	return document && <PhoneDock document={document} />;
}

function PhoneDock({ document }: { document: EditorDocument }) {
	return <CanvasDock controls={useCanvasTool({ document }).controls} />;
}

const ignorePreview = jest.fn();

function Wide() {
	const document = useStore((state) => state.document);
	return (
		document && (
			<CanvasProperties document={document} onRestylePreview={ignorePreview} />
		)
	);
}

const show = (Controls: typeof Phone) =>
	render(
		<SafeAreaProvider initialMetrics={METRICS}>
			<GestureHandlerRootView>
				<EditorContext.Provider value={context}>
					<Controls />
				</EditorContext.Provider>
			</GestureHandlerRootView>
		</SafeAreaProvider>,
	);

async function type(field: string, text: string) {
	const input = screen.getByLabelText(field);
	await fireEvent(input, "focus");
	await fireEvent.changeText(input, text);
	await fireEvent(input, "submitEditing");
}

const press = (label: string | RegExp) =>
	fireEvent.press(screen.getByLabelText(label));

beforeEach(() => open(photo()));

describe.each([
	["phone dock", Phone],
	["wide section", Wide],
])("the canvas's controls in the %s", (_, Controls) => {
	test("offer padding and Frame photo for a photo, and fitting without one", async () => {
		const view = await show(Controls);
		expect(screen.getByLabelText("Canvas padding")).toBeOnTheScreen();
		expect(
			screen.getByRole("button", { name: "Frame photo" }),
		).toBeOnTheScreen();
		expect(screen.queryByLabelText("Fit canvas to content")).toBeNull();
		await view.unmount();

		open(createBlankDocument(400, 300, null));
		await show(Controls);
		expect(screen.queryByLabelText("Canvas padding")).toBeNull();
		expect(screen.queryByLabelText("Frame photo")).toBeNull();
		expect(screen.getByLabelText("Fit canvas to content")).toBeDisabled();
	});

	test("each change is its own undo step, and padding never adds up", async () => {
		await show(Controls);
		await press("S");
		const small = size();
		await press("L");
		await press("S");
		expect(size()).toEqual(small);
		await press("None");
		expect(size()).toEqual([800, 600]);
		expect(undoSteps()).toBe(4);
		await press("Frame photo");
		await press("White background");
		expect(current().background).toBe("#FFFFFF");
		expect(undoSteps()).toBe(6);
	});

	test("the shown padding is the one that's checked", async () => {
		await show(Controls);
		expect(screen.getByRole("radio", { name: "None" })).toBeChecked();
		await press("M");
		expect(screen.getByRole("radio", { name: "M" })).toBeChecked();
	});
});

test("the phone's dock and the wide section give the same document", async () => {
	const start = photo();
	const ocean = `${GRADIENT_PRESETS[3].name} gradient background`;
	const result: EditorDocument[] = [];
	for (const Controls of [Phone, Wide]) {
		open(start);
		const view = await show(Controls);
		await press("L");
		await press("Frame photo");
		await press(ocean);
		if (Controls === Phone) await press(/^Canvas size/);
		await type("Canvas width", "1500");
		await type("Canvas height", "900");
		result.push(current());
		await view.unmount();
	}
	expect(size()).toEqual([1500, 900]);
	expect(result[0]).toEqual(result[1]);
});

test("fits a photo-less canvas to its visible layers", async () => {
	const shape = createShapeLayer(
		"rectangle",
		{ x: 200, y: 150, rotation: 0, width: 80, height: 40 },
		{ color: "#FF3B30", strokeWidth: 8 },
	);
	open({
		...createBlankDocument(400, 300, null),
		layers: [shape],
	});
	await show(Phone);
	await press("Fit canvas to content");
	expect(size()).not.toEqual([400, 300]);
	expect(undoSteps()).toBe(1);
});

describe("the phone's size sheet", () => {
	test("commits each side as its own step", async () => {
		await show(Phone);
		await press("Canvas size, 800 by 600 pixels");
		await type("Canvas width", "1000");
		await type("Canvas height", "700");
		expect(size()).toEqual([1000, 700]);
		expect(undoSteps()).toBe(2);
	});

	test("keeps a size still being typed when it closes", async () => {
		await show(Phone);
		await press(/^Canvas size/);
		const width = screen.getByLabelText("Canvas width");
		await fireEvent(width, "focus");
		await fireEvent.changeText(width, "1200");
		await press("Close canvas size");
		expect(size()).toEqual([1200, 600]);
		expect(undoSteps()).toBe(1);
	});
});

describe("useCanvasTool", () => {
	const start = () =>
		renderHook(() => {
			const document = useStore((state) => state.document);
			if (!document) throw new Error("expected a document");
			return useCanvasTool({ document });
		});

	test("a dragged background previews, then commits once", async () => {
		const { result } = await start();
		for (const color of ["#111111", "#222222", "#333333"]) {
			await act(() => result.current.controls.previewBackground(color));
			expect(result.current.restyling?.background).toBe(color);
		}
		expect(current().background).toBeNull();
		expect(undoSteps()).toBe(0);
		await act(() => result.current.controls.pickBackground("#333333"));
		expect(result.current.restyling).toBeNull();
		expect(current().background).toBe("#333333");
		expect(undoSteps()).toBe(1);
	});

	test("a preview that's dropped leaves the document alone", async () => {
		const { result } = await start();
		await act(() => result.current.controls.previewBackground("#111111"));
		await act(() => result.current.controls.endPreview());
		expect(result.current.restyling).toBeNull();
		expect(current().background).toBeNull();
	});
});
