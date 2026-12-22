/// <reference types="node" />
import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { ImageManipulator } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { MAX_PICKED_PHOTOS, makePreview, pickPhotos } from "../photoImport";

jest.mock("expo-clipboard", () => ({ getImageAsync: jest.fn() }));
jest.mock("expo-file-system", () => ({
	File: class {},
	Paths: { cache: "" },
}));
jest.mock("expo-image-picker", () => ({
	launchImageLibraryAsync: jest.fn(),
}));
jest.mock("expo-image-manipulator", () => ({
	ImageManipulator: { manipulate: jest.fn() },
	SaveFormat: { JPEG: "jpeg", PNG: "png" },
}));
jest.mock("react-native-skia", () => ({
	AlphaType: { Opaque: "opaque", Premul: "premul" },
	ColorType: { Alpha_8: "alpha8" },
	Skia: {
		Data: { fromURI: jest.fn(async () => ({})) },
		Image: { MakeFromEncoded: jest.fn(() => null) },
	},
}));

const launch = jest.mocked(ImagePicker.launchImageLibraryAsync);
const manipulate = jest.mocked(ImageManipulator.manipulate);

type FakeRef = {
	uri: string;
	width: number;
	height: number;
	release: jest.Mock;
	saveAsync: jest.Mock;
};

function fakeRef(uri: string, width: number, height: number): FakeRef {
	return {
		uri,
		width,
		height,
		release: jest.fn(),
		saveAsync: jest.fn(async () => ({
			uri: `encoded:${uri}:${width}x${height}`,
			width,
			height,
		})),
	};
}

function setupManipulator({
	size = { width: 400, height: 200 },
	failInitial = new Set<string>(),
	failResize = new Set<string>(),
}: {
	size?: { width: number; height: number };
	failInitial?: Set<string>;
	failResize?: Set<string>;
} = {}) {
	const refs: FakeRef[] = [];
	let active = 0;
	let maxActive = 0;
	const run = async (work: () => FakeRef) => {
		active++;
		maxActive = Math.max(maxActive, active);
		try {
			await Promise.resolve();
			return work();
		} finally {
			active--;
		}
	};
	const track = (ref: FakeRef) => {
		refs.push(ref);
		return ref;
	};
	manipulate.mockImplementation(((input: unknown) => {
		if (typeof input === "string") {
			const uri = input;
			const full = fakeRef(uri, size.width, size.height);
			return {
				renderAsync: () =>
					run(() => {
						if (failInitial.has(uri)) throw new Error(`failed ${uri}`);
						return track(full);
					}),
				resize: ({ width }: { width: number }) => ({
					renderAsync: () =>
						run(() => {
							if (failResize.has(uri)) throw new Error(`resize failed ${uri}`);
							return track(
								fakeRef(
									uri,
									width,
									Math.round((full.height * width) / full.width),
								),
							);
						}),
				}),
			};
		}
		const full = input as FakeRef;
		return {
			renderAsync: async () => full,
			resize: ({ width }: { width: number }) => ({
				renderAsync: () =>
					run(() => {
						if (failResize.has(full.uri))
							throw new Error(`resize failed ${full.uri}`);
						return track(
							fakeRef(
								full.uri,
								width,
								Math.round((full.height * width) / full.width),
							),
						);
					}),
			}),
		};
	}) as never);
	return {
		refs,
		maxActive: () => maxActive,
	};
}

function picked(uris: string[]) {
	return {
		canceled: false,
		assets: uris.map((uri) => ({ uri })),
	} as never;
}

beforeEach(() => {
	launch.mockReset();
	manipulate.mockReset();
});

describe("pickPhotos", () => {
	test("opens a multi-select picker ordered and capped at MAX_PICKED_PHOTOS", async () => {
		const { refs } = setupManipulator();
		launch.mockResolvedValue(picked(["file:///a.jpg", "file:///b.jpg"]));

		const result = await pickPhotos({ maxShortSide: 100 });

		expect(launch.mock.calls).toEqual([
			[
				{
					mediaTypes: ["images"],
					quality: 1,
					allowsMultipleSelection: true,
					selectionLimit: MAX_PICKED_PHOTOS,
					orderedSelection: true,
				},
			],
		]);
		expect(result).toEqual({
			status: "picked",
			photos: [
				{
					uri: "encoded:file:///a.jpg:200x100",
					width: 200,
					height: 100,
					opaque: true,
				},
				{
					uri: "encoded:file:///b.jpg:200x100",
					width: 200,
					height: 100,
					opaque: true,
				},
			],
		});
		for (const ref of refs) expect(ref.release).toHaveBeenCalledTimes(1);
	});

	test("re-encodes photos one at a time in pick order", async () => {
		const { maxActive } = setupManipulator();
		const uris = ["file:///1.jpg", "file:///2.jpg", "file:///3.jpg"];
		launch.mockResolvedValue(picked(uris));

		const result = await pickPhotos({ maxShortSide: 100 });

		expect(maxActive()).toBe(1);
		expect(
			result.status === "picked" && result.photos.map((p) => p.uri),
		).toEqual(uris.map((uri) => `encoded:${uri}:200x100`));
	});

	test("skips a failing photo and still returns the rest", async () => {
		const { refs } = setupManipulator({
			failInitial: new Set(["file:///2.jpg"]),
		});
		launch.mockResolvedValue(
			picked(["file:///1.jpg", "file:///2.jpg", "file:///3.jpg"]),
		);

		const result = await pickPhotos();

		expect(result.status).toBe("picked");
		if (result.status !== "picked") return;
		expect(result.photos.map((p) => p.uri)).toEqual([
			"encoded:file:///1.jpg:400x200",
			"encoded:file:///3.jpg:400x200",
		]);
		expect(result.failed).toEqual([new Error("failed file:///2.jpg")]);
		for (const ref of refs) expect(ref.release).toHaveBeenCalledTimes(1);
	});

	test("releases the full image when resizing throws", async () => {
		const { refs } = setupManipulator({
			failResize: new Set(["file:///a.jpg"]),
		});
		launch.mockResolvedValue(picked(["file:///a.jpg"]));

		const result = await pickPhotos({ maxShortSide: 100 });

		expect(result).toEqual({
			status: "picked",
			photos: [],
			failed: [new Error("resize failed file:///a.jpg")],
		});
		expect(refs).toHaveLength(1);
		expect(refs[0]?.release).toHaveBeenCalledTimes(1);
	});

	test("caps assets at MAX_PICKED_PHOTOS when the platform ignores selectionLimit", async () => {
		setupManipulator();
		const uris = Array.from({ length: 15 }, (_, i) => `file:///${i}.jpg`);
		launch.mockResolvedValue(picked(uris));

		const result = await pickPhotos();

		expect(result.status).toBe("picked");
		if (result.status !== "picked") return;
		expect(result.photos).toHaveLength(12);
		expect(result.photos[0]?.uri).toBe("encoded:file:///0.jpg:400x200");
		expect(result.photos.at(-1)?.uri).toBe("encoded:file:///11.jpg:400x200");
		expect(
			uris
				.slice(12)
				.map((uri) => manipulate.mock.calls.some(([arg]) => arg === uri)),
		).toEqual([false, false, false]);
	});

	test("returns canceled when the picker is dismissed or picks nothing", async () => {
		setupManipulator();
		launch.mockResolvedValueOnce({ canceled: true, assets: [] } as never);
		expect(await pickPhotos()).toEqual({ status: "canceled" });

		launch.mockResolvedValueOnce({ canceled: false, assets: [] } as never);
		expect(await pickPhotos()).toEqual({ status: "canceled" });
	});
});

describe("previews", () => {
	test("a photo picked from the library comes with a 1280 px preview", async () => {
		const { refs } = setupManipulator({ size: { width: 2160, height: 1620 } });
		launch.mockResolvedValue(picked(["file:///a.jpg"]));

		expect(await pickPhotos()).toEqual({
			status: "picked",
			photos: [
				{
					uri: "encoded:file:///a.jpg:2160x1620",
					width: 2160,
					height: 1620,
					opaque: true,
					preview: "encoded:file:///a.jpg:1280x960",
				},
			],
		});
		for (const ref of refs) expect(ref.release).toHaveBeenCalledTimes(1);
	});

	test("makePreview makes the same one, and none for a photo that small", async () => {
		const size = { width: 2160, height: 1620 };
		setupManipulator({ size });
		expect(await makePreview("file:///a.jpg", size, true)).toBe(
			"encoded:file:///a.jpg:1280x960",
		);
		expect(
			await makePreview("file:///b.jpg", { width: 1280, height: 960 }, true),
		).toBeNull();
	});
});
