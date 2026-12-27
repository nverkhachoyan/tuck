import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import {
	AlphaType,
	ColorType,
	ImageFormat,
	type SkImage,
	Skia,
} from "react-native-skia";
import { createDocumentFromImage } from "@/editor/document/document";
import type { ImageLayer } from "@/editor/layers/image/image";
import { useStore } from "@/editor/store";
import { selectCanUndo } from "@/editor/store/selectors";
import ImageAnalysisModule from "../../../../../modules/image-analysis/src/ImageAnalysisModule";
import type { ToolEnv } from "../../toolEnv";
import { useCutTool } from "../useCutTool";

jest.mock("@/ui/overlays/showAlert");

const mockFiles = new Map<string, Uint8Array>();
jest.mock("@/platform/temporaryFile", () => ({
	writeTemporaryPng: (bytes: Uint8Array) => {
		const uri = `file:///cache/${mockFiles.size}.png`;
		mockFiles.set(uri, bytes);
		return uri;
	},
}));

const { subjectMask } = jest.mocked(ImageAnalysisModule);

const photo = () => createDocumentFromImage("file:///photo.jpg", 4, 2, true);

// White where the mask shows the image, black where it hides it.
async function maskFile(gray: number[], width: number): Promise<string> {
	const height = gray.length / width;
	const image = Skia.Image.MakeRaster(
		{ width, height, colorType: ColorType.Gray_8, alphaType: AlphaType.Opaque },
		Skia.Data.fromBytes(new Uint8Array(gray)),
		width,
	);
	const uri = `file:///mask-${mockFiles.size}.png`;
	mockFiles.set(uri, await (image as SkImage).encodeToBytes(ImageFormat.PNG));
	return uri;
}

async function maskPixels(uri: string | undefined): Promise<number[]> {
	const bytes = mockFiles.get(uri ?? "") as Uint8Array;
	const image = Skia.Image.MakeFromEncoded(Skia.Data.fromBytes(bytes));
	return Array.from((await image?.readPixels()) as Uint8Array);
}

const found = (uri: string) => ({ uri, width: 2, height: 2 });

const editedImage = () =>
	useStore.getState().document?.layers[0] as ImageLayer | undefined;

// Subjects found are kept for the project that's open, so each test opens
// another.
let projects = 0;

async function openCut(document = photo()) {
	const { actions } = useStore.getState();
	actions.openDocument(document, `project-${++projects}`);
	actions.beginToolSession(true);
	const env = {
		close: jest.fn<ToolEnv["close"]>(),
		notify: jest.fn<ToolEnv["notify"]>(),
		startToolOnImage: jest.fn<ToolEnv["startToolOnImage"]>(),
	};
	const hook = await renderHook(() =>
		useCutTool({
			...env,
			image: useStore((state) => state.document?.layers[0]) as ImageLayer,
			documentSize: document,
			addImage: async (uri) => uri,
		}),
	);
	await waitFor(() => expect(editedImage()?.mask).toBeDefined());
	return { ...hook, ...env };
}

beforeEach(() => {
	mockFiles.clear();
	jest
		.spyOn(Skia.Data, "fromURI")
		.mockImplementation(async (uri) =>
			Skia.Data.fromBytes(mockFiles.get(uri) as Uint8Array),
		);
});

describe("useCutTool", () => {
	test("opens an uncut photo with nothing selected, which Undo can't take back", async () => {
		const { result } = await openCut();

		expect(await maskPixels(editedImage()?.mask)).toEqual([0]);
		expect(selectCanUndo(useStore.getState())).toBe(false);
		expect(result.current.doneLabel).toBeNull();
		expect(result.current.apply.remove).toBeUndefined();

		await act(() => result.current.commit());
		expect(editedImage()?.mask).toBeUndefined();
		expect(useStore.getState().past).toHaveLength(0);
	});

	test("Keep only leaves the selection as one undo step", async () => {
		const subject = await maskFile([255, 0, 0, 0], 2);
		subjectMask.mockResolvedValue(found(subject));
		const { result, close, notify } = await openCut();

		await act(() => result.current.findAll?.());
		await waitFor(() => expect(editedImage()?.mask).toBe(subject));
		expect(result.current.doneLabel).toBe("Keep only");

		await act(() => result.current.commit());
		expect(editedImage()?.mask).toBe(subject);
		expect(useStore.getState().past).toHaveLength(1);
		expect(close).toHaveBeenCalledTimes(1);
		expect(notify.mock.calls[0]?.[0]).toBe("Kept only the selection");
	});

	test("Keep only on an untouched cutout says nothing of a heal that landed", async () => {
		const document = photo();
		const [layer] = document.layers;
		const { result, notify } = await openCut({
			...document,
			layers: [{ ...layer, mask: "file:///cut.png" } as ImageLayer],
		});
		const fill = { uri: "file:///heal.png", x: 0, y: 0, width: 1, height: 1 };
		await act(() =>
			useStore
				.getState()
				.actions.applyBackgroundFill(layer.id, fill, "file:///revealed.png"),
		);

		await act(() => result.current.commit());
		expect(editedImage()).toMatchObject({
			mask: "file:///revealed.png",
			fills: [fill],
		});
		expect(notify).not.toHaveBeenCalled();
	});

	const cutStroke = (layerId: string) => ({
		type: "cutBrush" as const,
		layerId,
		brush: { type: "eraser" as const, width: 1 },
		points: [0, 0, 1, 1],
	});

	test("a stroke that lands after Cut was dropped leaves the photo whole", async () => {
		const { result, unmount } = await openCut();
		const { finishStroke } = result.current;
		await act(() => useStore.getState().actions.cancelToolSession());
		await unmount();

		finishStroke(cutStroke(editedImage()?.id ?? ""));

		expect(editedImage()?.mask).toBeUndefined();
		expect(editedImage()?.maskStrokes).toBeUndefined();
	});

	test("a stroke that lands after Keep only still cuts", async () => {
		const subject = await maskFile([255, 0, 0, 0], 2);
		subjectMask.mockResolvedValue(found(subject));
		const { result, unmount } = await openCut();
		await act(() => result.current.findAll?.());
		await waitFor(() => expect(editedImage()?.mask).toBe(subject));
		const { finishStroke } = result.current;
		await act(() => result.current.commit());
		await unmount();

		finishStroke(cutStroke(editedImage()?.id ?? ""));

		expect(editedImage()?.maskStrokes).toHaveLength(1);
	});

	test("Remove hides what was selected and keeps the rest", async () => {
		const subject = await maskFile([255, 0, 0, 0], 2);
		subjectMask.mockResolvedValue(found(subject));
		const { result, close } = await openCut();
		await act(() => result.current.findAll?.());
		await waitFor(() => expect(result.current.apply.remove).toBeDefined());

		await act(() => result.current.apply.remove?.());
		await waitFor(() => expect(close).toHaveBeenCalledTimes(1));

		expect(await maskPixels(editedImage()?.mask)).toEqual([0, 255, 255, 255]);
		expect(useStore.getState().past).toHaveLength(1);
		await act(() => useStore.getState().actions.undo());
		expect(editedImage()?.mask).toBeUndefined();
	});

	test("Remove BG closes Cut and is one undo step", async () => {
		subjectMask.mockResolvedValue(found("file:///s.png"));
		const { result, close } = await openCut();

		await act(() => result.current.apply.removeBg?.());
		await waitFor(() => expect(close).toHaveBeenCalledTimes(1));

		expect(editedImage()?.mask).toBe("file:///s.png");
		expect(useStore.getState().past).toHaveLength(1);
	});

	test("subjects found after Cut closes change nothing", async () => {
		let finish: (mask: ReturnType<typeof found>) => void = () => {};
		subjectMask.mockReturnValue(
			new Promise((resolve) => {
				finish = resolve;
			}),
		);
		const { result, unmount } = await openCut();
		const before = editedImage()?.mask;
		await act(() => result.current.findAll?.());

		await unmount();
		await act(async () => finish(found("file:///late.png")));
		expect(editedImage()?.mask).toBe(before);
	});
});
