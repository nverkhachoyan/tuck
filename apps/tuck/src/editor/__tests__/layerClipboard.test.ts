/// <reference types="node" />
import assert from "node:assert/strict";
import { expect, jest, test } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import { createBlankDocument } from "../document/document";
import { useLayerClipboard } from "../layerClipboard";
import { createRedactionBox } from "../layers/redaction/redaction";
import { createShapeLayer } from "../layers/shape/shape";
import { useStore } from "../store";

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
	const deleteLayers = jest.fn<(ids: readonly string[]) => void>();
	const notify = jest.fn<(message: string) => void>();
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
