/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	createBlankDocument,
	type EditorDocument,
	type LayerGroup,
} from "../../document/document";
import { groupBounds } from "../../document/geometry";
import { identityTransform } from "../../layers/base";
import { createImageLayer, type ImageLayer } from "../../layers/image/image";
import type { Layer } from "../../layers/layer";
import { copyLayers, pasteLayers } from "../../layers/layerEdits";
import type { RedactionMask } from "../../layers/redaction/redaction";
import { createRedactionBox } from "../../layers/redaction/redaction";
import {
	connectorPortPoint,
	defaultLayerBox,
	lineEndpoints,
	recomputeBoundLines,
} from "../../layers/shape/connectorBindings";
import {
	type BoxShape,
	createShapeLayer,
	isLine,
	type LineShape,
} from "../../layers/shape/shape";
import {
	defaultKitName,
	fitKitToArea,
	isKitAssetFileName,
	isSavedKit,
	isSavedKitPayload,
	KIT_NAME_MAX_LENGTH,
	kitName,
	newKitId,
	normalizeKitPayload,
	parseKitIndex,
	recentKitsFirst,
	remapKitLayerUris,
	SAVED_KIT_THUMBNAIL_MAX_SIDE,
	type SavedKit,
	type SavedKitPayload,
	serializeKitIndex,
	withKitRenamed,
	withKitUsed,
} from "../savedKits";

const canvas = { width: 1000, height: 800 };
const style = { color: "#FF3B30", strokeWidth: 8 };

function boxLayer(x: number, y: number, width = 100, height = 60): BoxShape {
	return createShapeLayer(
		"rectangle",
		{ x, y, rotation: 0, width, height },
		style,
	) as BoxShape;
}

function kit(overrides: Partial<SavedKit> = {}): SavedKit {
	return {
		id: "kit-1",
		name: "Badge set",
		width: 320,
		height: 180,
		layerCount: 3,
		usedAt: 100,
		...overrides,
	};
}

function approx(actual: number, expected: number, epsilon = 1e-6, label = "") {
	assert.ok(
		Math.abs(actual - expected) <= epsilon,
		`${label}${label ? ": " : ""}${actual} != ${expected}`,
	);
}

function validPayload(): SavedKitPayload {
	const a = boxLayer(100, 100);
	const b = boxLayer(400, 100);
	const arrow = createShapeLayer(
		"arrow",
		{ x: 250, y: 100, rotation: 0, width: 150, height: 0 },
		{
			...style,
			startBinding: { layerId: a.id, anchor: "right" },
			endBinding: { layerId: b.id, anchor: "left" },
		},
	) as LineShape;
	const image: ImageLayer = {
		...createImageLayer(canvas, "asset-0.jpg", 200, 150, true),
		blend: "multiply",
		shapeMask: "circle",
	};
	return {
		version: 1,
		layers: [a, b, arrow, image],
		groups: [
			{
				id: "group-1",
				name: "Scene",
				layerIds: [a.id, b.id, arrow.id, image.id],
			},
		],
		assets: [{ file: "asset-0.jpg", opaque: true }],
	};
}

function imageOf(payload: SavedKitPayload): ImageLayer {
	const image = payload.layers.find((layer) => layer.type === "image");
	assert.ok(image && image.type === "image");
	return image;
}

function withImageUri(
	payload: SavedKitPayload,
	uri: string,
	assets: SavedKitPayload["assets"] = payload.assets,
): SavedKitPayload {
	const image = imageOf(payload);
	return {
		...payload,
		layers: payload.layers.map((layer) =>
			layer === image ? { ...layer, uri } : layer,
		),
		assets,
	};
}

describe("saved kit model", () => {
	test("a new id is valid and differs each time", () => {
		const id = newKitId(1_000);
		assert.ok(isSavedKit(kit({ id })));
		assert.notEqual(newKitId(1_000), id);
	});

	test("names trim, collapse whitespace, cap length, and fall back", () => {
		assert.equal(kitName("  Badge \n  set \t "), "Badge set");
		assert.equal(kitName("x".repeat(60)), "x".repeat(KIT_NAME_MAX_LENGTH));
		assert.equal(kitName("   "), "Untitled kit");
		assert.equal(kitName("", "Fallback"), "Fallback");
		assert.equal(kitName("a ".repeat(40)).length <= KIT_NAME_MAX_LENGTH, true);
	});

	test("default names come from a single group, single layer, or count", () => {
		const image = createImageLayer(canvas, "file:///a.jpg", 200, 100, true);
		const group: LayerGroup = {
			id: "group-1",
			name: "  Badge   set ",
			layerIds: [image.id],
		};
		assert.equal(
			defaultKitName({ layers: [image], groups: [group] }),
			"Badge set",
		);
		assert.equal(
			defaultKitName({ layers: [{ ...image, name: "  Cover  " }], groups: [] }),
			"Cover",
		);
		assert.equal(defaultKitName({ layers: [image], groups: [] }), "Photo");
		const sticker = { ...image, sticker: true };
		assert.equal(defaultKitName({ layers: [sticker], groups: [] }), "Sticker");
		assert.equal(
			defaultKitName({
				layers: [image, boxLayer(0, 0)],
				groups: [],
			}),
			"2-layer kit",
		);
		// A single group whose name is only whitespace normalizes to the fallback.
		assert.equal(
			defaultKitName({
				layers: [image],
				groups: [{ ...group, name: "   " }],
			}),
			"Untitled kit",
		);
	});

	test("validates saved kits and thumbnails", () => {
		assert.ok(isSavedKit(kit()));
		assert.ok(isSavedKit(kit({ thumbnail: "data:image/png;base64,AAAA+/==" })));
		assert.ok(isSavedKit(kit({ thumbnail: "data:image/jpeg;base64,AAAA" })));
		for (const bad of [
			null,
			"kit",
			kit({ id: "kit" }),
			kit({ id: "../kit-1" }),
			kit({ id: "kit-UPPER" }),
			kit({ name: "" }),
			kit({ name: "   " }),
			kit({ name: "x".repeat(KIT_NAME_MAX_LENGTH + 1) }),
			kit({ width: 0 }),
			kit({ width: Number.POSITIVE_INFINITY }),
			kit({ height: -1 }),
			kit({ layerCount: 0 }),
			kit({ layerCount: 1.5 }),
			kit({ usedAt: Number.NaN }),
			kit({ usedAt: Number.POSITIVE_INFINITY }),
			kit({ thumbnail: "data:image/svg+xml;base64,AAAA" }),
			kit({ thumbnail: "data:image/png;base64," }),
		]) {
			assert.equal(isSavedKit(bad), false, JSON.stringify(bad));
		}
	});

	test("kit asset filenames are strict", () => {
		assert.ok(isKitAssetFileName("asset-0.png"));
		assert.ok(isKitAssetFileName("asset-123.jpg"));
		for (const bad of [
			"../secret.png",
			"a/b.png",
			"a\\b.png",
			"asset-0.svg",
			"asset.png",
			"asset--1.png",
			"asset-0.JPG",
			"/asset-0.png",
			null,
			0,
		]) {
			assert.equal(isKitAssetFileName(bad), false, String(bad));
		}
	});

	test("reads back the saved index, most recently used first", () => {
		const older = kit({ id: "kit-old", usedAt: 1 });
		const newer = kit({
			id: "kit-new",
			usedAt: 2,
			thumbnail: "data:image/png;base64,AAAA",
		});
		assert.deepEqual(parseKitIndex(serializeKitIndex([older, newer])), [
			newer,
			older,
		]);
	});

	test("reads nothing from a missing, damaged, or newer index", () => {
		assert.deepEqual(parseKitIndex(null), []);
		assert.deepEqual(parseKitIndex("{"), []);
		assert.deepEqual(parseKitIndex("[]"), []);
		assert.deepEqual(
			parseKitIndex(JSON.stringify({ version: 2, kits: [] })),
			[],
		);
		assert.deepEqual(parseKitIndex(JSON.stringify({ version: 1 })), []);
	});

	test("drops malformed kits but keeps the rest", () => {
		const good = kit({ id: "kit-good", usedAt: 1 });
		const json = JSON.stringify({
			version: 1,
			kits: [
				good,
				{ ...good, id: "../escape" },
				{ ...good, name: "" },
				{ ...good, layerCount: 0 },
				{ ...good, usedAt: null },
				null,
			],
		});
		assert.deepEqual(parseKitIndex(json), [good]);
	});

	test("recent ordering sorts a copy", () => {
		const a = kit({ id: "kit-a", usedAt: 3 });
		const b = kit({ id: "kit-b", usedAt: 5 });
		const c = kit({ id: "kit-c", usedAt: 4 });
		const source = [a, b, c];
		assert.deepEqual(
			recentKitsFirst(source).map(({ id }) => id),
			["kit-b", "kit-c", "kit-a"],
		);
		assert.deepEqual(
			source.map(({ id }) => id),
			["kit-a", "kit-b", "kit-c"],
		);
	});

	test("using and renaming kits update only the target", () => {
		const a = kit({ id: "kit-a", usedAt: 3 });
		const b = kit({ id: "kit-b", usedAt: 2 });
		const used = withKitUsed([a, b], "kit-b", 4);
		assert.deepEqual(
			used.map(({ id }) => id),
			["kit-b", "kit-a"],
		);
		assert.equal(used[0].usedAt, 4);
		assert.equal(a.usedAt, 3);

		const renamed = withKitRenamed([a, b], "kit-b", "  New   name  ");
		assert.equal(renamed[0].name, "Badge set");
		assert.equal(renamed[1].name, "New name");
		assert.equal(b.name, "Badge set");

		const clamped = withKitRenamed([a], "kit-a", "x".repeat(50));
		assert.equal(clamped[0].name, "x".repeat(KIT_NAME_MAX_LENGTH));
		const fallback = withKitRenamed([a], "kit-a", "   ");
		assert.equal(fallback[0].name, "Untitled kit");
	});
});

describe("saved kit payload validation", () => {
	test("accepts valid payloads with styles, groups, connectors, and assets", () => {
		const payload = validPayload();
		assert.ok(isSavedKitPayload(payload));
		assert.ok(
			isSavedKitPayload({
				...payload,
				groups: [{ ...payload.groups[0], from: "find" as const }],
			}),
		);

		const masked: RedactionMask = {
			type: "redaction",
			id: "redaction-mask",
			shape: "mask",
			mask: "asset-1.png",
			width: 120,
			height: 80,
			effect: { type: "blur", radius: 12 },
			transform: { ...identityTransform, x: 40, y: 20 },
			hidden: false,
			locked: false,
		};
		assert.ok(
			isSavedKitPayload({
				...payload,
				layers: [...payload.layers, masked],
				assets: [...payload.assets, { file: "asset-1.png", opaque: false }],
			}),
		);
	});

	test("rejects path-traversal, unsupported, missing, and unreferenced assets", () => {
		const payload = validPayload();
		for (const bad of ["../secret.png", "a/b.png", "asset-0.svg"]) {
			assert.equal(
				isSavedKitPayload(
					withImageUri(payload, bad, [{ file: bad, opaque: true }]),
				),
				false,
				bad,
			);
		}
		assert.equal(
			isSavedKitPayload(
				withImageUri(payload, "asset-1.png", [
					{ file: "asset-0.jpg", opaque: true },
				]),
			),
			false,
		);
		assert.equal(
			isSavedKitPayload(
				withImageUri(payload, "asset-0.jpg", [
					{ file: "asset-0.jpg", opaque: true },
					{ file: "asset-1.png", opaque: false },
				]),
			),
			false,
		);
		assert.equal(
			isSavedKitPayload({
				...payload,
				assets: [{ file: "../secret.png", opaque: true }],
			}),
			false,
		);
		assert.equal(
			isSavedKitPayload({
				...payload,
				assets: [{ file: "asset-0.jpg", opaque: "yes" }],
			}),
			false,
		);
	});

	test("rejects invalid payload shapes, layers, and groups", () => {
		const payload = validPayload();
		for (const bad of [
			null,
			{ ...payload, version: 2 },
			{ ...payload, layers: [] },
			{ ...payload, layers: [null] },
			{
				...payload,
				layers: payload.layers.map((layer) =>
					layer.type === "image" ? { ...layer, width: 0 } : layer,
				),
			},
			{ ...payload, layers: "none" },
			{ ...payload, groups: [{ id: "group-1", name: "Scene" }] },
			{
				...payload,
				groups: [{ id: "group-1", name: "Scene", layerIds: [1] }],
			},
			{
				...payload,
				groups: [
					{
						id: "group-1",
						name: "Scene",
						layerIds: [],
						from: "other",
					},
				],
			},
			{ ...payload, assets: "none" },
		]) {
			assert.equal(isSavedKitPayload(bad), false, JSON.stringify(bad));
		}
	});
});

describe("normalizeKitPayload", () => {
	test("centers combined bounds, remaps assets, and preserves styling and bindings", () => {
		const a = boxLayer(100, 100);
		const b = boxLayer(300, 100);
		const arrow = createShapeLayer(
			"arrow",
			{ x: 200, y: 100, rotation: 0, width: 160, height: 0 },
			{
				...style,
				startBinding: { layerId: a.id, anchor: "right" },
				endBinding: { layerId: b.id, anchor: "left" },
			},
		) as LineShape;
		const image: ImageLayer = {
			...createImageLayer(canvas, "file:///photo.jpg", 200, 120, true),
			mask: "file:///image-mask.png",
			fills: [{ uri: "file:///fill.png", x: 0, y: 0, width: 40, height: 40 }],
			blend: "multiply",
			shapeMask: "circle",
		};
		const masked: RedactionMask = {
			type: "redaction",
			id: "redaction-mask",
			shape: "mask",
			mask: "file:///mask.png",
			width: 120,
			height: 80,
			effect: { type: "blur", radius: 12 },
			transform: { ...identityTransform, x: 300, y: 150 },
			hidden: false,
			locked: false,
		};
		const group: LayerGroup = {
			id: "group-1",
			name: "Badge set",
			layerIds: [a.id, b.id, arrow.id, image.id, masked.id],
		};
		const copied = {
			layers: [a, b, arrow, image, masked] as Layer[],
			groups: [group],
		};
		const snapshot = JSON.parse(JSON.stringify(copied));
		const result = normalizeKitPayload(copied, defaultLayerBox);

		assert.deepEqual(copied, snapshot);
		assert.equal(result.payload.version, 1);
		assert.deepEqual(result.payload.assets, [
			{ file: "asset-0.jpg", opaque: true },
			{ file: "asset-1.png", opaque: false },
			{ file: "asset-2.png", opaque: false },
			{ file: "asset-3.png", opaque: false },
		]);
		assert.deepEqual(result.payload.groups, [group]);
		assert.deepEqual(result.sourceAssets.get("file:///photo.jpg"), {
			file: "asset-0.jpg",
			opaque: true,
		});
		assert.deepEqual(result.sourceAssets.get("file:///image-mask.png"), {
			file: "asset-1.png",
			opaque: false,
		});
		assert.deepEqual(result.sourceAssets.get("file:///fill.png"), {
			file: "asset-2.png",
			opaque: false,
		});
		assert.deepEqual(result.sourceAssets.get("file:///mask.png"), {
			file: "asset-3.png",
			opaque: false,
		});

		const byId = new Map(
			result.payload.layers.map((layer) => [layer.id, layer]),
		);
		const payloadImage = byId.get(image.id) as ImageLayer;
		assert.equal(payloadImage.uri, "asset-0.jpg");
		assert.equal(payloadImage.mask, "asset-1.png");
		const fill = image.fills?.[0];
		assert.ok(fill);
		assert.deepEqual(payloadImage.fills, [{ ...fill, uri: "asset-2.png" }]);
		assert.equal(payloadImage.blend, "multiply");
		assert.equal(payloadImage.shapeMask, "circle");
		const payloadMasked = byId.get(masked.id) as RedactionMask;
		assert.equal(payloadMasked.mask, "asset-3.png");
		const payloadArrow = byId.get(arrow.id) as LineShape;
		assert.deepEqual(payloadArrow.startBinding, arrow.startBinding);
		assert.deepEqual(payloadArrow.endBinding, arrow.endBinding);
		assert.ok(isSavedKitPayload(result.payload));

		const centered = groupBounds(
			result.payload.layers.map((layer) => ({
				transform: layer.transform,
				box: defaultLayerBox(layer),
			})),
		);
		assert.ok(centered);
		approx(centered.transform.x, 0, 1e-6, "center x");
		approx(centered.transform.y, 0, 1e-6, "center y");
		approx(result.width, centered.box.halfWidth * 2, 1e-6, "width");
		approx(result.height, centered.box.halfHeight * 2, 1e-6, "height");

		const second = normalizeKitPayload(copied, defaultLayerBox);
		assert.deepEqual(second.payload, result.payload);
	});

	test("throws when there are no layers to save", () => {
		assert.throws(
			() => normalizeKitPayload({ layers: [], groups: [] }, defaultLayerBox),
			/Nothing to save in kit\./,
		);
	});

	test("deduplicates shared image URIs", () => {
		const base = createImageLayer(
			canvas,
			"file:///shared.png",
			100,
			100,
			false,
		);
		const second: ImageLayer = {
			...base,
			id: "image-2",
			transform: { ...base.transform, x: base.transform.x + 200 },
		};
		const result = normalizeKitPayload(
			{ layers: [base, second], groups: [] },
			defaultLayerBox,
		);
		assert.deepEqual(result.payload.assets, [
			{ file: "asset-0.png", opaque: false },
		]);
		assert.equal((result.payload.layers[1] as ImageLayer).uri, "asset-0.png");
		assert.equal(result.sourceAssets.size, 1);
	});
});

describe("fitKitToArea", () => {
	test("keeps a redaction's effect when the kit is shrunk to fit", () => {
		const effect = { type: "blur", radius: 8 } as const;
		const redaction = createRedactionBox(
			{ x: -500, y: -250, width: 1000, height: 500 },
			effect,
		);
		const [fitted] = fitKitToArea(
			{ layers: [redaction], groups: [] },
			{ width: 1000, height: 500 },
			{ x: 0, y: 0, width: 500, height: 500 },
		).layers;
		assert.deepEqual(fitted.type === "redaction" && fitted.effect, effect);
	});

	test("scales oversized kits to 85% of the area and centers them", () => {
		const box = boxLayer(200, 0, 100, 60);
		const line = createShapeLayer(
			"arrow",
			{ x: 300, y: 0, rotation: 0, width: 200, height: 0 },
			{
				...style,
				startBinding: { layerId: box.id, anchor: "right" },
				endBinding: { layerId: "other", anchor: "left" },
			},
		) as LineShape;
		const image: ImageLayer = {
			...createImageLayer(canvas, "asset-0.jpg", 200, 100, true),
			transform: { x: 100, y: 50, scaleX: 0.5, scaleY: 0.25, rotation: 0 },
		};
		const group: LayerGroup = {
			id: "group-1",
			name: "Kit",
			layerIds: [box.id, line.id, image.id],
		};
		const area = { x: 100, y: 50, width: 500, height: 500 };
		const fitted = fitKitToArea(
			{ layers: [box, line, image], groups: [group] },
			{ width: 1000, height: 500 },
			area,
		);
		const scale = (500 * 0.85) / 1000;
		const [fittedBox, fittedLine, fittedImage] = fitted.layers as [
			BoxShape,
			LineShape,
			ImageLayer,
		];

		approx(fittedBox.transform.x, 200 * scale + 350);
		approx(fittedBox.transform.y, 300);
		approx(fittedBox.width, 100 * scale);
		approx(fittedBox.height, 60 * scale);
		assert.equal(fittedBox.transform.scaleX, 1);
		assert.equal(fittedBox.strokeWidth, style.strokeWidth);

		approx(fittedLine.transform.x, 300 * scale + 350);
		approx(fittedLine.length, 200 * scale);
		assert.deepEqual(fittedLine.startBinding, line.startBinding);
		assert.deepEqual(fittedLine.endBinding, line.endBinding);

		approx(fittedImage.transform.x, 100 * scale + 350);
		approx(fittedImage.transform.y, 50 * scale + 300);
		approx(fittedImage.transform.scaleX, 0.5 * scale);
		approx(fittedImage.transform.scaleY, 0.25 * scale);
		assert.equal(fittedBox.id, box.id);
		assert.deepEqual(fitted.groups, [group]);
	});

	test("leaves small kits unscaled and centers them on the area", () => {
		const box = boxLayer(10, 0, 40, 30);
		const area = { x: 0, y: 0, width: 400, height: 300 };
		const fitted = fitKitToArea(
			{ layers: [box], groups: [] },
			{ width: 100, height: 50 },
			area,
		);
		const fittedBox = fitted.layers[0] as BoxShape;
		approx(fittedBox.transform.x, 210);
		approx(fittedBox.transform.y, 150);
		assert.equal(fittedBox.transform.scaleX, 1);
		assert.equal(fittedBox.transform.scaleY, 1);
		assert.equal(fittedBox.width, 40);
		assert.equal(fittedBox.height, 30);
	});
});

describe("kit round-trip", () => {
	test("save, normalize, fit, and paste keep bindings on the new shapes and leave originals untouched", () => {
		const a = boxLayer(100, 100, 100, 60);
		const b = boxLayer(400, 100, 120, 70);
		const arrow = createShapeLayer(
			"arrow",
			{ x: 250, y: 100, rotation: 0, width: 180, height: 0 },
			{
				...style,
				startBinding: { layerId: a.id, anchor: "right" },
				endBinding: { layerId: b.id, anchor: "left" },
			},
		) as LineShape;
		const baseImage = createImageLayer(
			canvas,
			"file:///photo.jpg",
			240,
			180,
			true,
		);
		const image: ImageLayer = {
			...baseImage,
			transform: { ...baseImage.transform, x: 600, y: 450 },
			blend: "multiply",
			shapeMask: "circle",
		};
		const group: LayerGroup = {
			id: "group-1",
			name: "Badge set",
			layerIds: [a.id, b.id, arrow.id, image.id],
		};
		const document: EditorDocument = recomputeBoundLines(
			{
				...createBlankDocument(1000, 800, "#ffffff"),
				layers: [a, b, arrow, image],
				groups: [group],
			},
			[a.id, b.id],
			defaultLayerBox,
		);
		const snapshot = JSON.parse(JSON.stringify(document));
		const originalArrow = document.layers.find(
			(layer) => layer.id === arrow.id,
		) as LineShape;

		const copied = copyLayers(document, [a.id, b.id, arrow.id, image.id]);
		assert.ok(copied);
		assert.equal(copied.groups.length, 1);
		const normalized = normalizeKitPayload(copied, defaultLayerBox);
		assert.ok(isSavedKitPayload(normalized.payload));
		const stored = remapKitLayerUris(
			normalized.payload.layers,
			(uri) => `project:///${uri}`,
		);
		const area = { x: 50, y: 40, width: 600, height: 400 };
		const fitted = fitKitToArea(
			{ layers: stored, groups: normalized.payload.groups },
			{ width: normalized.width, height: normalized.height },
			area,
		);
		assert.deepEqual(document, snapshot);
		const { document: next, pastedIds } = pasteLayers(
			document,
			fitted,
			[],
			defaultLayerBox,
		);
		assert.deepEqual(document, snapshot);
		assert.deepEqual(
			next.layers.slice(0, document.layers.length),
			snapshot.layers,
		);
		assert.equal(pastedIds.length, 4);
		assert.ok(
			pastedIds.every((id) => ![a.id, b.id, arrow.id, image.id].includes(id)),
		);

		const pasted = pastedIds.map((id) => {
			const layer = next.layers.find((candidate) => candidate.id === id);
			assert.ok(layer);
			return layer;
		});
		const [pastedA, pastedB, pastedArrow, pastedImage] = pasted;
		assert.equal(pastedA.type, "shape");
		assert.equal(pastedB.type, "shape");
		assert.ok(pastedArrow.type === "shape" && isLine(pastedArrow));
		const line = pastedArrow as LineShape;
		assert.deepEqual(line.startBinding, {
			layerId: pastedA.id,
			anchor: "right",
		});
		assert.deepEqual(line.endBinding, {
			layerId: pastedB.id,
			anchor: "left",
		});
		const ends = lineEndpoints(line);
		const startPort = connectorPortPoint(pastedA, "right");
		const endPort = connectorPortPoint(pastedB, "left");
		approx(ends.start.x, startPort.x, 1e-4, "start x");
		approx(ends.start.y, startPort.y, 1e-4, "start y");
		approx(ends.end.x, endPort.x, 1e-4, "end x");
		approx(ends.end.y, endPort.y, 1e-4, "end y");

		assert.ok(pastedImage.type === "image");
		assert.equal(pastedImage.uri, "project:///asset-0.jpg");
		assert.equal(pastedImage.blend, "multiply");
		assert.equal(pastedImage.shapeMask, "circle");

		assert.deepEqual(originalArrow.startBinding, {
			layerId: a.id,
			anchor: "right",
		});
		assert.deepEqual(originalArrow.endBinding, {
			layerId: b.id,
			anchor: "left",
		});
		const pastedGroup = next.groups?.find(
			(candidate) => candidate.id !== group.id,
		);
		assert.ok(pastedGroup);
		assert.equal(pastedGroup.name, "Badge set");
		assert.deepEqual(pastedGroup.layerIds, pastedIds);
		assert.ok(next.groups?.some((candidate) => candidate.id === group.id));

		const pastedBounds = groupBounds(
			pasted.map((layer) => ({
				transform: layer.transform,
				box: defaultLayerBox(layer),
			})),
		);
		assert.ok(pastedBounds);
		approx(pastedBounds.transform.x, area.x + area.width / 2, 1e-4);
		approx(pastedBounds.transform.y, area.y + area.height / 2, 1e-4);
	});

	test("the index keeps a thumbnail's drawing version, whatever it holds", () => {
		const numbered = kit({ drawingVersion: 1 });
		assert.deepEqual(parseKitIndex(serializeKitIndex([numbered])), [numbered]);
		const malformed = kit({ drawingVersion: "1" as never });
		assert.equal(parseKitIndex(serializeKitIndex([malformed])).length, 1);
	});

	test("thumbnail cap matches the kit thumbnail size", () => {
		assert.equal(SAVED_KIT_THUMBNAIL_MAX_SIDE, 360);
	});
});
