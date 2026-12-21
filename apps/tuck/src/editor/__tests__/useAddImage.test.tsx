import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import type { DropClientPoint } from "@/platform/usePhotoDrop";
import { usePhotoDrop } from "@/platform/usePhotoDrop";
import { showAlert } from "@/ui/overlays/showAlert";
import type { EditorHost, PickedImage } from "../editorHost";
import { type AddImageTarget, useAddImage } from "../useAddImage";

jest.mock("@/ui/overlays/showAlert");
jest.mock("@/platform/usePhotoDrop", () => ({ usePhotoDrop: jest.fn() }));

const mockedDrop = jest.mocked(usePhotoDrop);
const mockedAlert = jest.mocked(showAlert);

const photo = (uri: string): PickedImage => ({
	uri,
	width: 100,
	height: 50,
	opaque: true,
});

async function openHook(
	enabled = true,
	options?: {
		resolveDropSlot?: (point: DropClientPoint) => string | null;
	},
) {
	const host = {
		pickPhoto: jest.fn<EditorHost["pickPhoto"]>(),
		pickPhotos: jest.fn<EditorHost["pickPhotos"]>(),
		importPhoto: jest.fn<EditorHost["importPhoto"]>(),
	};
	const onImages = jest.fn<
		(
			images: PickedImage[],
			kind: "image" | "sticker",
			target?: AddImageTarget,
		) => Promise<void>
	>(async () => {});
	const onReplaceImage = jest.fn<
		(layerId: string, image: PickedImage) => Promise<void>
	>(async () => {});
	const { result } = await renderHook(() =>
		useAddImage({
			host,
			enabled,
			maxShortSide: 100,
			resolveDropSlot: options?.resolveDropSlot,
			onImages,
			onReplaceImage,
		}),
	);
	const dropOptions = () =>
		mockedDrop.mock.calls.at(-1)?.[0] as Parameters<typeof usePhotoDrop>[0];
	return { result, host, onImages, onReplaceImage, dropOptions };
}

beforeEach(() => {
	mockedDrop.mockReset();
	mockedDrop.mockReturnValue({ dragging: false });
	mockedAlert.mockClear();
});

describe("useAddImage", () => {
	test("picks several photos and hands them over in one batch", async () => {
		const { result, host, onImages, dropOptions } = await openHook();
		const a = photo("file:///a.jpg");
		const b = photo("file:///b.jpg");
		host.pickPhotos.mockResolvedValue({ status: "picked", photos: [a, b] });

		await act(async () => {
			result.current.pick();
			await Promise.resolve();
		});

		expect(host.pickPhotos).toHaveBeenCalledWith({ maxShortSide: 100 });
		expect(onImages.mock.calls).toEqual([[[a, b], "image"]]);
		expect(mockedAlert).not.toHaveBeenCalled();
		expect(dropOptions().enabled).toBe(true);
		expect(result.current.busy).toBe(false);
	});

	test("alerts once per failed picked photo and still adds the rest", async () => {
		const { result, host, onImages } = await openHook();
		const a = photo("file:///a.jpg");
		host.pickPhotos.mockResolvedValue({
			status: "picked",
			photos: [a],
			failed: [new Error("bad a"), new Error("bad b")],
		});

		await act(async () => {
			result.current.pick();
			await Promise.resolve();
		});

		expect(mockedAlert.mock.calls).toEqual([
			["Couldn't add photo", "bad a"],
			["Couldn't add photo", "bad b"],
		]);
		expect(onImages.mock.calls).toEqual([[[a], "image"]]);
	});

	test("a canceled pick adds nothing", async () => {
		const { result, host, onImages } = await openHook();
		host.pickPhotos.mockResolvedValue({ status: "canceled" });

		await act(async () => {
			result.current.pick();
			await Promise.resolve();
		});

		expect(onImages).not.toHaveBeenCalled();
		expect(mockedAlert).not.toHaveBeenCalled();
		expect(result.current.busy).toBe(false);
	});

	test("shows an alert when picking or adding fails", async () => {
		const { result, host, onImages } = await openHook();
		host.pickPhotos.mockRejectedValueOnce(new Error("picker broke"));
		await act(async () => {
			result.current.pick();
			await Promise.resolve();
		});
		expect(mockedAlert.mock.calls).toEqual([
			["Couldn't add photo", "picker broke"],
		]);

		host.pickPhotos.mockResolvedValue({
			status: "picked",
			photos: [photo("file:///a.jpg")],
		});
		onImages.mockRejectedValueOnce(new Error("storage broke"));
		await act(async () => {
			result.current.pick();
			await Promise.resolve();
		});
		expect(mockedAlert.mock.calls.at(-1)).toEqual([
			"Couldn't add photo",
			"storage broke",
		]);
		expect(result.current.busy).toBe(false);
	});

	test("ignores a second pick while one is busy", async () => {
		const { result, host, onImages } = await openHook();
		let finish: (
			result: Awaited<ReturnType<EditorHost["pickPhotos"]>>,
		) => void = () => {};
		host.pickPhotos.mockReturnValueOnce(
			new Promise((resolve) => {
				finish = resolve;
			}),
		);

		await act(async () => {
			result.current.pick();
			result.current.pick();
			await Promise.resolve();
		});
		expect(host.pickPhotos).toHaveBeenCalledTimes(1);
		expect(result.current.busy).toBe(true);

		await act(async () => {
			finish({ status: "picked", photos: [photo("file:///a.jpg")] });
			await Promise.resolve();
		});
		expect(result.current.busy).toBe(false);
		expect(onImages).toHaveBeenCalledTimes(1);
	});

	test("imports dropped photos sequentially and adds them together", async () => {
		const { result, host, onImages, dropOptions } = await openHook();
		let active = 0;
		let maxActive = 0;
		host.importPhoto.mockImplementation(async (uri) => {
			active++;
			maxActive = Math.max(maxActive, active);
			try {
				await Promise.resolve();
				return photo(`stored:${uri}`);
			} finally {
				active--;
			}
		});

		await act(async () => {
			await dropOptions().onPhotos?.(["blob:1", "blob:2", "blob:3"]);
		});

		expect(maxActive).toBe(1);
		expect(host.importPhoto.mock.calls).toEqual([
			["blob:1", { maxShortSide: 100 }],
			["blob:2", { maxShortSide: 100 }],
			["blob:3", { maxShortSide: 100 }],
		]);
		expect(onImages.mock.calls).toEqual([
			[
				[
					photo("stored:blob:1"),
					photo("stored:blob:2"),
					photo("stored:blob:3"),
				],
				"image",
			],
		]);
		expect(result.current.busy).toBe(false);
	});

	test("skips a failed dropped photo with an alert and adds the rest", async () => {
		const { host, onImages, dropOptions } = await openHook();
		host.importPhoto
			.mockResolvedValueOnce(photo("stored:1"))
			.mockRejectedValueOnce(new Error("couldn't read"))
			.mockResolvedValueOnce(photo("stored:3"));

		await act(async () => {
			await dropOptions().onPhotos?.(["blob:1", "blob:2", "blob:3"]);
		});

		expect(mockedAlert.mock.calls).toEqual([
			["Couldn't add photo", "couldn't read"],
		]);
		expect(onImages.mock.calls).toEqual([
			[[photo("stored:1"), photo("stored:3")], "image"],
		]);
	});

	test("adds nothing when every dropped photo fails", async () => {
		const { result, host, onImages, dropOptions } = await openHook();
		host.importPhoto.mockRejectedValue(new Error("nope"));

		await act(async () => {
			await dropOptions().onPhotos?.(["blob:1", "blob:2"]);
		});

		expect(mockedAlert).toHaveBeenCalledTimes(2);
		expect(onImages).not.toHaveBeenCalled();
		expect(result.current.busy).toBe(false);
	});

	test("addLayerImage adds one sticker through the same guard", async () => {
		const { result, onImages } = await openHook();
		const sticker = photo("file:///sticker.png");
		await act(async () => {
			await result.current.addLayerImage(async () => sticker, "sticker");
		});
		expect(onImages.mock.calls).toEqual([[[sticker], "sticker"]]);

		await act(async () => {
			await result.current.addLayerImage(async () => null, "sticker");
		});
		expect(onImages).toHaveBeenCalledTimes(1);

		await act(async () => {
			await result.current.addLayerImage(async () => {
				throw new Error("no load");
			}, "sticker");
		});
		expect(mockedAlert.mock.calls).toEqual([
			["Couldn't add sticker", "no load"],
		]);
	});

	test("passes dragging through from usePhotoDrop", async () => {
		mockedDrop.mockReturnValue({ dragging: true });
		const { result } = await openHook(false);
		expect(result.current.dragging).toBe(true);
		expect(mockedDrop.mock.calls.at(-1)?.[0].enabled).toBe(false);
	});

	test("routes slot-targeted pick, slot drop, and single-photo replace", async () => {
		const resolveDropSlot = jest.fn((point: DropClientPoint) =>
			point.clientX > 100 ? "slot-2" : null,
		);
		const { result, host, onImages, onReplaceImage, dropOptions } =
			await openHook(true, { resolveDropSlot });
		const a = photo("file:///a.jpg");
		const b = photo("file:///b.jpg");

		host.pickPhotos.mockResolvedValueOnce({ status: "picked", photos: [a, b] });
		await act(async () => {
			result.current.pick({ slotId: "slot-1" });
			await Promise.resolve();
		});
		expect(onImages.mock.calls.at(-1)).toEqual([
			[a, b],
			"image",
			{ slotId: "slot-1" },
		]);

		host.importPhoto.mockResolvedValueOnce(a);
		await act(async () => {
			await dropOptions().onPhotos?.(["blob:1"], { clientX: 200, clientY: 50 });
		});
		expect(resolveDropSlot).toHaveBeenCalledWith({ clientX: 200, clientY: 50 });
		expect(onImages.mock.calls.at(-1)).toEqual([
			[a],
			"image",
			{ slotId: "slot-2" },
		]);

		host.importPhoto.mockResolvedValueOnce(b);
		await act(async () => {
			await dropOptions().onPhotos?.(["blob:2"], { clientX: 20, clientY: 50 });
		});
		expect(onImages.mock.calls.at(-1)).toEqual([[b], "image"]);

		host.pickPhoto.mockResolvedValueOnce({ status: "picked", photo: b });
		await act(async () => {
			result.current.replace("img-1");
			await Promise.resolve();
		});
		expect(host.pickPhoto).toHaveBeenCalledWith({ maxShortSide: 100 });
		expect(onReplaceImage.mock.calls).toEqual([["img-1", b]]);
	});
});
