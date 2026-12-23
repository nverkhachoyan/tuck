import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { createDocumentFromImage } from "../../document/document";
import type { ImageLayer, ImageStyleEdit } from "../../layers/image/image";
import { useStore } from "../../store";
import {
	ImageFramePropertySection,
	ImageFrameSheetContent,
} from "../ImageFrameControls";

jest.mock("../../controls/ColorControls", () => ({
	ColorChip: () => null,
	ColorOptions: () => null,
}));
jest.mock("../../tools/editorContext", () => ({
	useColorTarget: () => ({ customColor: null }),
}));

const { actions } = useStore.getState();
let projects = 0;

function photo(): ImageLayer {
	const layer = useStore.getState().document?.layers[0];
	if (layer?.type !== "image") throw new Error("expected a photo");
	return layer;
}

const undoSteps = () => useStore.getState().past.length;

function Panel() {
	useStore((state) => state.document);
	return <ImageFramePropertySection layer={photo()} />;
}

function Sheet() {
	useStore((state) => state.document);
	return <ImageFrameSheetContent layer={photo()} onClose={() => {}} />;
}

// Opens the photo with `style` already on it, so `undoSteps()` starts at 0.
async function open(Controls: typeof Panel, style: ImageStyleEdit = {}) {
	actions.setImageStyle(photo().id, style);
	const document = useStore.getState().document;
	if (!document) throw new Error("expected a document");
	actions.openDocument(document, `project-${++projects}`);
	return render(
		<GestureHandlerRootView>
			<Controls />
		</GestureHandlerRootView>,
	);
}

// "None" is also a mask, further down.
const windowTile = (label: string) => {
	const tile = screen.getAllByRole("radio", { name: label })[0];
	if (!tile) throw new Error(`no ${label} tile`);
	return tile;
};

const FIELDS = [
	"Window",
	"Theme",
	"Title",
	"URL",
	"Corner radius",
	"Mask",
	"Border",
	"Border width",
	"Shadow",
	"Shadow color",
];

const shownFields = () =>
	screen
		.getAllByText(/./)
		.map((text) => text.props.children)
		.filter((label) => FIELDS.includes(label));

beforeEach(() => {
	actions.openDocument(
		createDocumentFromImage("photo.jpg", 800, 600, true),
		`project-${++projects}`,
	);
});

describe.each([
	["wide panel", Panel],
	["phone sheet", Sheet],
])("Frame in the %s", (_, Controls) => {
	test("Window comes first, with Theme and Title or URL right under it", async () => {
		await open(Controls);
		expect(shownFields()).toEqual([
			"Window",
			"Corner radius",
			"Mask",
			"Border",
			"Shadow",
		]);
		await fireEvent.press(windowTile("macOS"));
		expect(shownFields().slice(0, 4)).toEqual([
			"Window",
			"Theme",
			"Title",
			"Corner radius",
		]);
		await fireEvent.press(windowTile("Browser"));
		expect(shownFields().slice(0, 4)).toEqual([
			"Window",
			"Theme",
			"URL",
			"Corner radius",
		]);
	});

	test("the tiles are a radio group with the photo's window checked", async () => {
		await open(Controls, { chrome: { style: "macos", theme: "dark" } });
		expect(screen.getByLabelText("Window").props.accessibilityRole).toBe(
			"radiogroup",
		);
		expect(windowTile("None")).not.toBeChecked();
		expect(windowTile("macOS")).toBeChecked();
		expect(windowTile("Browser")).not.toBeChecked();
	});

	test("each choice is one undo step, and keeps the theme and title", async () => {
		await open(Controls, {
			chrome: { style: "macos", theme: "dark", title: "Notes" },
		});
		await fireEvent.press(windowTile("Browser"));
		expect(photo().chrome).toEqual({
			style: "browser",
			theme: "dark",
			title: "Notes",
		});
		expect(undoSteps()).toBe(1);
		await fireEvent.press(windowTile("None"));
		expect(photo().chrome).toBeUndefined();
		expect(undoSteps()).toBe(2);
		await fireEvent.press(windowTile("macOS"));
		expect(photo().chrome).toEqual({ style: "macos", theme: "light" });
		expect(undoSteps()).toBe(3);
	});

	test("tapping the chosen tile commits nothing", async () => {
		await open(Controls);
		await fireEvent.press(windowTile("None"));
		expect(undoSteps()).toBe(0);
		await fireEvent.press(windowTile("Browser"));
		await fireEvent.press(windowTile("Browser"));
		expect(undoSteps()).toBe(1);
	});

	// A tap that removes the window can land before the title field blurs.
	test.each([
		["None", () => windowTile("None")],
		["Reset", () => screen.getByRole("button", { name: /^Reset/ })],
	])(
		"an unsaved title doesn't bring the window back after %s",
		async (_, control) => {
			await open(Controls, { chrome: { style: "macos", theme: "light" } });
			const field = screen.getByLabelText("Window title");
			await fireEvent.changeText(field, "Unsaved");
			await fireEvent.press(control());
			expect(photo().chrome).toBeUndefined();
			expect(undoSteps()).toBe(1);
		},
	);

	test("a title being typed is kept, and so is the mask, when one is chosen", async () => {
		const { unmount } = await open(Controls, {
			chrome: { style: "browser", theme: "dark" },
		});
		const field = screen.getByLabelText("Browser URL");
		await fireEvent.changeText(field, "example.com");
		await fireEvent.press(screen.getByRole("radio", { name: "Circle" }));
		await unmount();
		expect(photo().shapeMask).toBe("circle");
		expect(photo().chrome).toEqual({
			style: "browser",
			theme: "dark",
			title: "example.com",
		});
		expect(undoSteps()).toBe(2);
		actions.undo();
		expect(photo().shapeMask).toBe("circle");
		expect(photo().chrome?.title).toBeUndefined();
		actions.undo();
		expect(photo().shapeMask).toBeUndefined();
		expect(photo().chrome).toEqual({ style: "browser", theme: "dark" });
	});

	test("under a mask Window shows None, and picking one starts from what it was", async () => {
		const chrome = { style: "macos", theme: "dark", title: "Notes" } as const;
		await open(Controls, { chrome, shapeMask: "circle" });
		expect(windowTile("None")).toBeChecked();
		expect(windowTile("macOS")).not.toBeChecked();
		expect(shownFields().slice(0, 2)).toEqual(["Window", "Mask"]);
		await fireEvent.press(windowTile("None"));
		expect(undoSteps()).toBe(0);
		expect(photo().chrome).toEqual(chrome);
		await fireEvent.press(windowTile("Browser"));
		expect(photo().shapeMask).toBeUndefined();
		expect(photo().chrome).toEqual({ ...chrome, style: "browser" });
		expect(undoSteps()).toBe(1);
	});

	test("Reset forgets the window under a mask", async () => {
		await open(Controls, {
			chrome: { style: "macos", theme: "dark" },
			shapeMask: "circle",
		});
		await fireEvent.press(screen.getByRole("button", { name: /^Reset/ }));
		expect(photo().chrome).toBeUndefined();
		expect(photo().shapeMask).toBeUndefined();
	});

	test("an unsaved title is kept when the controls close, or the style changes", async () => {
		const { unmount } = await open(Controls, {
			chrome: { style: "macos", theme: "light" },
		});
		const field = screen.getByLabelText("Window title");
		await fireEvent.changeText(field, "  Unsaved ");
		await fireEvent.press(windowTile("Browser"));
		await unmount();
		expect(photo().chrome).toEqual({
			style: "browser",
			theme: "light",
			title: "Unsaved",
		});
	});
});

test("stickers show only Shadow", async () => {
	const layer = { ...photo(), sticker: true };
	await render(
		<GestureHandlerRootView>
			<ImageFramePropertySection layer={layer} />
		</GestureHandlerRootView>,
	);
	expect(shownFields()).toEqual(["Shadow"]);
});
