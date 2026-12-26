import { expect, jest, test } from "@jest/globals";
import { act, render } from "@testing-library/react-native";
import type { SkImage } from "react-native-skia";
import { canvasPhotos } from "../../render/photoCaches";
import { useDecodedImage } from "../../render/useDecodedImage";
import { HeldPreview } from "../useFullImageIds";

const mockDispose = jest.fn();
const mockFrees: (() => void)[] = [];
jest.mock("../../render/decodedImages", () => ({ decodedImages: {} }));
jest.mock("../../render/photoCaches", () => ({
	canvasPhotos: jest
		.requireActual<typeof import("../../render/imageCache")>(
			"../../render/imageCache",
		)
		.createImageCache(
			async () => ({ dispose: mockDispose }) as unknown as SkImage,
			(free) => mockFrees.push(free),
		),
}));

const renders: unknown[] = [];
const onError = () => {};
function Photo() {
	renders.push(useDecodedImage("preview", onError, canvasPhotos));
	return null;
}

async function frees() {
	await act(async () => {
		for (const free of mockFrees.splice(0)) free();
	});
}

test("the preview is there for the view that takes over, however late it mounts", async () => {
	// The app's tree lets go first, and the canvas's follows after a slow frame.
	const app = canvasPhotos.acquire("preview");
	await app.decoded;
	const canvas = await render(<HeldPreview key="held" uri="preview" />);
	app.release();
	await frees();

	await canvas.rerender(<Photo key="photo" />);
	await frees();
	expect(renders[0]).toBeDefined();
	expect(mockDispose).not.toHaveBeenCalled();

	await canvas.unmount();
	await frees();
	expect(mockDispose).toHaveBeenCalledTimes(1);
});
