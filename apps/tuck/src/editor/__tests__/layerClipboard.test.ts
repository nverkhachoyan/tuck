/// <reference types="node" />
import assert from "node:assert/strict";
import { afterEach, expect, jest, test } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import {
	copyToTemporaryFile,
	deleteTemporaryFile,
} from "@/platform/temporaryFile";
import { createBlankDocument } from "../document/document";
import { clearLayerClipboard, useLayerClipboard } from "../layerClipboard";
import { createImageLayer } from "../layers/image/image";
import { createRedactionBox } from "../layers/redaction/redaction";
import { createShapeLayer } from "../layers/shape/shape";
import { useStore } from "../store";
import type { NoticeAction } from "../tools/toolEnv";
import type { DeleteNoticeOverride } from "../useEditNotice";

let mockTempFileSeq = 0;

jest.mock("@/platform/temporaryFile", () => ({
	copyToTemporaryFile: jest.fn(async (uri: string) => {
		mockTempFileSeq += 1;
		return `tmp://copy-${mockTempFileSeq}:${uri}`;
	}),
	deleteTemporaryFile: jest.fn(),
}));

const mockCopyToTemporaryFile = jest.mocked(copyToTemporaryFile);
const mockDeleteTemporaryFile = jest.mocked(deleteTemporaryFile);

afterEach(() => {
	clearLayerClipboard();
	mockCopyToTemporaryFile.mockReset();
	mockCopyToTemporaryFile.mockImplementation(async (uri: string) => {
		mockTempFileSeq += 1;
		return `tmp://copy-${mockTempFileSeq}:${uri}`;
	});
	mockDeleteTemporaryFile.mockReset();
});

test("cutting a group with a locked redaction copies it and leaves the original", async () => {
	const shape = createShapeLayer(
		"rectangle",
		{ x: 300, y: 300, width: 200, height: 100, rotation: 0 },
		{ color: "#FF3B30", strokeWidth: 4 },
	);
	const redaction = {
		...createRedactionBox(
			{ x: 280, y: 280, width: 40, height: 40 },
			{ type: "blur", radius: 16 },
		),
		locked: true,
	};
	useStore.setState({
		document: {
			...createBlankDocument(1000, 1000, null),
			layers: [shape, redaction],
			groups: [
				{ id: "g", name: "Group 1", layerIds: [shape.id, redaction.id] },
			],
		},
		selectedLayerIds: [shape.id],
	});
	const deleteLayers =
		jest.fn<
			(ids: readonly string[], override?: DeleteNoticeOverride) => void
		>();
	const notify = jest.fn<(message: string, action?: NoticeAction) => void>();
	const { result } = await renderHook(() =>
		useLayerClipboard({ addImage: jest.fn(), notify, deleteLayers } as never),
	);
	await act(async () => result.current.copy());
	expect(notify.mock.calls).toEqual([["2 layers copied"]]);

	await act(async () => result.current.cut());
	expect(deleteLayers.mock.calls).toEqual([[[shape.id]]]);

	await act(async () => result.current.paste?.());
	const { document, selectedLayerIds } = useStore.getState();
	assert.equal(document?.layers.length, 4);
	assert.equal(selectedLayerIds.length, 2);
	assert.deepEqual(document?.groups?.[1].layerIds, selectedLayerIds);
});

test("copying a layer under overlapping redactions notifies with Include and pluralizes", async () => {
	const shape = createShapeLayer(
		"rectangle",
		{ x: 300, y: 300, width: 200, height: 100, rotation: 0 },
		{ color: "#FF3B30", strokeWidth: 4 },
	);
	const first = createRedactionBox(
		{ x: 260, y: 280, width: 40, height: 40 },
		{ type: "blur", radius: 16 },
	);
	const second = {
		...createRedactionBox(
			{ x: 320, y: 280, width: 40, height: 40 },
			{ type: "solid", color: "#000000" },
		),
		locked: true,
	};
	const start = {
		...createBlankDocument(1000, 1000, null),
		layers: [shape, first, second],
	};
	useStore.getState().actions.openDocument(start, "proj-1");
	useStore.getState().actions.selectLayer(shape.id);

	const deleteLayers =
		jest.fn<
			(ids: readonly string[], override?: DeleteNoticeOverride) => void
		>();
	const notify = jest.fn<(message: string, action?: NoticeAction) => void>();
	const { result } = await renderHook(() =>
		useLayerClipboard({ addImage: jest.fn(), notify, deleteLayers } as never),
	);

	await act(async () => result.current.copy());
	assert.equal(notify.mock.calls.length, 1);
	assert.equal(notify.mock.calls[0][0], "2 redactions left out");
	const include = notify.mock.calls[0][1];
	assert.equal(include?.label, "Include");

	// Before Include, paste only pastes the shape.
	await act(async () => result.current.paste?.());
	assert.equal(useStore.getState().document?.layers.length, 4);

	// Restore document to test Include on unchanged document.
	useStore.getState().actions.openDocument(start, "proj-1");
	useStore.getState().actions.selectLayer(shape.id);
	notify.mockClear();

	await act(async () => result.current.copy());
	const includeAgain = notify.mock.calls[0][1];
	assert.ok(includeAgain);
	await act(async () => includeAgain.onPress());
	assert.equal(notify.mock.calls[1][0], "2 redactions included");

	await act(async () => result.current.paste?.());
	const { document, selectedLayerIds } = useStore.getState();
	assert.equal(document?.layers.length, 6);
	assert.equal(selectedLayerIds.length, 3);
	const pasted = document?.layers.filter((layer) =>
		selectedLayerIds.includes(layer.id),
	);
	assert.deepEqual(
		pasted?.map((layer) => [layer.type, layer.locked]),
		[
			["shape", false],
			["redaction", false],
			["redaction", false],
		],
	);
});

test("clipboard Include is a safe no-op after document change or project switch", async () => {
	const shape = createShapeLayer(
		"rectangle",
		{ x: 300, y: 300, width: 200, height: 100, rotation: 0 },
		{ color: "#FF3B30", strokeWidth: 4 },
	);
	const cover = createRedactionBox(
		{ x: 260, y: 280, width: 40, height: 40 },
		{ type: "blur", radius: 16 },
	);
	const start = {
		...createBlankDocument(1000, 1000, null),
		layers: [shape, cover],
	};
	useStore.getState().actions.openDocument(start, "proj-a");
	useStore.getState().actions.selectLayer(shape.id);

	const notify = jest.fn<(message: string, action?: NoticeAction) => void>();
	const { result } = await renderHook(() =>
		useLayerClipboard({
			addImage: jest.fn(),
			notify,
			deleteLayers: jest.fn(),
		} as never),
	);

	await act(async () => result.current.copy());
	assert.equal(notify.mock.calls[0][0], "Redaction left out");
	const include = notify.mock.calls[0][1];
	assert.ok(include);

	// Switch project before tapping Include -> no-op.
	useStore
		.getState()
		.actions.openDocument(createBlankDocument(500, 500, null), "proj-b");
	await act(async () => include.onPress());
	assert.equal(notify.mock.calls.length, 1);

	// Paste into proj-b still has only the shape (not the stale Include).
	await act(async () => result.current.paste?.());
	assert.equal(useStore.getState().document?.layers.length, 1);
});

test("clear drops copied temporary image files (including in-flight copies) and blocks late Include", async () => {
	let resolveTempCopy: ((uri: string) => void) | null = null;
	mockCopyToTemporaryFile.mockImplementationOnce(
		() =>
			new Promise<string>((resolve) => {
				resolveTempCopy = resolve;
			}),
	);

	const canvas = { width: 1000, height: 1000 };
	const photo = {
		...createImageLayer(canvas, "proj-a://photo.png", 400, 300, true),
		locked: false,
	};
	const cover = createRedactionBox(
		{ x: 450, y: 450, width: 80, height: 80 },
		{ type: "blur", radius: 16 },
	);
	const start = {
		...createBlankDocument(1000, 1000, null),
		layers: [photo, cover],
	};
	useStore.getState().actions.openDocument(start, "proj-a");
	useStore.getState().actions.selectLayer(photo.id);

	const notify = jest.fn<(message: string, action?: NoticeAction) => void>();
	const { result } = await renderHook(() =>
		useLayerClipboard({
			addImage: jest.fn(),
			notify,
			deleteLayers: jest.fn(),
		} as never),
	);

	assert.equal(result.current.canPaste, false);
	assert.equal(result.current.copiedCount, 0);

	await act(async () => result.current.copy());
	assert.equal(result.current.canPaste, true);
	assert.equal(result.current.copiedCount, 1);
	const include = notify.mock.calls[0][1];
	assert.equal(include?.label, "Include");

	// Clear before the in-flight temporary file copy finishes.
	await act(async () => result.current.clear());
	assert.equal(result.current.canPaste, false);
	assert.equal(result.current.copiedCount, 0);
	assert.equal(result.current.paste, null);

	// Resolving the in-flight copy cleans it up immediately instead of leaking.
	assert.ok(resolveTempCopy);
	await act(async () => {
		resolveTempCopy?.("tmp://in-flight-copy.png");
		await Promise.resolve();
	});
	expect(mockDeleteTemporaryFile).toHaveBeenCalledWith(
		"tmp://in-flight-copy.png",
	);

	// A late Include press must NOT resurrect the cleared clipboard.
	await act(async () => include?.onPress());
	assert.equal(result.current.canPaste, false);
	assert.equal(result.current.paste, null);
	assert.equal(notify.mock.calls.length, 1);
});

test("cut Include is also a safe no-op after clearing the clipboard", async () => {
	const shape = createShapeLayer(
		"rectangle",
		{ x: 300, y: 300, width: 200, height: 100, rotation: 0 },
		{ color: "#FF3B30", strokeWidth: 4 },
	);
	const cover = createRedactionBox(
		{ x: 260, y: 280, width: 40, height: 40 },
		{ type: "blur", radius: 16 },
	);
	const start = {
		...createBlankDocument(1000, 1000, null),
		layers: [shape, cover],
	};
	useStore.getState().actions.openDocument(start, "proj-cut");
	useStore.getState().actions.selectLayer(shape.id);

	let capturedInclude: NoticeAction | undefined;
	const deleteLayers = jest.fn<
		(ids: readonly string[], override?: DeleteNoticeOverride) => void
	>((ids, override) => {
		capturedInclude = override?.action;
		useStore.getState().actions.deleteLayers(ids);
	});
	const notify = jest.fn<(message: string, action?: NoticeAction) => void>();
	const { result } = await renderHook(() =>
		useLayerClipboard({ addImage: jest.fn(), notify, deleteLayers } as never),
	);

	await act(async () => result.current.cut());
	assert.ok(capturedInclude);
	assert.equal(result.current.canPaste, true);

	await act(async () => result.current.clear());
	assert.equal(result.current.canPaste, false);

	await act(async () => capturedInclude?.onPress());
	assert.equal(result.current.canPaste, false);
	assert.equal(notify.mock.calls.length, 0);
});

test("pastes twice, pastes groups across projects of different sizes with image files, and undoes in one step", async () => {
	const shape = createShapeLayer(
		"rectangle",
		{ x: 1600, y: 1200, width: 200, height: 100, rotation: 0 },
		{ color: "#FF3B30", strokeWidth: 4 },
	);
	const photo = {
		...createImageLayer(
			{ width: 2000, height: 1500 },
			"proj-a://sticker.png",
			160,
			120,
			false,
		),
		locked: false,
		transform: { x: 1700, y: 1220, scaleX: 1, scaleY: 1, rotation: 0 },
	};
	const projectA = {
		...createBlankDocument(2000, 1500, null),
		layers: [shape, photo],
		groups: [{ id: "grp-1", name: "Group 1", layerIds: [shape.id, photo.id] }],
	};
	useStore.getState().actions.openDocument(projectA, "proj-a");
	useStore.getState().actions.selectLayers([shape.id, photo.id]);

	let storedSeq = 0;
	const addImage = jest.fn(async (uri: string, opaque: boolean) => {
		storedSeq += 1;
		return `proj-b://stored-${storedSeq}-${opaque ? "jpg" : "png"}?from=${uri}`;
	});
	const { result } = await renderHook(() =>
		useLayerClipboard({
			addImage,
			notify: jest.fn(),
			deleteLayers: jest.fn(),
		} as never),
	);

	await act(async () => result.current.copy());
	assert.equal(result.current.copiedCount, 2);

	// Switch to a smaller empty project B.
	const projectB = createBlankDocument(600, 400, "#FFFFFF");
	useStore.getState().actions.openDocument(projectB, "proj-b");
	assert.equal(result.current.canPaste, true);

	// First paste into empty canvas of a different size lands inside canvas.
	await act(async () => result.current.paste?.());
	const afterFirst = useStore.getState();
	assert.equal(afterFirst.document?.layers.length, 2);
	assert.equal(afterFirst.selectedLayerIds.length, 2);
	assert.equal(afterFirst.document?.groups?.length, 1);
	for (const layer of afterFirst.document?.layers ?? []) {
		assert.ok(layer.transform.x >= 0 && layer.transform.x <= 600);
		assert.ok(layer.transform.y >= 0 && layer.transform.y <= 400);
	}
	const pastedPhoto = afterFirst.document?.layers.find(
		(layer) => layer.type === "image",
	);
	assert.ok(pastedPhoto && pastedPhoto.type === "image");
	assert.ok(pastedPhoto.uri.startsWith("proj-b://stored-1-png"));

	// Paste a second time -> 4 layers, 2 groups, each with a fresh stored image.
	await act(async () => result.current.paste?.());
	assert.equal(useStore.getState().document?.layers.length, 4);
	assert.equal(useStore.getState().document?.groups?.length, 2);
	assert.equal(addImage.mock.calls.length, 2);

	// One Undo removes the entire second paste (both layers and the group).
	await act(async () => useStore.getState().actions.undo());
	assert.equal(useStore.getState().document?.layers.length, 2);
	assert.equal(useStore.getState().document?.groups?.length, 1);

	// Another Undo returns project B to empty.
	await act(async () => useStore.getState().actions.undo());
	assert.equal(useStore.getState().document?.layers.length, 0);
});
