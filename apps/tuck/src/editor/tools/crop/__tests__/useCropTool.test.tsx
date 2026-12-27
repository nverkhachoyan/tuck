import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import { GRADIENT_PRESETS } from "../../../document/background";
import {
	createDocumentFromImage,
	type EditorDocument,
} from "../../../document/document";
import { applyCanvasFrame } from "../../../document/documentEdits";
import { useStore } from "../../../store";
import { useCropTool } from "../useCropTool";

// The library's mock makes a new value on every render, which would start the
// crop over each time.
jest.mock("react-native-reanimated", () => {
	const { useState } = jest.requireActual<typeof import("react")>("react");
	return {
		...jest.requireActual<object>("react-native-reanimated/mock"),
		useSharedValue: <Value,>(initial: Value) =>
			useState(() => ({ value: initial }))[0],
	};
});

const { actions } = useStore.getState();
let projects = 0;

function current(): EditorDocument {
	const { document } = useStore.getState();
	if (!document) throw new Error("expected a document");
	return document;
}

// Framed, so there's a background and padding to keep.
const framed = {
	...applyCanvasFrame(createDocumentFromImage("photo.jpg", 800, 600, true)),
	background: GRADIENT_PRESETS[3].background,
};

async function openCrop() {
	const { result } = await renderHook(() => {
		const document = useStore((state) => state.document);
		if (!document) throw new Error("expected a document");
		return useCropTool({ document });
	});
	return result;
}

beforeEach(() => {
	actions.openDocument(framed, `project-${++projects}`);
	actions.beginToolSession();
});

describe("useCropTool", () => {
	test("Done on an untouched crop changes nothing", async () => {
		const crop = await openCrop();
		await act(() => crop.current.done());
		expect(current()).toBe(framed);
	});

	test("Done is one step that keeps the canvas's background", async () => {
		const crop = await openCrop();
		await act(() => crop.current.rotate());
		// Past the photo on both sides, which adds canvas.
		await act(() => crop.current.resize({ width: 2000 }));
		await act(() => crop.current.done());
		actions.commitToolSession();
		expect(current().width).toBe(2000);
		expect(current().background).toEqual(framed.background);
		expect(useStore.getState().past).toHaveLength(1);
	});

	test("without Done, nothing reaches the document", async () => {
		const crop = await openCrop();
		await act(() => crop.current.rotate());
		expect(crop.current.changed).toBe(true);
		actions.cancelToolSession();
		expect(current()).toBe(framed);
		expect(useStore.getState().past).toHaveLength(0);
	});

	test("refitting area preserves an in-progress crop and aspect ratio", async () => {
		const crop = await openCrop();
		await act(() =>
			crop.current.setArea({ x: 0, y: 0, width: 400, height: 800 }),
		);
		const narrowScale = crop.current.viewScale;
		expect(narrowScale).toBeGreaterThan(0);

		await act(() => crop.current.pickAspect("1:1"));
		await act(() => crop.current.rotate());
		await act(() => {
			crop.current.straightenBegin();
			crop.current.straightenChange(0.15);
			crop.current.straightenEnd();
		});
		const savedCrop = crop.current.settledCrop;
		const savedAspect = crop.current.aspect;

		// Expand area (floating inspector collapsed), then shrink back (reopened).
		await act(() =>
			crop.current.setArea({ x: 0, y: 0, width: 712, height: 800 }),
		);
		const wideScale = crop.current.viewScale;
		expect(wideScale).toBeGreaterThan(narrowScale);
		expect(crop.current.settledCrop).toEqual(savedCrop);
		expect(crop.current.crop.value).toEqual(savedCrop);
		expect(crop.current.aspect).toBe(savedAspect);

		await act(() =>
			crop.current.setArea({ x: 0, y: 0, width: 400, height: 800 }),
		);
		expect(crop.current.viewScale).toBeLessThan(wideScale);
		expect(crop.current.settledCrop).toEqual(savedCrop);
		expect(crop.current.crop.value).toEqual(savedCrop);
		expect(crop.current.aspect).toBe(savedAspect);
	});
});
