/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	createPickSlots,
	disposePickSlots,
	type LastPick,
	nextMask,
	picksAgain,
	resolvePickSlot,
} from "../pickGrowth.ts";

describe("picksAgain", () => {
	const last: LastPick = {
		layerId: "photo",
		at: { x: 0.5, y: 0.5 },
		mask: "mask.png",
	};
	const layer = { id: "photo", mask: "mask.png" };

	test("picks again near the last pick, on the cut it left", () => {
		assert.equal(picksAgain(last, layer, { x: 0.51, y: 0.49 }), true);
		assert.equal(picksAgain(last, layer, { x: 0.5199, y: 0.4801 }), true);
	});

	test("starts over farther away, on another image, or a changed cut", () => {
		assert.equal(picksAgain(last, layer, { x: 0.521, y: 0.5 }), false);
		assert.equal(picksAgain(last, layer, { x: 0.5, y: 0.479 }), false);
		assert.equal(picksAgain(last, layer, { x: 0.6, y: 0.5 }), false);
		assert.equal(
			picksAgain(last, { ...layer, id: "other" }, { x: 0.5, y: 0.5 }),
			false,
		);
		assert.equal(
			picksAgain(last, { ...layer, mask: "undone.png" }, last.at),
			false,
		);
		assert.equal(picksAgain(last, { id: "photo" }, last.at), false);
		assert.equal(picksAgain(null, layer, last.at), false);
	});
});

describe("nextMask", () => {
	test("grows to the next mask, then back to the smallest", () => {
		assert.equal(nextMask(0, 3), 1);
		assert.equal(nextMask(1, 3), 2);
		assert.equal(nextMask(2, 3), 0);
		assert.equal(nextMask(0, 1), 0);
	});
});

describe("pick mask slots", () => {
	test("keeps files directly on empty add, reuses kept sizes on return, and deletes unused temps", async () => {
		const keptCalls: string[] = [];
		const decoded: string[] = [];
		const combined: string[] = [];
		const deleted: string[] = [];
		const disposed: string[] = [];

		const slots = createPickSlots<string>(["tmp-0", "tmp-1", "tmp-2"]);
		const ops = {
			replacesEmpty: true,
			keep: async (uri: string) => {
				keptCalls.push(uri);
				return `kept-${uri}`;
			},
			decode: async (uri: string) => {
				decoded.push(uri);
				return `img-${uri}`;
			},
			combine: async (img: string) => {
				combined.push(img);
				return `combined-${img}`;
			},
			deleteTemp: (uri: string) => deleted.push(uri),
		};

		// First pick (index 1), then Larger (index 2), then back to Smaller (index 1).
		assert.equal(await resolvePickSlot(slots, 1, ops), "kept-tmp-1");
		assert.equal(await resolvePickSlot(slots, 2, ops), "kept-tmp-2");
		assert.equal(await resolvePickSlot(slots, 1, ops), "kept-tmp-1");

		assert.deepEqual(keptCalls, ["tmp-1", "tmp-2"]);
		assert.equal(decoded.length, 0);
		assert.equal(combined.length, 0);
		assert.equal(deleted.length, 0);

		// Disposing cleans up only the never-kept temp file.
		disposePickSlots(
			slots,
			(uri) => deleted.push(uri),
			(img) => disposed.push(img),
		);
		assert.deepEqual(deleted, ["tmp-0"]);
		assert.deepEqual(disposed, []);
	});

	test("decodes on demand when combining or taking out, and frees both decoded and remaining temps", async () => {
		const decoded: string[] = [];
		const combined: string[] = [];
		const deleted: string[] = [];
		const disposed: string[] = [];

		const slots = createPickSlots<string>(["tmp-0", "tmp-1", "tmp-2"]);
		const ops = {
			replacesEmpty: false,
			keep: async (uri: string) => `kept-${uri}`,
			decode: async (uri: string) => {
				decoded.push(uri);
				return `img-${uri}`;
			},
			combine: async (img: string) => {
				combined.push(img);
				return `combined-${img}`;
			},
			deleteTemp: (uri: string) => deleted.push(uri),
		};

		assert.equal(await resolvePickSlot(slots, 1, ops), "combined-img-tmp-1");
		// Returning to index 1 reuses the decoded image without re-decoding.
		assert.equal(await resolvePickSlot(slots, 1, ops), "combined-img-tmp-1");
		assert.deepEqual(decoded, ["tmp-1"]);
		assert.deepEqual(deleted, ["tmp-1"]);
		assert.deepEqual(combined, ["img-tmp-1", "img-tmp-1"]);

		disposePickSlots(
			slots,
			(uri) => deleted.push(uri),
			(img) => disposed.push(img),
		);
		assert.deepEqual(deleted, ["tmp-1", "tmp-0", "tmp-2"]);
		assert.deepEqual(disposed, ["img-tmp-1"]);
	});

	test("cleans up all temp files when keep fails or a pick is overtaken before keeping", async () => {
		const deleted: string[] = [];
		const slots = createPickSlots<string>(["tmp-0", "tmp-1"]);
		await assert.rejects(
			resolvePickSlot(slots, 0, {
				replacesEmpty: true,
				keep: async () => {
					throw new Error("disk full");
				},
				decode: async () => "img",
				combine: async () => "combined",
				deleteTemp: (uri) => deleted.push(uri),
			}),
			/disk full/,
		);
		disposePickSlots(
			slots,
			(uri) => deleted.push(uri),
			() => {},
		);
		assert.deepEqual(deleted, ["tmp-0", "tmp-1"]);
	});
});
