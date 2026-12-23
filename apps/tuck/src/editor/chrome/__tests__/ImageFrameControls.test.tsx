import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import {
	createDocumentFromImage,
	type EditorDocument,
} from "../../document/document";
import {
	type ImageLayer,
	type ImageStyleEdit,
	maxImageBorderWidth,
	maxImageCornerRadius,
	withImageStyle,
} from "../../layers/image/image";
import { replaceImage } from "../../layers/image/photoSlots";
import { useStore } from "../../store";
import {
	ImageFramePropertySection,
	ImageFrameSheetContent,
} from "../ImageFrameControls";

jest.mock("../../controls/ColorControls", () => ({
	ColorChip: () => null,
	ColorOptions: () => null,
}));
type SliderProps = { onMove: (along: number) => void; onEnd?: () => void };
const mockSliders = new Map<string, SliderProps>();
jest.mock("@/ui/controls/Slider", () => {
	const actual = jest.requireActual<typeof import("@/ui/controls/Slider")>(
		"@/ui/controls/Slider",
	);
	const { createElement } = jest.requireActual<typeof import("react")>("react");
	return {
		...actual,
		Slider: (
			props: Parameters<typeof actual.Slider>[0],
		): ReturnType<typeof actual.Slider> => {
			mockSliders.set(props.accessibilityLabel, props);
			return createElement(actual.Slider, props);
		},
	};
});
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

type Shape = { width: number; height: number; scaleX: number; scaleY: number };

const SHAPES: readonly (readonly [string, Shape])[] = [
	["at its own size", { width: 800, height: 600, scaleX: 1, scaleY: 1 }],
	["scaled down", { width: 1600, height: 1200, scaleX: 0.5, scaleY: 0.5 }],
	["scaled unevenly", { width: 1600, height: 1200, scaleX: 0.5, scaleY: 0.25 }],
];

// Opens `shape` framed with a radius and border given in canvas pixels.
async function openShaped(
	Controls: typeof Panel,
	shape: Shape,
	radius: number,
	border: number,
	change: (layer: ImageLayer) => ImageLayer = (layer) => layer,
) {
	const scale = Math.min(shape.scaleX, shape.scaleY);
	const base = createDocumentFromImage(
		"photo.jpg",
		shape.width,
		shape.height,
		true,
	);
	const layer = base.layers[0] as ImageLayer;
	const styled = withImageStyle(
		{
			...layer,
			transform: {
				...layer.transform,
				scaleX: shape.scaleX,
				scaleY: shape.scaleY,
			},
		},
		{
			cornerRadius: radius / scale,
			borderColor: "#112233",
			borderWidth: border / scale,
		},
	);
	const document: EditorDocument = { ...base, layers: [change(styled)] };
	actions.openDocument(document, `project-${++projects}`);
	return render(
		<GestureHandlerRootView>
			<Controls />
		</GestureHandlerRootView>,
	);
}

const SLIDERS = [
	["Corner radius", "cornerRadius", maxImageCornerRadius],
	["Border width", "borderWidth", maxImageBorderWidth],
] as const;

const shownText = (label: string): string =>
	screen.getByLabelText(label, { exact: true }).props["aria-valuetext"];

const numberField = (label: string) =>
	screen.getByLabelText(`${label} in pixels`);

async function type(label: string, value: string) {
	const field = numberField(label);
	await fireEvent(field, "focus");
	await fireEvent.changeText(field, value);
	await fireEvent(field, "blur");
}

async function drag(label: string, along: number) {
	await act(() => mockSliders.get(label)?.onMove(along));
}

async function release(label: string) {
	await act(() => mockSliders.get(label)?.onEnd?.());
}

const styleSliderShapes = SHAPES.flatMap(([name, shape]) =>
	SLIDERS.map(
		([label, key, maxOf]) => [label, name, shape, key, maxOf] as const,
	),
);

describe.each(styleSliderShapes)(
	"%s of a photo %s",
	(label, _, shape, key, maxOf) => {
		const scale = Math.min(shape.scaleX, shape.scaleY);
		const stored = () => photo()[key] ?? 0;
		const initial = label === "Corner radius" ? 23 : 10;
		const open_ = (Controls = Panel) => openShaped(Controls, shape, 23, 10);

		test.each([
			["wide panel", Panel],
			["phone sheet", Sheet],
		])("shows canvas pixels in the %s", async (__, Controls) => {
			await open_(Controls);
			expect(shownText(label)).toBe(`${initial} px`);
		});

		test("takes typed canvas pixels, and the maximum exactly", async () => {
			await open_();
			await type(label, "20");
			expect(stored()).toBeCloseTo(20 / scale, 2);
			expect(numberField(label).props.value).toBe("20");
			await type(label, "99999");
			expect(stored()).toBe(maxOf(photo()));
			expect(numberField(label).props.value).toBe(
				String(Math.round(maxOf(photo()) * scale)),
			);
			expect(undoSteps()).toBe(2);
		});

		test("previews what a drag then commits", async () => {
			const previews: number[] = [];
			await openShaped(
				() => {
					useStore((state) => state.document);
					return (
						<ImageFramePropertySection
							layer={photo()}
							onRestylePreview={(document) => {
								const layer = document?.layers[0];
								if (layer?.type === "image") previews.push(layer[key] ?? 0);
							}}
						/>
					);
				},
				shape,
				23,
				10,
			);
			await drag(label, 1);
			expect(previews.at(-1)).toBe(maxOf(photo()));
			expect(shownText(label)).toBe(`${Math.round(maxOf(photo()) * scale)} px`);
			await release(label);
			expect(stored()).toBe(previews.at(-1));
			expect(undoSteps()).toBe(1);
		});

		test("isn't changed by opening, focusing or leaving the field", async () => {
			await openShaped(Panel, shape, 23.3, 10.3);
			const before = photo();
			await fireEvent(numberField(label), "focus");
			await fireEvent(numberField(label), "blur");
			expect(photo()).toBe(before);
			expect(undoSteps()).toBe(0);
		});

		test("reads the same after a replace with other dimensions", async () => {
			await openShaped(Panel, shape, 23, 10, (layer) =>
				replaceImage(layer, {
					uri: "file:///other.jpg",
					width: 3000,
					height: 2000,
					opaque: true,
				}),
			);
			expect(shownText(label)).toBe(`${initial} px`);
		});
	},
);

test("typing 0 squares the corners", async () => {
	await openShaped(Panel, SHAPES[1][1], 23, 10);
	await type("Corner radius", "0");
	expect(photo().cornerRadius).toBeUndefined();
});
