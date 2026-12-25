/// <reference types="node" />
import assert from "node:assert/strict";
import { expect, jest, test } from "@jest/globals";
import { AlphaType, ColorType, Fill, Skia } from "react-native-skia";
import { SkiaSGRoot } from "react-native-skia/lib/module/sksg/Reconciler";
import * as worklets from "react-native-worklets";
import { colors } from "@/ui/theme";
import { CanvasCover } from "../CanvasCover";

const RED = [255, 0, 0, 255];

async function pixelOf(root: SkiaSGRoot) {
	const surface = Skia.Surface.MakeOffscreen(1, 1);
	assert.ok(surface);
	root.drawOnCanvas(surface.getCanvas());
	surface.flush();
	const pixels = await surface.makeImageSnapshot().readPixels(0, 0, {
		width: 1,
		height: 1,
		colorType: ColorType.RGBA_8888,
		alphaType: AlphaType.Unpremul,
	});
	assert.ok(pixels);
	return [...pixels];
}

test("a covered canvas shows nothing of its picture, and reports once it does", async () => {
	Object.assign(global, { IS_REACT_ACT_ENVIRONMENT: false });
	let frames: FrameRequestCallback[] = [];
	const runFrame = async () => {
		const due = frames;
		frames = [];
		for (const callback of due) callback(0);
		await new Promise(process.nextTick);
	};
	jest
		.spyOn(global, "requestAnimationFrame")
		.mockImplementation((callback) => frames.push(callback));
	jest
		.spyOn(worklets, "scheduleOnUI")
		.mockImplementation(((
			job: (...args: unknown[]) => void,
			...args: unknown[]
		) => job(...args)) as never);
	const onUncovered = jest.fn();
	const root = new SkiaSGRoot(Skia as never);
	const draw = (covered: boolean) =>
		root.render(
			<>
				<Fill color="red" />
				<CanvasCover
					covered={covered}
					onUncovered={covered ? undefined : onUncovered}
				/>
			</>,
		);

	await draw(true);
	const well = Skia.Color(colors.canvasWell);
	expect(await pixelOf(root)).toEqual(
		[...well].map((channel) => Math.round(channel * 255)),
	);

	await draw(false);
	expect(await pixelOf(root)).toEqual(RED);
	// Replayed and presented, but not on screen yet.
	await runFrame();
	await runFrame();
	expect(onUncovered).not.toHaveBeenCalled();
	await runFrame();
	expect(onUncovered).toHaveBeenCalledTimes(1);
});
