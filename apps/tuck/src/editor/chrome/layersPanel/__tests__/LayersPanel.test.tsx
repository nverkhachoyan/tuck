import { describe, expect, jest, test } from "@jest/globals";
import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import * as keyboard from "@/ui/useKeyboardOverlap";
import { createDocumentFromImage } from "../../../document/document";
import { LayersPanel } from "../LayersPanel";

const noop = () => {};
const { layers, background } = createDocumentFromImage("photo.jpg", 4, 2, true);

async function sheetBottom(keyboardOverlap: number) {
	jest.spyOn(keyboard, "useKeyboardOverlap").mockReturnValue(keyboardOverlap);
	await render(
		<SafeAreaProvider
			initialMetrics={{
				frame: { x: 0, y: 0, width: 400, height: 800 },
				insets: { top: 40, left: 0, right: 0, bottom: 20 },
			}}
		>
			<GestureHandlerRootView>
				<LayersPanel
					layout="sheet"
					open
					layers={layers}
					groups={[]}
					background={background}
					selectedLayerIds={[]}
					bottomInset={0}
					onClose={noop}
					onSelect={noop}
					onMoveEntry={noop}
					onMoveInGroup={noop}
					onSetBackground={noop}
					onSetHidden={noop}
					onSetLocked={noop}
					onDelete={noop}
					onRename={noop}
					onSetGroupHidden={noop}
					onSetGroupLocked={noop}
					onDeleteGroup={noop}
					onRenameGroup={noop}
				/>
			</GestureHandlerRootView>
		</SafeAreaProvider>,
	);
	let lifted = 0;
	let view = screen.getByText("Layers").parent;
	while (view) {
		const style = StyleSheet.flatten(view.props.style) ?? {};
		if (style.position === "absolute") lifted += Number(style.bottom ?? 0);
		if (style.maxHeight === "100%") lifted += Number(style.paddingBottom ?? 0);
		view = view.parent;
	}
	return lifted;
}

describe("LayersPanel", () => {
	test("the phone sheet rises above the keyboard, so a layer's name shows while typed", async () => {
		expect(await sheetBottom(0)).toBe(0);
		expect(await sheetBottom(300)).toBe(300);
	});
});
