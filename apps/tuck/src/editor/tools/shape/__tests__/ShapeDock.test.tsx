import { beforeEach, describe, expect, test } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Dimensions, StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { writePreference } from "@/platform/preferenceStore";
import { createDocumentFromImage } from "../../../document/document";
import {
	SHAPE_NAMES,
	type ShapeKind,
	shapeKinds,
} from "../../../layers/shape/shape";
import { useStore } from "../../../store";
import { EditorContext, type EditorContextValue } from "../../editorContext";
import { ShapePanel, ShapeTray } from "../ShapeDock";
import { defaultShapeSettings, withShapeKind } from "../shapeSettings";
import { useShapeTool } from "../useShapeTool";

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
	closeTray: () => {},
	toggleTray: () => {},
	trayOpen: true,
	bottomInset: 154,
} as unknown as EditorContextValue;

function Phone({ View }: { View: typeof ShapeTray }) {
	const document = useStore((state) => state.document);
	if (!document) throw new Error("expected a document");
	return (
		<View controller={useShapeTool({ document, documentSize: document })} />
	);
}

function show(View: typeof ShapeTray, shape: ShapeKind) {
	writePreference("shapeSettings", withShapeKind(defaultShapeSettings, shape));
	return render(
		<SafeAreaProvider initialMetrics={METRICS}>
			<GestureHandlerRootView>
				<EditorContext.Provider value={context}>
					<Phone View={View} />
				</EditorContext.Provider>
			</GestureHandlerRootView>
		</SafeAreaProvider>,
	);
}

function resize(width: number, height: number) {
	const size = { width, height, scale: 2, fontScale: 1 };
	Dimensions.set({ window: size, screen: size });
}

// The height the sheet's options scroll within.
function sheetHeight(): number | undefined {
	let node = screen.getByText("Size").parent;
	while (node) {
		const { maxHeight } = StyleSheet.flatten(node.props.style) ?? {};
		if (typeof maxHeight === "number") return maxHeight;
		node = node.parent;
	}
	return undefined;
}

beforeEach(() => {
	resize(390, 844);
	actions.openDocument(
		createDocumentFromImage("photo.jpg", 800, 600, true),
		`project-${++projects}`,
	);
});

describe("the phone's shape sheet", () => {
	test.each([
		[360, 640, 256],
		[390, 844, 338],
		[640, 360, 144],
	])("takes at most 40%% of a %i × %i window", async (width, height, cap) => {
		resize(width, height);
		await show(ShapeTray, "rectangle");
		expect(sheetHeight()).toBe(cap);
	});

	test.each(["rectangle", "callout", "star", "arrow"] as const)(
		"leaves a %s's kind to the dock",
		async (shape) => {
			await show(ShapeTray, shape);
			expect(screen.queryByText("Shape")).toBeNull();
			for (const kind of shapeKinds) {
				expect(
					screen.queryByRole("button", { name: SHAPE_NAMES[kind] }),
				).toBeNull();
			}
		},
	);
});

test("the dock offers every shape, as quick picks and under More", async () => {
	await show(ShapePanel, "rectangle");
	await fireEvent.press(screen.getByLabelText("More"));
	for (const kind of shapeKinds) {
		expect(
			screen.getAllByRole("button", { name: SHAPE_NAMES[kind] }),
		).not.toHaveLength(0);
	}
});
