import { beforeEach, expect, jest, test } from "@jest/globals";
import {
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react-native";
import { Dimensions } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import type { SkImage } from "react-native-skia";
import { createBlankDocument } from "@/editor/core";
import * as session from "@/session/useProjectSession";
import * as keyboard from "@/ui/useKeyboardOverlap";
import ExportScreen from "../ExportScreen";
import * as saving from "../saveImage";
import * as encoded from "../useEncodedExport";
import * as actions from "../useExportActions";
import * as rendered from "../useRenderedDocument";

jest.mock("expo-router", () => ({
	Redirect: () => null,
	useIsFocused: () => true,
	useLocalSearchParams: () => ({ id: "project" }),
	useRouter: () => ({ back: () => {}, dismissTo: () => {} }),
}));

const METRICS = {
	frame: { x: 0, y: 0, width: 390, height: 844 },
	insets: { top: 47, right: 0, bottom: 34, left: 0 },
};

const document = createBlankDocument(800, 600, "#FFFFFF");

beforeEach(() => {
	const phone = { width: 390, height: 844, scale: 3, fontScale: 1 };
	Dimensions.set({ window: phone, screen: phone });
	jest.spyOn(session, "useRouteDocument").mockReturnValue(document);
	jest.spyOn(session, "useRouteSelectedLayerIds").mockReturnValue([]);
	jest.spyOn(actions, "useSheetFit").mockReturnValue({
		containerRef: { current: null },
		height: 797,
		measured: true,
		measure: () => {},
	});
	jest
		.spyOn(encoded, "useEncodedExport")
		.mockReturnValue({ status: "unavailable" });
	jest.spyOn(rendered, "useRenderedDocument").mockReturnValue({
		state: {
			status: "ready",
			image: {} as SkImage,
			preview: "data:image/png;base64,",
			previewMeta: { width: 800, height: 600, pngBytes: 100 },
		},
		retry: () => {},
	});
});

async function renderPhoneExport() {
	await render(
		<SafeAreaProvider initialMetrics={METRICS}>
			<GestureHandlerRootView>
				<ExportScreen />
			</GestureHandlerRootView>
		</SafeAreaProvider>,
	);
}

const nameField = () => screen.getByLabelText("File name");

test("a phone can name the file, without the keyboard coming up unasked", async () => {
	await renderPhoneExport();
	expect(nameField().props.editable).toBe(true);
	expect(nameField().props.autoFocus).toBeFalsy();
});

test("the file name the sheet shows follows what's typed", async () => {
	await renderPhoneExport();
	await fireEvent.changeText(nameField(), "holiday");
	expect(screen.getByText("holiday.jpg")).toBeTruthy();
});

test("the name can't change while the file is being saved", async () => {
	let finish = () => {};
	jest.spyOn(saving, "saveImage").mockReturnValue(
		new Promise((resolve) => {
			finish = () => resolve({ status: "saved" });
		}),
	);
	await renderPhoneExport();
	// The press resolves only once the save does.
	const pressing = fireEvent.press(screen.getByText(saving.saveLabels.idle));
	await waitFor(() => expect(nameField().props.editable).toBe(false));
	finish();
	await pressing;
});

test("the sheet's scroll view keeps a focused field above the keyboard", async () => {
	const scrolls = jest.spyOn(keyboard, "useScrollFocusedIntoView");
	await renderPhoneExport();
	expect(scrolls).toHaveBeenCalled();
});
