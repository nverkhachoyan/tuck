/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	blendCore,
	composite,
	coreOf,
	FILL_SIDE,
	grow,
	type Hole,
	holeFrom,
	networkInput,
	patchFrom,
	planFill,
	selectedPixels,
	shrink,
} from "../fillMath.ts";

const N = FILL_SIDE;
const PHOTO = { width: 4000, height: 3000 };

type Box = { x: number; y: number; width: number; height: number };

function boxHole({ x, y, width, height }: Box): Hole {
	const hole = new Uint8Array(N * N);
	for (let row = y; row < y + height; row++) {
		hole.fill(1, row * N + x, row * N + x + width);
	}
	return hole;
}

function gray(hole: Hole, on = 255): Uint8Array {
	const pixels = new Uint8Array(hole.length * 4);
	for (let i = 0; i < hole.length; i++)
		pixels.fill(hole[i] * on, i * 4, i * 4 + 4);
	return pixels;
}

const solid = (value: number) => new Uint8Array(N * N * 4).fill(value);
const count = (hole: Hole) => hole.reduce((sum, value) => sum + value, 0);

describe("planFill", () => {
	test("takes a square twice the grown hole, centered on it", () => {
		const plan = planFill(
			{ x: 1500, y: 1000, width: 1000, height: 500 },
			PHOTO,
			0.05,
		);
		assert.deepEqual(plan.crop, { x: 920, y: 170, width: 2160, height: 2160 });
		assert.equal(plan.holeSide, N / 2);
		assert.equal(plan.refillCore, false);
	});

	test("never enlarges a small selection", () => {
		const { crop } = planFill(
			{ x: 2000, y: 1500, width: 2, height: 1 },
			PHOTO,
			0,
		);
		assert.equal(crop.width, N);
		assert.equal(crop.height, N);
	});

	test("stays inside the photo at its edges and corners", () => {
		for (const [x, y] of [
			[0, 0],
			[3900, 0],
			[0, 2900],
			[3900, 2900],
			[0, 1500],
			[2000, 2900],
		]) {
			const { crop } = planFill(
				{ x, y, width: 100, height: 100 },
				PHOTO,
				0.001,
			);
			assert.ok(crop.x >= 0 && crop.y >= 0);
			assert.ok(crop.x + crop.width <= PHOTO.width);
			assert.ok(crop.y + crop.height <= PHOTO.height);
			assert.equal(crop.width, N);
		}
	});

	test("takes the whole of a photo it doesn't fit in", () => {
		const small = { width: 300, height: 200 };
		const plan = planFill(
			{ x: 100, y: 50, width: 50, height: 50 },
			small,
			0.04,
		);
		assert.deepEqual(plan.crop, { x: 0, y: 0, ...small });
		const large = planFill(
			{ x: 200, y: 200, width: 3500, height: 2700 },
			PHOTO,
			0.7,
		);
		assert.deepEqual(large.crop, { x: 0, y: 0, ...PHOTO });
		assert.equal(large.refillCore, true);
		assert.ok(large.growth.height > large.growth.width);
	});
});

describe("selectedPixels", () => {
	test("finds the bounds and share, ignoring haze", () => {
		const pixels = gray(boxHole({ x: 10, y: 20, width: 64, height: 32 }));
		pixels[0] = 20;
		assert.deepEqual(selectedPixels(pixels, N, N), {
			bounds: { x: 10, y: 20, width: 64, height: 32 },
			share: (64 * 32) / (N * N),
		});
	});

	test("is null when nothing is selected", () => {
		assert.equal(selectedPixels(solid(0), N, N), null);
	});
});

describe("grow and shrink", () => {
	const box = { x: 100, y: 120, width: 50, height: 40 };

	test("grow by the radius on every side", () => {
		const grown = grow(boxHole(box), { width: 4, height: 2 });
		assert.deepEqual(grown, boxHole({ x: 96, y: 118, width: 58, height: 44 }));
	});

	test("shrink undoes it", () => {
		const radius = { width: 4, height: 2 };
		assert.deepEqual(shrink(grow(boxHole(box), radius), radius), boxHole(box));
	});

	test("shrink keeps the hole at the photo's own edges", () => {
		const corner = shrink(boxHole({ x: 0, y: 0, width: 50, height: 50 }), {
			width: 10,
			height: 10,
		});
		assert.deepEqual(corner, boxHole({ x: 0, y: 0, width: 40, height: 40 }));
		assert.equal(
			count(shrink(new Uint8Array(N * N).fill(1), { width: 600, height: 600 })),
			N * N,
		);
	});
});

describe("networkInput", () => {
	const hole = boxHole({ x: 100, y: 100, width: 100, height: 100 });

	test("hides the hole and what the cut already hides", () => {
		const shown = solid(255);
		shown.fill(0, 0, 4);
		const input = networkInput(solid(90), hole, shown);
		assert.ok(input);
		assert.equal(input[3], 0);
		assert.equal(input[7], 255);
		assert.equal(input[(100 * N + 100) * 4 + 3], 0);
		assert.equal(input[(100 * N + 100) * 4], 90);
	});

	test("is null with too little of the photo left", () => {
		assert.equal(
			networkInput(solid(90), new Uint8Array(N * N).fill(1), null),
			null,
		);
		assert.equal(networkInput(solid(90), hole, solid(0)), null);
	});
});

describe("filling", () => {
	const plan = planFill(
		{ x: 1500, y: 1000, width: 1000, height: 1000 },
		PHOTO,
		0.2,
	);
	const selection = boxHole({ x: 138, y: 138, width: 236, height: 236 });
	const hole = holeFrom(gray(selection), plan);

	test("keeps the photo outside the hole", () => {
		const input = networkInput(solid(90), hole, null);
		assert.ok(input);
		const filled = composite(input, solid(10));
		assert.equal(filled[0], 90);
		assert.equal(filled[3], 255);
		assert.equal(filled[(256 * N + 256) * 4], 10);
	});

	test("holds the fill to the photo's tints, keeping its light and dark", () => {
		const input = networkInput(solid(90), hole, null);
		assert.ok(input);
		const at = (256 * N + 256) * 4;
		const painted = solid(120);
		painted[at + 2] = 220;
		const gray = Math.round(120 + 0.114 * 100);
		assert.deepEqual(
			[...composite(input, painted).subarray(at, at + 3)],
			[gray, gray, gray],
		);
		// A photo with as much blue in it keeps the blue.
		for (let i = 2; i < 4 * N * 100; i += 4) input[i] = 220;
		const blue = composite(input, painted);
		assert.deepEqual([...blue.subarray(at, at + 3)], [120, 120, 220]);
	});

	test("fills the middle again, inside the first fill", () => {
		const core = coreOf(hole, plan);
		assert.ok(core);
		assert.ok(count(core) < count(hole) && count(core) > 0);
		const blended = blendCore(solid(10), solid(200), core);
		assert.equal(blended[(256 * N + 256) * 4], 200);
		assert.equal(blended[(140 * N + 256) * 4], 10);
	});

	test("has no middle when it's thin", () => {
		assert.equal(
			coreOf(boxHole({ x: 50, y: 250, width: 400, height: 4 }), plan),
			null,
		);
	});

	test("covers the whole selection and fades out before the hole ends", () => {
		const patch = patchFrom(solid(10), hole, plan);
		let least = 255;
		for (let i = 0; i < hole.length; i++) {
			const alpha = patch[i * 4 + 3];
			if (selection[i]) least = Math.min(least, alpha);
			if (!hole[i]) assert.ok(alpha < 12, `alpha ${alpha} outside the hole`);
		}
		assert.ok(least > 235, `alpha ${least} on the selection`);
	});

	test("takes in a partly covered pixel", () => {
		const faint = holeFrom(
			gray(boxHole({ x: 10, y: 10, width: 1, height: 1 }), 40),
			plan,
		);
		assert.ok(count(faint) > 1);
	});
});
