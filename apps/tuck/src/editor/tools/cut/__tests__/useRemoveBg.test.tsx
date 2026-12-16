import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import { createDocumentFromImage } from "@/editor/document/document";
import type { ImageLayer } from "@/editor/layers/image/image";
import { useStore } from "@/editor/store";
import { showAlert } from "@/ui/overlays/showAlert";
import ImageAnalysisModule from "../../../../../modules/image-analysis/src/ImageAnalysisModule";
import type { ToolEnv } from "../../toolEnv";
import { useRemoveBg } from "../useRemoveBg";

jest.mock("@/ui/overlays/showAlert");

const { subjectMask } = jest.mocked(ImageAnalysisModule);

// Subjects found are kept for the project that's open, so each test opens
// another.
let projects = 0;

async function openPhoto() {
	const document = createDocumentFromImage("file:///photo.jpg", 4, 2, true);
	useStore.getState().actions.openDocument(document, `project-${++projects}`);
	const env = {
		addImage: jest.fn<ToolEnv["addImage"]>(async (uri) => `stored:${uri}`),
		notify: jest.fn<ToolEnv["notify"]>(),
		startToolOnImage: jest.fn<ToolEnv["startToolOnImage"]>(),
	};
	const { result } = await renderHook(() => useRemoveBg(env));
	return { result, image: document.layers[0] as ImageLayer, ...env };
}

const editedImage = () =>
	useStore.getState().document?.layers[0] as ImageLayer | undefined;

beforeEach(() => {
	subjectMask.mockResolvedValue({
		uri: "subject.png",
		width: 2,
		height: 2,
	});
	jest.mocked(showAlert).mockClear();
});

describe("useRemoveBg", () => {
	test("a double press removes the background once, as one undo step", async () => {
		const { result, image, addImage, notify } = await openPhoto();

		await act(async () => {
			await Promise.all([result.current.run(image), result.current.run(image)]);
		});

		expect(editedImage()?.mask).toBe("stored:subject.png");
		expect(addImage).toHaveBeenCalledTimes(1);
		expect(useStore.getState().past).toHaveLength(1);
		expect(notify).toHaveBeenCalledTimes(1);
		expect(result.current.busy).toBe(false);
	});

	test("Refine opens Cut on the image as it is by then", async () => {
		const { result, image, notify, startToolOnImage } = await openPhoto();
		await act(() => result.current.run(image));

		notify.mock.calls[0]?.[1]?.onPress();
		expect(startToolOnImage.mock.calls).toEqual([["cut", editedImage()]]);
	});

	test("a photo with no subject is left alone", async () => {
		subjectMask.mockResolvedValue(null);
		const { result, image, notify } = await openPhoto();
		await act(() => result.current.run(image));

		expect(jest.mocked(showAlert).mock.calls[0]?.[0]).toBe("Nothing to remove");
		expect(editedImage()).toBe(image);
		expect(notify).not.toHaveBeenCalled();
	});

	test("a failure is shown, and the next press works", async () => {
		subjectMask.mockRejectedValueOnce(new Error("Out of memory"));
		const { result, image } = await openPhoto();
		await act(() => result.current.run(image));
		expect(jest.mocked(showAlert).mock.calls).toEqual([
			["Couldn't remove the background", "Out of memory"],
		]);

		await act(() => result.current.run(image));
		expect(editedImage()?.mask).toBe("stored:subject.png");
	});

	test("an image hidden while its subject is found isn't cut", async () => {
		const { result, image, notify } = await openPhoto();
		await act(async () => {
			const running = result.current.run(image);
			useStore.getState().actions.setLayerHidden(image.id, true);
			await running;
		});

		expect(editedImage()).toMatchObject({ hidden: true });
		expect(editedImage()?.mask).toBeUndefined();
		expect(notify).not.toHaveBeenCalled();
	});
});
