import { describe, expect, jest, test } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { colors } from "@/ui/theme";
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

const [photo] = layers;
const members = [
	{ ...photo, id: "bottom", locked: false },
	{ ...photo, id: "top", locked: false },
];
const group = { id: "group", name: "Group 1", layerIds: ["bottom", "top"] };

function panel(selectedLayerIds: string[], grouped: typeof members = members) {
	return (
		<GestureHandlerRootView>
			<LayersPanel
				layout="inspector"
				open
				layers={grouped}
				groups={[group]}
				background={null}
				selectedLayerIds={selectedLayerIds}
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
	);
}

// The group's own row holds its drag handle and the fill.
function groupRow() {
	let view = screen.getByLabelText("Reorder Group 1").parent;
	while (view) {
		const style = StyleSheet.flatten(view.props.style) ?? {};
		if (style.backgroundColor !== undefined) return view;
		view = view.parent;
	}
	throw new Error("No row around the group's handle");
}

const groupFill = () =>
	StyleSheet.flatten(groupRow().props.style).backgroundColor;

const groupButton = () => screen.getByRole("button", { name: /^Group 1/ });

function expectUnmarked() {
	expect(groupFill()).toBe("transparent");
	expect(screen.getByText("· 2", { exact: false })).toBeTruthy();
	expect(screen.queryByText(/of \d+ selected/)).toBeNull();
	expect(groupButton().props.accessibilityLabel).toBe("Group 1");
}

function expectPartlySelected(counted: string) {
	expect(groupFill()).toBe(colors.hoverOverlay);
	expect(
		screen.getByText(`· ${counted} selected`, { exact: false }),
	).toBeTruthy();
	expect(groupButton().props.accessibilityLabel).toBe(
		`Group 1, ${counted} layers selected`,
	);
	expect(groupButton().props.accessibilityState.selected).toBe(false);
}

describe("a collapsed group in Layers", () => {
	test("is marked while some of its layers are selected, and only then", async () => {
		const view = await render(panel([]));
		expectUnmarked();

		await view.rerender(panel(["top"]));
		expectPartlySelected("1 of 2");
		expect(screen.getByRole("button", { name: "Expand Group 1" })).toBeTruthy();
		for (const name of ["Hide", "Lock", "Delete"]) {
			expect(
				screen.getByRole("button", { name: `${name} Group 1` }),
			).toBeTruthy();
		}
		expect(screen.getByLabelText("Reorder Group 1")).toBeTruthy();

		await view.rerender(panel(["bottom", "top"]));
		expect(groupFill()).toBe(colors.rowSelected);
		expect(screen.queryByText(/of \d+ selected/)).toBeNull();
		expect(groupButton().props.accessibilityLabel).toBe("Group 1");
		expect(groupButton().props.accessibilityState.selected).toBe(true);
	});

	test("leaves the mark to its own rows once opened", async () => {
		const view = await render(panel(["top"]));
		await fireEvent.press(
			screen.getByRole("button", { name: "Expand Group 1" }),
		);
		expectUnmarked();

		await view.rerender(panel(["bottom", "top"]));
		expect(groupFill()).toBe(colors.rowSelected);
	});

	test("counts a locked layer selected from Properties", async () => {
		const locked = [members[0], { ...members[1], locked: true }];
		const view = await render(panel(["top"], locked));
		expectPartlySelected("1 of 2");

		await view.rerender(panel(["bottom", "top"], locked));
		expect(groupFill()).toBe(colors.rowSelected);
	});

	test("is selected with a hidden layer left out", async () => {
		await render(
			panel(["bottom"], [members[0], { ...members[1], hidden: true }]),
		);
		expect(groupFill()).toBe(colors.rowSelected);
		expect(screen.queryByText(/of \d+ selected/)).toBeNull();
	});

	test("isn't marked once all of it is hidden, whatever stays selected", async () => {
		const hidden = members.map((member) => ({ ...member, hidden: true }));
		await render(panel(["bottom", "top"], hidden));
		expectUnmarked();
	});
});

describe("LayersPanel", () => {
	test("the phone sheet rises above the keyboard, so a layer's name shows while typed", async () => {
		expect(await sheetBottom(0)).toBe(0);
		expect(await sheetBottom(300)).toBe(300);
	});

	test("persists taps past the soft keyboard in the layers list", async () => {
		await render(panel([]));
		const [scroller] = screen.container.queryAll(
			(candidate) => candidate.type === "RCTScrollView",
		);
		expect(scroller?.props.keyboardShouldPersistTaps).toBe("handled");
	});
});
