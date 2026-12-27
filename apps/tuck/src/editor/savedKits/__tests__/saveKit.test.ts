/// <reference types="node" />
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, jest, test } from "@jest/globals";
import type { SkImage } from "react-native-skia";
import {
	copyToTemporaryFile,
	deleteTemporaryFile,
} from "@/platform/temporaryFile";
import {
	createBlankDocument,
	type EditorDocument,
} from "../../document/document";
import type { EditorHost } from "../../editorHost";
import { createImageLayer, type ImageLayer } from "../../layers/image/image";
import type { Layer } from "../../layers/layer";
import {
	createRedactionBox,
	type RedactionMask,
	THUMBNAIL_DRAWING_VERSION,
} from "../../layers/redaction/redaction";
import { defaultLayerBox } from "../../layers/shape/connectorBindings";
import { createShapeLayer } from "../../layers/shape/shape";
import { renderLayers } from "../../render/renderDocument";
import {
	addKit,
	copyKitAssetsToTemp,
	loadKitPayload,
	markKitUsed,
} from "../kitStorage";
import type { SavedKit, SavedKitPayload } from "../savedKits";
import { insertSavedKit, onKitSaved, saveKitFromSelection } from "../saveKit";

jest.mock("../kitStorage", () => ({
	addKit: jest.fn(),
	copyKitAssetsToTemp: jest.fn(),
	loadKitPayload: jest.fn(),
	markKitUsed: jest.fn(),
}));
jest.mock("@/platform/temporaryFile", () => ({
	copyToTemporaryFile: jest.fn(),
	deleteTemporaryFile: jest.fn(),
}));
jest.mock("../../render/renderDocument", () => ({
	renderLayers: jest.fn(),
}));
jest.mock("react-native-skia", () => ({
	ImageFormat: { PNG: "png" },
}));

const copyTemp = jest.mocked(copyToTemporaryFile);
const deleteTemp = jest.mocked(deleteTemporaryFile);
const renderMock = jest.mocked(renderLayers);
const addKitMock = jest.mocked(addKit);
const copyAssetsMock = jest.mocked(copyKitAssetsToTemp);
const loadPayloadMock = jest.mocked(loadKitPayload);
const markUsedMock = jest.mocked(markKitUsed);

let listener = jest.fn<(kit: SavedKit) => void>();
let unsubscribe = () => {};

function boxLayer(x = 100, y = 100) {
	return createShapeLayer(
		"rectangle",
		{ x, y, rotation: 0, width: 100, height: 60 },
		{ color: "#FF3B30", strokeWidth: 8 },
	);
}

function docWith(...layers: Layer[]): EditorDocument {
	return { ...createBlankDocument(1000, 800, "#ffffff"), layers };
}

function imageWithAssets(): ImageLayer {
	return {
		...createImageLayer(
			{ width: 1000, height: 800 },
			"file:///photo.jpg",
			200,
			120,
			true,
		),
		transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
		mask: "file:///mask.png",
	};
}

function renderedImage(encode: () => Promise<string> = async () => "AAAA") {
	const dispose = jest.fn();
	const encodeToBase64 = jest.fn(encode);
	return {
		dispose,
		encodeToBase64,
		image: { encodeToBase64, dispose } as unknown as SkImage,
	};
}

function savedKit(overrides: Partial<SavedKit> = {}): SavedKit {
	return {
		id: "kit-1",
		name: "Kit",
		width: 100,
		height: 50,
		layerCount: 2,
		usedAt: 1,
		...overrides,
	};
}

beforeEach(() => {
	jest.clearAllMocks();
	copyTemp.mockImplementation(async (uri) => `temp:${uri}`);
	deleteTemp.mockImplementation(() => {});
	addKitMock.mockImplementation(async () => {});
	copyAssetsMock.mockImplementation(async () => new Map());
	loadPayloadMock.mockImplementation(async () => {
		throw new Error("unexpected load");
	});
	markUsedMock.mockImplementation(async () => {});
	renderMock.mockImplementation(async () => renderedImage().image);
	listener = jest.fn<(kit: SavedKit) => void>();
	unsubscribe = onKitSaved(listener);
});

afterEach(() => {
	unsubscribe();
});

describe("saveKitFromSelection", () => {
	test("rejects empty and locked-only selections without side effects", async () => {
		const unlocked = boxLayer();
		const locked = { ...boxLayer(300), locked: true };
		const document = docWith(unlocked, locked);

		await assert.rejects(
			() => saveKitFromSelection(document, [], defaultLayerBox),
			/Nothing is selected\./,
		);
		await assert.rejects(
			() => saveKitFromSelection(document, [locked.id], defaultLayerBox),
			/Nothing is selected\./,
		);

		assert.equal(copyTemp.mock.calls.length, 0);
		assert.equal(addKitMock.mock.calls.length, 0);
		assert.equal(listener.mock.calls.length, 0);
	});

	test("deletes the first temp file when the second copy fails", async () => {
		const image = imageWithAssets();
		const document = docWith(image);
		copyTemp.mockImplementationOnce(async () => "temp-1");
		copyTemp.mockImplementationOnce(async () => {
			throw new Error("copy failed");
		});

		await assert.rejects(
			() => saveKitFromSelection(document, [image.id], defaultLayerBox),
			/copy failed/,
		);

		assert.equal(deleteTemp.mock.calls.length, 1);
		assert.equal(deleteTemp.mock.calls[0][0], "temp-1");
		assert.equal(addKitMock.mock.calls.length, 0);
		assert.equal(listener.mock.calls.length, 0);
	});

	test("deletes all temp files and does not notify when addKit rejects", async () => {
		const image = imageWithAssets();
		const document = docWith(image);
		addKitMock.mockImplementation(async () => {
			throw new Error("save failed");
		});

		await assert.rejects(
			() => saveKitFromSelection(document, [image.id], defaultLayerBox),
			/save failed/,
		);

		assert.equal(deleteTemp.mock.calls.length, 2);
		assert.equal(deleteTemp.mock.calls[0][0], "temp:file:///photo.jpg");
		assert.equal(deleteTemp.mock.calls[1][0], "temp:file:///mask.png");
		assert.equal(listener.mock.calls.length, 0);
	});

	test("saves and pictures a group's locked redaction, unlocked", async () => {
		const image = imageWithAssets();
		const redaction = {
			...createRedactionBox(
				{ x: 0, y: 0, width: 50, height: 20 },
				{ type: "blur", radius: 16 },
			),
			locked: true,
		};
		const document = {
			...docWith(image, redaction),
			groups: [
				{ id: "g", name: "ID card", layerIds: [image.id, redaction.id] },
			],
		};

		const kit = await saveKitFromSelection(
			document,
			[image.id],
			defaultLayerBox,
		);

		assert.equal(kit.name, "ID card");
		assert.equal(kit.layerCount, 2);
		assert.deepEqual(
			renderMock.mock.calls[0][0].map((layer) => layer.id),
			[image.id, redaction.id],
		);
		const payload = addKitMock.mock.calls[0][1];
		assert.deepEqual(
			payload.layers.map((layer) => [layer.id, layer.locked]),
			[
				[image.id, false],
				[redaction.id, false],
			],
		);
		assert.deepEqual(payload.groups[0].layerIds, [image.id, redaction.id]);
	});

	test("automatically includes overlapping visible redactions outside any group, unlocked, and skips hidden or non-overlapping ones", async () => {
		const image = imageWithAssets();
		const unlockedOver = createRedactionBox(
			{ x: -30, y: -20, width: 60, height: 40 },
			{ type: "blur", radius: 16 },
		);
		const lockedOver = {
			...createRedactionBox(
				{ x: 10, y: -10, width: 50, height: 30 },
				{ type: "pixelate", size: 12 },
			),
			locked: true,
		};
		const hiddenOver = {
			...createRedactionBox(
				{ x: -10, y: -10, width: 40, height: 40 },
				{ type: "solid", color: "#000000" },
			),
			hidden: true,
		};
		const farAway = createRedactionBox(
			{ x: 500, y: 500, width: 50, height: 50 },
			{ type: "solid", color: "#000000" },
		);
		const document = docWith(
			image,
			unlockedOver,
			hiddenOver,
			lockedOver,
			farAway,
		);

		const kit = await saveKitFromSelection(
			document,
			[image.id],
			defaultLayerBox,
		);

		assert.equal(kit.layerCount, 3);
		assert.deepEqual(
			renderMock.mock.calls[0][0].map((layer) => layer.id),
			[image.id, unlockedOver.id, lockedOver.id],
		);
		const payload = addKitMock.mock.calls[0][1];
		assert.deepEqual(
			payload.layers.map((layer) => [layer.id, layer.locked]),
			[
				[image.id, false],
				[unlockedOver.id, false],
				[lockedOver.id, false],
			],
		);
	});

	test("notifies subscribers once until unsubscribed", async () => {
		const firstLayer = boxLayer();
		const firstDocument = docWith(firstLayer);
		const kit = await saveKitFromSelection(
			firstDocument,
			[firstLayer.id],
			defaultLayerBox,
		);

		assert.equal(listener.mock.calls.length, 1);
		assert.equal(listener.mock.calls[0][0], kit);
		assert.equal(kit.layerCount, 1);

		unsubscribe();
		const secondLayer = boxLayer(300);
		const secondDocument = docWith(secondLayer);
		await saveKitFromSelection(
			secondDocument,
			[secondLayer.id],
			defaultLayerBox,
		);
		assert.equal(listener.mock.calls.length, 1);
	});
});

describe("saveKitFromSelection thumbnails", () => {
	test("skips rendering when all selected layers are hidden", async () => {
		const first = { ...boxLayer(100), hidden: true };
		const second = { ...boxLayer(200), hidden: true };
		const document = docWith(first, second);

		const kit = await saveKitFromSelection(
			document,
			[first.id, second.id],
			defaultLayerBox,
		);

		assert.equal(renderMock.mock.calls.length, 0);
		assert.equal(kit.thumbnail, undefined);
		assert.equal("thumbnail" in kit, false);
		assert.equal("drawingVersion" in kit, false);
		assert.equal(kit.layerCount, 2);
	});

	test("renders only visible layers while counting hidden ones", async () => {
		const visible = boxLayer(100);
		const hidden = { ...boxLayer(200), hidden: true };
		const document = docWith(visible, hidden);

		const kit = await saveKitFromSelection(
			document,
			[visible.id, hidden.id],
			defaultLayerBox,
		);

		assert.equal(renderMock.mock.calls.length, 1);
		assert.deepEqual(
			renderMock.mock.calls[0][0].map((layer) => layer.id),
			[visible.id],
		);
		assert.equal(kit.layerCount, 2);
		assert.equal(kit.thumbnail, "data:image/png;base64,AAAA");
		assert.equal(kit.drawingVersion, THUMBNAIL_DRAWING_VERSION);
	});

	test("disposes the rendered image when encoding thumbnail fails", async () => {
		const rendered = renderedImage(async () => {
			throw new Error("encode failed");
		});
		renderMock.mockImplementation(async () => rendered.image);
		const layer = boxLayer();
		const document = docWith(layer);

		await assert.rejects(
			() => saveKitFromSelection(document, [layer.id], defaultLayerBox),
			/encode failed/,
		);

		assert.equal(rendered.encodeToBase64.mock.calls.length, 1);
		assert.equal(rendered.dispose.mock.calls.length, 1);
		assert.equal(addKitMock.mock.calls.length, 0);
		assert.equal(listener.mock.calls.length, 0);
	});
});

describe("insertSavedKit", () => {
	test("deletes only un-imported temp URIs when addImage rejects", async () => {
		const payload: SavedKitPayload = {
			version: 1,
			layers: [
				{
					...createImageLayer(
						{ width: 1000, height: 800 },
						"asset-0.jpg",
						200,
						100,
						true,
					),
					mask: "asset-1.png",
				},
			],
			groups: [],
			assets: [
				{ file: "asset-0.jpg", opaque: true },
				{ file: "asset-1.png", opaque: false },
			],
		};
		loadPayloadMock.mockResolvedValue(payload);
		copyAssetsMock.mockResolvedValue(
			new Map([
				["asset-0.jpg", "temp-0"],
				["asset-1.png", "temp-1"],
			]),
		);
		let attempt = 0;
		const addImage = jest.fn<EditorHost["addImage"]>(async (uri) => {
			attempt += 1;
			if (attempt === 2) throw new Error("import failed");
			return `stored:${uri}`;
		});

		await assert.rejects(
			() =>
				insertSavedKit(savedKit(), addImage, {
					x: 0,
					y: 0,
					width: 400,
					height: 300,
				}),
			/import failed/,
		);

		assert.equal(addImage.mock.calls.length, 2);
		assert.equal(deleteTemp.mock.calls.length, 1);
		assert.equal(deleteTemp.mock.calls[0][0], "temp-1");
		assert.equal(markUsedMock.mock.calls.length, 0);
	});

	test("remaps image and redaction assets, fits to the area, and marks the kit used", async () => {
		const image: ImageLayer = {
			...createImageLayer(
				{ width: 1000, height: 800 },
				"asset-0.jpg",
				200,
				100,
				true,
			),
			transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
			mask: "asset-1.png",
			fills: [
				{
					uri: "asset-2.png",
					x: 0,
					y: 0,
					width: 20,
					height: 10,
				},
			],
		};
		const redaction: RedactionMask = {
			type: "redaction",
			id: "redaction-1",
			shape: "mask",
			mask: "asset-3.png",
			width: 80,
			height: 40,
			effect: { type: "blur", radius: 8 },
			transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
			hidden: false,
			locked: false,
		};
		const payload: SavedKitPayload = {
			version: 1,
			layers: [image, redaction],
			groups: [],
			assets: [
				{ file: "asset-0.jpg", opaque: true },
				{ file: "asset-1.png", opaque: false },
				{ file: "asset-2.png", opaque: false },
				{ file: "asset-3.png", opaque: false },
			],
		};
		loadPayloadMock.mockResolvedValue(payload);
		copyAssetsMock.mockResolvedValue(
			new Map([
				["asset-0.jpg", "temp-0"],
				["asset-1.png", "temp-1"],
				["asset-2.png", "temp-2"],
				["asset-3.png", "temp-3"],
			]),
		);
		const addImage = jest.fn<EditorHost["addImage"]>(
			async (uri) => `stored:${uri}`,
		);
		const kit = savedKit();

		const fitted = await insertSavedKit(kit, addImage, {
			x: 100,
			y: 50,
			width: 200,
			height: 100,
		});

		assert.equal(loadPayloadMock.mock.calls.length, 1);
		assert.equal(loadPayloadMock.mock.calls[0][0], "kit-1");
		assert.equal(copyAssetsMock.mock.calls.length, 1);
		assert.equal(copyAssetsMock.mock.calls[0][0], "kit-1");
		assert.deepEqual(copyAssetsMock.mock.calls[0][1], payload.assets);
		assert.equal(addImage.mock.calls.length, 4);
		const addImageCalls: [string, boolean][] = [];
		for (const call of addImage.mock.calls) {
			addImageCalls.push([call[0], call[1]]);
		}
		assert.deepEqual(addImageCalls, [
			["temp-0", true],
			["temp-1", false],
			["temp-2", false],
			["temp-3", false],
		]);

		const fittedImage = fitted.layers[0] as ImageLayer;
		assert.equal(fittedImage.uri, "stored:temp-0");
		assert.equal(fittedImage.mask, "stored:temp-1");
		assert.equal(fittedImage.fills?.[0].uri, "stored:temp-2");
		assert.deepEqual(fittedImage.transform, {
			x: 200,
			y: 100,
			scaleX: 1,
			scaleY: 1,
			rotation: 0,
		});
		const fittedRedaction = fitted.layers[1] as RedactionMask;
		assert.equal(fittedRedaction.mask, "stored:temp-3");
		assert.deepEqual(fittedRedaction.transform, {
			x: 200,
			y: 100,
			scaleX: 1,
			scaleY: 1,
			rotation: 0,
		});
		assert.deepEqual(fitted.groups, []);
		assert.equal(deleteTemp.mock.calls.length, 0);
		assert.equal(markUsedMock.mock.calls.length, 1);
		assert.equal(markUsedMock.mock.calls[0][0], "kit-1");
		assert.equal(typeof markUsedMock.mock.calls[0][1], "number");
	});
});
