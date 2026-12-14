/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { runRefineBoxMask } from "../objectSelection.web.ts";

type FakeImage = {
	width: number;
	height: number;
	closed: boolean;
	close(): void;
};

function makeImage(width: number, height: number): FakeImage {
	return {
		width,
		height,
		closed: false,
		close() {
			this.closed = true;
		},
	};
}

describe("runRefineBoxMask", () => {
	test("small box on unprepared photo decodes once, encodes only a crop, and skips whole-photo prepare", async () => {
		const image = makeImage(4000, 3000);
		let decodes = 0;
		let crops = 0;
		let prepares = 0;
		let wholes = 0;

		const mask = await runRefineBoxMask(
			"blob:photo",
			{ x: 0.4, y: 0.3, width: 0.1, height: 0.1 },
			{
				preparedSize: () => null,
				async decode() {
					decodes++;
					return image;
				},
				async cropMask(_img, plan) {
					crops++;
					return {
						uri: "blob:crop-mask",
						width: plan.output.width,
						height: plan.output.height,
					};
				},
				async prepare() {
					prepares++;
				},
				async wholeMask() {
					wholes++;
					return null;
				},
			},
		);

		assert.equal(decodes, 1);
		assert.equal(crops, 1);
		assert.equal(prepares, 0);
		assert.equal(wholes, 0);
		assert.equal(image.closed, true);
		assert.deepEqual(mask, {
			uri: "blob:crop-mask",
			width: 2048,
			height: 1536,
		});
	});

	test("large box on unprepared photo skips crop and falls back to whole-photo prepare and decode", async () => {
		const image = makeImage(4000, 3000);
		let decodes = 0;
		let crops = 0;
		let prepares = 0;
		let wholes = 0;

		const mask = await runRefineBoxMask(
			"blob:photo",
			{ x: 0.1, y: 0.1, width: 0.7, height: 0.7 },
			{
				preparedSize: () => null,
				async decode() {
					decodes++;
					return image;
				},
				async cropMask() {
					crops++;
					return null;
				},
				async prepare() {
					prepares++;
				},
				async wholeMask() {
					wholes++;
					return { uri: "blob:whole-mask", width: 1024, height: 768 };
				},
			},
		);

		assert.equal(decodes, 1);
		assert.equal(crops, 0);
		assert.equal(prepares, 1);
		assert.equal(wholes, 1);
		assert.equal(image.closed, true);
		assert.deepEqual(mask, {
			uri: "blob:whole-mask",
			width: 1024,
			height: 768,
		});
	});

	test("empty small-box crop falls back to whole-photo encode without re-running crop", async () => {
		const image = makeImage(4000, 3000);
		let crops = 0;
		let prepares = 0;
		let wholes = 0;

		const mask = await runRefineBoxMask(
			"blob:photo",
			{ x: 0.4, y: 0.3, width: 0.1, height: 0.1 },
			{
				preparedSize: () => null,
				async decode() {
					return image;
				},
				async cropMask() {
					crops++;
					return null;
				},
				async prepare() {
					prepares++;
				},
				async wholeMask() {
					wholes++;
					return { uri: "blob:whole-mask", width: 1024, height: 768 };
				},
			},
		);

		assert.equal(crops, 1);
		assert.equal(prepares, 1);
		assert.equal(wholes, 1);
		assert.equal(image.closed, true);
		assert.deepEqual(mask, {
			uri: "blob:whole-mask",
			width: 1024,
			height: 768,
		});
	});

	test("large box on already-prepared photo skips extra decode", async () => {
		let decodes = 0;
		let crops = 0;
		let prepares = 0;
		let wholes = 0;

		const mask = await runRefineBoxMask(
			"blob:photo",
			{ x: 0.1, y: 0.1, width: 0.7, height: 0.7 },
			{
				preparedSize: () => ({ width: 4000, height: 3000 }),
				async decode() {
					decodes++;
					return makeImage(4000, 3000);
				},
				async cropMask() {
					crops++;
					return null;
				},
				async prepare() {
					prepares++;
				},
				async wholeMask() {
					wholes++;
					return { uri: "blob:whole-mask", width: 1024, height: 768 };
				},
			},
		);

		assert.equal(decodes, 0);
		assert.equal(crops, 0);
		assert.equal(prepares, 1);
		assert.equal(wholes, 1);
		assert.deepEqual(mask, {
			uri: "blob:whole-mask",
			width: 1024,
			height: 768,
		});
	});
});
