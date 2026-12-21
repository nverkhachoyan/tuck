/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { createImageLayer, createStickerLayer } from "../../layers/image/image";
import type { Layer } from "../../layers/layer";
import {
	fullSizeLayer,
	isSavedSticker,
	layersForSticker,
	looksLikeItsFile,
	newStickerId,
	parseStickerIndex,
	type SavedSticker,
	serializeStickerIndex,
	stickerFileName,
	withStickerUsed,
} from "../savedStickers";

const sticker = (id: string, usedAt: number): SavedSticker => ({
	id,
	width: 512,
	height: 256,
	opaque: false,
	usedAt,
});

describe("saved stickers", () => {
	test("a new id is valid and differs each time", () => {
		const id = newStickerId(1_000);
		assert.ok(isSavedSticker({ ...sticker(id, 1), id }));
		assert.notEqual(newStickerId(1_000), id);
	});

	test("a sticker's file is a JPEG's if opaque, else a PNG's", () => {
		assert.equal(
			stickerFileName({ id: "sticker-a", opaque: true }),
			"sticker-a.jpg",
		);
		assert.equal(
			stickerFileName({ id: "sticker-a", opaque: false }),
			"sticker-a.png",
		);
	});

	test("reads back what was saved, most recently used first", () => {
		const older = sticker("sticker-old", 1);
		const newer = sticker("sticker-new", 2);
		assert.deepEqual(parseStickerIndex(serializeStickerIndex([older, newer])), [
			newer,
			older,
		]);
	});

	test("reads nothing from a missing, damaged, or newer index", () => {
		assert.deepEqual(parseStickerIndex(null), []);
		assert.deepEqual(parseStickerIndex("{"), []);
		assert.deepEqual(parseStickerIndex("[]"), []);
		assert.deepEqual(
			parseStickerIndex(JSON.stringify({ version: 2, stickers: [] })),
			[],
		);
		assert.deepEqual(parseStickerIndex(JSON.stringify({ version: 1 })), []);
	});

	test("drops malformed stickers but keeps the rest", () => {
		const good = sticker("sticker-good", 1);
		const json = JSON.stringify({
			version: 1,
			stickers: [
				good,
				{ ...good, id: "../escape" },
				{ ...good, width: 0 },
				{ ...good, opaque: "no" },
				{ ...good, usedAt: null },
				null,
			],
		});
		assert.deepEqual(parseStickerIndex(json), [good]);
	});

	test("using a sticker moves it first", () => {
		const a = sticker("sticker-a", 3);
		const b = sticker("sticker-b", 2);
		assert.deepEqual(
			withStickerUsed([a, b], "sticker-b", 4).map(({ id }) => id),
			["sticker-b", "sticker-a"],
		);
	});
});

const canvas = { width: 1000, height: 800 };
const photo = () => createImageLayer(canvas, "file:///a.jpg", 400, 300, true);
const placed = () =>
	createStickerLayer(canvas, "file:///s.png", 512, 512, false);
const redaction = { type: "redaction", hidden: false } as Layer;

describe("layers for a sticker", () => {
	test("a photo, or text, makes one", () => {
		const layer = photo();
		assert.deepEqual(layersForSticker([layer]), [layer]);
		const text = { type: "text", hidden: false } as Layer;
		assert.deepEqual(layersForSticker([text]), [text]);
	});

	test("a sticker alone doesn't, though it does with something else", () => {
		const layers = [placed(), photo()];
		assert.deepEqual(layersForSticker([layers[0]]), []);
		assert.deepEqual(layersForSticker(layers), layers);
	});

	test("redactions need something to cover", () => {
		assert.deepEqual(layersForSticker([redaction]), []);
		assert.deepEqual(layersForSticker([redaction, redaction]), []);
		const covered = [photo(), redaction];
		assert.deepEqual(layersForSticker(covered), covered);
	});

	test("leaves hidden layers out", () => {
		const hidden = { ...photo(), hidden: true };
		assert.deepEqual(layersForSticker([]), []);
		assert.deepEqual(layersForSticker([hidden]), []);
		assert.deepEqual(layersForSticker([hidden, placed()]), []);
	});
});

describe("a layer alone as a sticker", () => {
	test("is at full size, keeping its turn and stretch", () => {
		const layer = photo();
		const turned = {
			...layer,
			transform: { x: 90, y: 40, scaleX: 0.5, scaleY: 0.25, rotation: 1 },
		};
		assert.deepEqual(fullSizeLayer(turned).transform, {
			x: 0,
			y: 0,
			scaleX: 1,
			scaleY: 0.5,
			rotation: 1,
		});
	});

	test("is its file only when nothing changes how it looks", () => {
		const layer = photo();
		assert.ok(looksLikeItsFile(layer));
		const moved = { ...layer.transform, x: 5 };
		assert.ok(looksLikeItsFile({ ...layer, transform: moved }));
		const stretched = { ...layer.transform, scaleX: 3 };
		const turned = { ...layer.transform, rotation: 1 };
		for (const change of [
			{ flipped: true },
			{ opacity: 0.5 },
			{ blend: "multiply" },
			{ cornerRadius: 12 },
			{ shapeMask: "circle" },
			{ mask: "file:///m.png" },
			{ fills: [{ uri: "f", x: 0, y: 0, width: 1, height: 1 }] },
			{ adjustments: { brightness: 0.5 } },
			{ crop: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 } },
			{ transform: stretched },
			{ transform: turned },
		]) {
			assert.equal(
				looksLikeItsFile({ ...layer, ...change } as typeof layer),
				false,
			);
		}
	});
});
