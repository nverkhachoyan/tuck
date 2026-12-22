import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import type { SkImage } from "react-native-skia";
import { createImageLayer } from "../../layers/image/image";
import { canvasPhotos } from "../../render/photoCaches";
import { useCroppedLayerId } from "../useFullImageIds";

jest.mock("../../render/photoCaches", () => ({
	canvasPhotos: { acquire: jest.fn() },
}));
jest.mock("../../render/decodedImages", () => ({ decodedImages: {} }));

const acquire = jest.mocked(canvasPhotos.acquire);
const held = new Set<string>();
const finish = new Map<string, () => void>();

beforeEach(() => {
	held.clear();
	acquire.mockImplementation((uri) => {
		held.add(uri);
		return {
			decoded: new Promise((resolve) =>
				finish.set(uri, () => resolve({} as SkImage)),
			),
			release: () => held.delete(uri),
		};
	});
});

describe("useCroppedLayerId", () => {
	test("waits for the full file, and holds the preview to go back to", async () => {
		const photo = createImageLayer(
			{ width: 1080, height: 1080 },
			"full",
			4000,
			3000,
			true,
		);
		const { result, rerender, unmount } = await renderHook(
			({ layer }: { layer: typeof photo | null }) =>
				useCroppedLayerId(layer, () => "preview"),
			{ initialProps: { layer: photo as typeof photo | null } },
		);
		expect(result.current).toBeUndefined();
		expect([...held].sort()).toEqual(["full", "preview"]);

		await act(async () => finish.get("preview")?.());
		expect(result.current).toBeUndefined();
		await act(async () => finish.get("full")?.());
		expect(result.current).toBe(photo.id);

		await rerender({ layer: null });
		expect(result.current).toBeUndefined();
		expect(held.size).toBe(0);
		await unmount();
	});
});
