/// <reference types="node" />
import assert from "node:assert/strict";
import { expect, jest, test } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import { createBlankDocument } from "../document/document";
import { useLayerClipboard } from "../layerClipboard";
import { createRedactionBox } from "../layers/redaction/redaction";
import { createShapeLayer } from "../layers/shape/shape";
import { useStore } from "../store";
import type { NoticeAction } from "../tools/toolEnv";
import type { DeleteNoticeOverride } from "../useEditNotice";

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
