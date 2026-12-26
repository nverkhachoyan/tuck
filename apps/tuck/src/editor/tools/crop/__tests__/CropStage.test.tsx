/// <reference types="node" />
import assert from "node:assert/strict";
import { beforeEach, expect, jest, test } from "@jest/globals";
import { act, fireEvent, render } from "@testing-library/react-native";
import { type ReactNode, useEffect } from "react";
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
import { createDocumentFromImage } from "../../../document/document";
import { EditorContext, type EditorContextValue } from "../../editorContext";
import { CropStage } from "../CropCanvas";
import { useCropTool } from "../useCropTool";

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

function OpenCrop() {
	const controller = useCropTool({ document });
	return (
		<EditorContext value={{ wide: true, rulers: false } as EditorContextValue}>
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
