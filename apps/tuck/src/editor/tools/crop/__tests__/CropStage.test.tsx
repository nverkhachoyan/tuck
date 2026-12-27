/// <reference types="node" />
import assert from "node:assert/strict";
import { beforeEach, expect, jest, test } from "@jest/globals";
import { act, fireEvent, render } from "@testing-library/react-native";
import { type ReactNode, useEffect, useState } from "react";
import { StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import * as reanimated from "react-native-reanimated";
import {
	AlphaType,
	ColorType,
	Fill,
	type SkImage,
	Skia,
} from "react-native-skia";
import { SkiaSGRoot } from "react-native-skia/lib/module/sksg/Reconciler";
import * as worklets from "react-native-worklets";
import { colors } from "@/ui/theme";
import { RULER_DEPTH } from "../../../canvas/viewport/rulerTicks";
import { createDocumentFromImage } from "../../../document/document";
import { EditorContext, type EditorContextValue } from "../../editorContext";
import { CropStage } from "../CropCanvas";
import { type CropController, useCropTool } from "../useCropTool";

const shown: { children?: ReactNode; style?: object } = {};
let mockDecode: Promise<SkImage>;
jest.mock("../../../render/decodedImages", () => ({
	decodedImages: jest
		.requireActual<typeof import("../../../render/imageCache")>(
			"../../../render/imageCache",
		)
		.createImageCache(
			() => mockDecode,
			// Never freed.
			() => {},
		),
}));

const VIEW = { width: 200, height: 160 };
const BELOW = 60;

function blueImage() {
	const surface = Skia.Surface.MakeOffscreen(8, 6);
	assert.ok(surface);
	surface.getCanvas().drawColor(Skia.Color("blue"));
	return surface.makeImageSnapshot();
}

beforeEach(() => {
	// Not through `import *`, which copies the setup's mock.
	jest
		.spyOn(
			jest.requireMock<typeof import("react-native-skia")>("react-native-skia"),
			"Canvas",
		)
		.mockImplementation((props) => {
			Object.assign(shown, props);
			return null as never;
		});
	const shared = (value: unknown) =>
		({ value, _isReanimatedSharedValue: true }) as never;
	jest.spyOn(reanimated, "useDerivedValue").mockImplementation((updater) => {
		const live = {
			_isReanimatedSharedValue: true,
			get value() {
				return updater();
			},
		};
		return live as never;
	});
	jest.spyOn(reanimated, "makeMutable").mockImplementation(shared);
	jest
		.spyOn(reanimated, "useSharedValue")
		.mockImplementation((initial) => useState(() => shared(initial))[0]);
	jest
		.spyOn(reanimated, "useAnimatedReaction")
		.mockImplementation((prepare, react) =>
			useEffect(() => react(prepare(), null)),
		);
	jest
		.spyOn(worklets, "scheduleOnRN")
		.mockImplementation(((
			job: (...args: unknown[]) => void,
			...args: unknown[]
		) => job(...args)) as never);
});

const document = createDocumentFromImage("photo.jpg", 800, 600, true);

function OpenCrop({
	rulers = false,
	rightInset = 0,
	onController,
}: {
	rulers?: boolean;
	rightInset?: number;
	onController?: (controller: CropController) => void;
}) {
	const controller = useCropTool({ document });
	onController?.(controller);
	return (
		<EditorContext
			value={{ wide: true, rulers, rightInset } as EditorContextValue}
		>
			<CropStage
				controller={controller}
				coveredBottom={BELOW}
				onShown={() => {}}
			/>
		</EditorContext>
	);
}

// What the canvas's children draw over a red picture beneath it.
async function pixels() {
	Object.assign(global, { IS_REACT_ACT_ENVIRONMENT: false });
	const height = VIEW.height + BELOW;
	const surface = Skia.Surface.MakeOffscreen(VIEW.width, height);
	assert.ok(surface);
	for (const children of [<Fill key="old" color="red" />, shown.children]) {
		const layer = Skia.Surface.MakeOffscreen(VIEW.width, height);
		assert.ok(layer);
		const root = new SkiaSGRoot(Skia as never);
		await root.render(children);
		root.drawOnCanvas(layer.getCanvas());
		surface.getCanvas().drawImage(layer.makeImageSnapshot(), 0, 0);
	}
	Object.assign(global, { IS_REACT_ACT_ENVIRONMENT: true });
	const all = await surface.makeImageSnapshot().readPixels(0, 0, {
		width: VIEW.width,
		height,
		colorType: ColorType.RGBA_8888,
		alphaType: AlphaType.Unpremul,
	});
	assert.ok(all);
	return (x: number, y: number) => {
		const at = (y * VIEW.width + x) * 4;
		return [...all.slice(at, at + 4)];
	};
}

test("Crop shows the canvas beneath until it can draw the photo, then hides all of it", async () => {
	let finish = (_image: SkImage) => {};
	mockDecode = new Promise((resolve) => {
		finish = resolve;
	});
	const { root } = await render(<OpenCrop />, {
		wrapper: GestureHandlerRootView,
	});
	assert.ok(root);
	const views = root.queryAll(() => true);
	for (const { props } of views) {
		expect(StyleSheet.flatten(props.style)?.backgroundColor).toBeUndefined();
	}
	const sized = views.find(({ props }) => props.onLayout);
	assert.ok(sized);
	await fireEvent(sized, "layout", {
		nativeEvent: { layout: { x: 0, y: 0, ...VIEW } },
	});
	const middle = [VIEW.width / 2, VIEW.height / 2] as const;
	const corners = [
		[1, 1],
		[VIEW.width - 2, VIEW.height + BELOW - 2],
	] as const;
	const waiting = await pixels();
	for (const [x, y] of [middle, ...corners]) {
		expect(waiting(x, y)).toEqual([255, 0, 0, 255]);
	}

	await act(async () => finish(blueImage()));
	const opened = await pixels();
	expect(opened(...middle)).toEqual([0, 0, 255, 255]);
	const well = [...Skia.Color(colors.canvasWell)].map((channel) =>
		Math.round(channel * 255),
	);
	for (const [x, y] of corners) expect(opened(x, y)).toEqual(well);
	expect(shown.style).toMatchObject({ bottom: -BELOW });
});

test("Crop fits inside the unobstructed area beside a floating inspector and refits on toggle", async () => {
	mockDecode = Promise.resolve(blueImage());
	const TABLET_STAGE = { width: 712, height: 887 };
	const FLOATING_RIGHT_INSET = 312;
	let latest: CropController | null = null;
	const capture = (controller: CropController) => {
		latest = controller;
	};

	const { root, rerender } = await render(
		<OpenCrop
			rulers
			rightInset={FLOATING_RIGHT_INSET}
			onController={capture}
		/>,
		{ wrapper: GestureHandlerRootView },
	);
	assert.ok(root);
	const sized = root.queryAll(() => true).find(({ props }) => props.onLayout);
	assert.ok(sized);
	await fireEvent(sized, "layout", {
		nativeEvent: { layout: { x: 0, y: 0, ...TABLET_STAGE } },
	});

	assert.ok(latest);
	const openController: CropController = latest;
	expect(openController.area).toEqual({
		x: RULER_DEPTH,
		y: RULER_DEPTH,
		width: TABLET_STAGE.width - RULER_DEPTH - FLOATING_RIGHT_INSET,
		height: TABLET_STAGE.height - RULER_DEPTH,
	});
	const openVp = openController.viewport.value;
	const openBox = openController.crop.value.box;
	const openLeft = openBox.x * openVp.scale + openVp.offsetX;
	const openRight = (openBox.x + openBox.width) * openVp.scale + openVp.offsetX;
	expect(openLeft).toBeGreaterThan(RULER_DEPTH);
	expect(openRight).toBeLessThan(TABLET_STAGE.width - FLOATING_RIGHT_INSET);

	// Make a crop change in progress before collapsing the floating inspector.
	await act(() => openController.resize({ width: 500 }));
	assert.ok(latest);
	const inProgress = (latest as CropController).settledCrop;
	expect(inProgress.box.width).toBe(500);

	// Collapse floating inspector: refits to full width while keeping crop state.
	await rerender(<OpenCrop rulers rightInset={0} onController={capture} />);
	assert.ok(latest);
	const collapsedController: CropController = latest;
	expect(collapsedController.area).toEqual({
		x: RULER_DEPTH,
		y: RULER_DEPTH,
		width: TABLET_STAGE.width - RULER_DEPTH,
		height: TABLET_STAGE.height - RULER_DEPTH,
	});
	expect(collapsedController.settledCrop).toEqual(inProgress);
	expect(collapsedController.crop.value).toEqual(inProgress);
	expect(collapsedController.viewScale).toBeGreaterThan(
		openController.viewScale,
	);

	// Reopen floating inspector: refits back beside it without losing the crop.
	await rerender(
		<OpenCrop
			rulers
			rightInset={FLOATING_RIGHT_INSET}
			onController={capture}
		/>,
	);
	assert.ok(latest);
	const reopenedController: CropController = latest;
	expect(reopenedController.area).toEqual(openController.area);
	expect(reopenedController.settledCrop).toEqual(inProgress);
	expect(reopenedController.crop.value).toEqual(inProgress);
	expect(reopenedController.viewScale).toBeLessThan(
		collapsedController.viewScale,
	);
});

test("Crop clamps area width to zero if rightInset exceeds stage width", async () => {
	mockDecode = Promise.resolve(blueImage());
	let latest: CropController | null = null;
	const { root } = await render(
		<OpenCrop
			rulers
			rightInset={500}
			onController={(controller) => {
				latest = controller;
			}}
		/>,
		{ wrapper: GestureHandlerRootView },
	);
	assert.ok(root);
	const sized = root.queryAll(() => true).find(({ props }) => props.onLayout);
	assert.ok(sized);
	await fireEvent(sized, "layout", {
		nativeEvent: { layout: { x: 0, y: 0, ...VIEW } },
	});
	assert.ok(latest);
	expect((latest as CropController).area.width).toBe(0);
});
