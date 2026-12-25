/// <reference types="node" />
import assert from "node:assert/strict";
import { expect, jest, test } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import {
	createBlankDocument,
	type EditorDocument,
} from "../../../document/document";
import type { EditorHost } from "../../../editorHost";
import { createImageLayer } from "../../../layers/image/image";
import type { Layer } from "../../../layers/layer";
import { createRedactionBox } from "../../../layers/redaction/redaction";
import { drawSticker } from "../../../savedStickers/saveSticker";
import { useAddToStickers } from "../useAddToStickers";

jest.mock("../../../savedStickers/saveSticker", () => ({
	drawSticker: jest.fn(async () => ({})),
	saveSticker: jest.fn(async () => ({})),
}));

const canvas = createBlankDocument(1000, 1000, null);
const photo = createImageLayer(canvas, "file:///photo.png", 400, 200, true);
const redaction = {
	...createRedactionBox(
		{ x: 450, y: 480, width: 100, height: 40 },
		{ type: "blur", radius: 16 },
	),
	locked: true,
};

async function add(document: EditorDocument, selected: readonly Layer[]) {
	const importPhoto = jest.fn<EditorHost["importPhoto"]>();
	const { result } = await renderHook(() =>
		useAddToStickers(importPhoto, document),
	);
	const action = result.current(selected);
	assert.ok(action);
	await act(async () => action.onPress());
	return importPhoto;
}

test("draws a group's locked redaction rather than keeping the photo's file", async () => {
	const layers = [photo, redaction];
	const document = {
		...canvas,
		layers,
		groups: [{ id: "g", name: "Group 1", layerIds: [photo.id, redaction.id] }],
	};
	const importPhoto = await add(document, [photo]);
	expect(importPhoto).not.toHaveBeenCalled();
	expect(jest.mocked(drawSticker).mock.lastCall?.[0]).toEqual(layers);
});

test("draws a locked layer that's selected", async () => {
	const locked = { ...photo, locked: true, flipped: true };
	await add({ ...canvas, layers: [locked] }, [locked]);
	expect(jest.mocked(drawSticker).mock.lastCall?.[0]).toEqual([locked]);
});
