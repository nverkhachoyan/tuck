import { expect, jest, test } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import type { SkImage } from "react-native-skia";
import type { ImageLayer } from "../../layers/image/image";
import type { Layer } from "../../layers/layer";
import { decodedImages } from "../../render/decodedImages";
import { useLayerFilesDecoded } from "../useLayerFilesDecoded";

const mockDecodes = new Map<
	string,
	{ resolve: (image: SkImage) => void; reject: (error: Error) => void }
>();
jest.mock("../../render/decodedImages", () => ({
	decodedImages: jest
		.requireActual<typeof import("../../render/imageCache")>(
			"../../render/imageCache",
		)
		.createImageCache(
			(uri) =>
				new Promise((resolve, reject) => {
					mockDecodes.set(uri, { resolve, reject });
				}),
		),
}));

const image = () => ({ dispose: () => {} }) as unknown as SkImage;
const uriOf = (layer: ImageLayer) => `preview-${layer.uri}`;

function layersOf(name: string) {
	return [
		{ type: "image", uri: `${name}.jpg`, mask: `${name}-cut.png` },
		{ type: "redaction", shape: "mask", mask: `${name}-redaction.png` },
		{ type: "image", uri: `${name}-hidden.jpg`, hidden: true },
	] as unknown as Layer[];
}

test("waits for the photo's preview, its cut and a redaction's mask, and not a hidden photo", async () => {
	const layers = layersOf("a");
	const { result } = await renderHook(() =>
		useLayerFilesDecoded(layers, uriOf, true),
	);
	expect([...mockDecodes.keys()]).toEqual([
		"preview-a.jpg",
		"a-cut.png",
		"a-redaction.png",
	]);
	await act(async () => mockDecodes.get("preview-a.jpg")?.resolve(image()));
	await act(async () => mockDecodes.get("a-cut.png")?.resolve(image()));
	expect(result.current).toBe(false);
	await act(async () => mockDecodes.get("a-redaction.png")?.resolve(image()));
	expect(result.current).toBe(true);
});

test("a photo whose file is missing doesn't hold the others back", async () => {
	const layers = layersOf("b");
	const { result } = await renderHook(() =>
		useLayerFilesDecoded(layers, uriOf, true),
	);
	await act(async () =>
		mockDecodes.get("preview-b.jpg")?.reject(new Error("gone")),
	);
	await act(async () => mockDecodes.get("b-cut.png")?.resolve(image()));
	await act(async () => mockDecodes.get("b-redaction.png")?.resolve(image()));
	expect(result.current).toBe(true);
});

test("is true at once when the canvas has them all", async () => {
	const layers = layersOf("c");
	const holds = ["preview-c.jpg", "c-cut.png", "c-redaction.png"].map((uri) =>
		decodedImages.acquire(uri),
	);
	for (const { resolve } of mockDecodes.values()) resolve(image());
	await Promise.all(holds.map((hold) => hold.decoded));
	const renders: boolean[] = [];
	await renderHook(() => {
		renders.push(useLayerFilesDecoded(layers, uriOf, true));
	});
	expect(renders[0]).toBe(true);
});
