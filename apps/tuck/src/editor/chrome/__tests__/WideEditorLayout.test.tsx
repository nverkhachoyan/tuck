import { expect, jest, test } from "@jest/globals";
import { render } from "@testing-library/react-native";
import type { ComponentProps } from "react";
import { StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import * as keyboard from "@/ui/useKeyboardOverlap";
import { WideEditorLayout } from "../WideEditorLayout";

jest.mock("../WideEditorHeader", () => ({ WideEditorHeader: () => null }));
jest.mock("../HeaderActions", () => ({ HeaderActions: () => null }));
jest.mock("../EditorStage", () => ({ EditorStage: () => null }));
jest.mock("../EditorRail", () => ({ EditorRail: () => null }));
jest.mock("../WideStatusBar", () => ({ WideStatusBar: () => null }));
jest.mock("../PanelViews", () => ({ ContextBarContent: () => null }));

// The stage ends above the status bar, and the docked inspector doesn't.
const STAGE_OVERLAP = 439;
const WINDOW_OVERLAP = 497;

test("the docked inspector ends at the keyboard, not behind it", async () => {
	jest.spyOn(keyboard, "useKeyboardOverlap").mockReturnValue(WINDOW_OVERLAP);
	const props = {
		layout: { inspectorDocked: true, keyboardOverlap: STAGE_OVERLAP },
		mode: { type: "idle" },
		inspectorOpen: true,
		inspectorTab: null,
		inspectorSplitRatio: 0.5,
		panel: {},
		layerList: { layers: [] },
	} as unknown as ComponentProps<typeof WideEditorLayout>;
	const { getByLabelText } = await render(
		<SafeAreaProvider
			initialMetrics={{
				frame: { x: 0, y: 0, width: 1366, height: 1024 },
				insets: { top: 24, left: 0, right: 0, bottom: 20 },
			}}
		>
			<GestureHandlerRootView>
				<WideEditorLayout {...props} />
			</GestureHandlerRootView>
		</SafeAreaProvider>,
	);
	let view = getByLabelText("Inspector view").parent;
	let inset = 0;
	while (view) {
		const style = StyleSheet.flatten(view.props.style) ?? {};
		inset = Math.max(inset, Number(style.paddingBottom ?? 0));
		view = view.parent;
	}
	expect(inset).toBe(WINDOW_OVERLAP);
});
