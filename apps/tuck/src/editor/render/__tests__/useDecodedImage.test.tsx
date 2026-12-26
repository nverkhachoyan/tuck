import { expect, jest, test } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import type { SkImage } from "react-native-skia";
import type { ImageFill } from "../../layers/image/image";
import { decodedImages } from "../decodedImages";
import { createImageCache } from "../imageCache";
import { useDecodedFills, useDecodedImage } from "../useDecodedImage";

const mockDecode = async (uri: string) =>
	({ uri, dispose: () => {} }) as unknown as SkImage;
jest.mock("../decodedImages", () => ({
	decodedImages: jest
		.requireActual<typeof import("../imageCache")>("../imageCache")
		.createImageCache((uri) => mockDecode(uri)),
}));

const onError = () => {};

test("a decoded photo is there from the first render of a view that takes over", async () => {
	const disposed = jest.fn();
	const pending: (() => void)[] = [];
	const cache = createImageCache(
		async (uri) => ({ uri, dispose: disposed }) as unknown as SkImage,
		(free) => pending.push(free),
	);
	const before = await renderHook(() =>
		useDecodedImage("photo.jpg", onError, cache),
	);
	const image = before.result.current;
	expect(image).toBeDefined();

	const renders: unknown[] = [];
	const after = await renderHook(() => {
		const shown = useDecodedImage("photo.jpg", onError, cache);
		renders.push(shown);
		return shown;
	});
	await act(() => before.unmount());
	for (const free of pending.splice(0)) free();
	expect(renders[0]).toBe(image);
	expect(disposed).not.toHaveBeenCalled();

	await act(() => after.unmount());
	for (const free of pending.splice(0)) free();
	await act(async () => {});
	expect(disposed).toHaveBeenCalledTimes(1);
});

test("a photo's fills are there from the first render only once all have decoded", async () => {
	const fills = [{ uri: "a.png" }, { uri: "b.png" }] as unknown as ImageFill[];
	const first = async () => {
		const renders: unknown[] = [];
		const { unmount } = await renderHook(() => {
			const shown = useDecodedFills(fills, onError);
			renders.push(shown && [...shown.keys()]);
		});
		return { renders, unmount };
	};
	const hold = decodedImages.acquire("a.png");
	await hold.decoded;
	expect((await first()).renders[0]).toBeUndefined();
	expect((await first()).renders[0]).toEqual(["a.png", "b.png"]);
});
