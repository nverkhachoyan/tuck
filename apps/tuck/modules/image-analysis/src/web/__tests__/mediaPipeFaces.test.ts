/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { faceTiles } from "../../faceTiles";
import { runMediaPipeFaces } from "../mediaPipeFaces";

type FakeImage = {
	width: number;
	height: number;
	closed: boolean;
	close(): void;
};

type DrawCall = [
	sx: number,
	sy: number,
	sw: number,
	sh: number,
	dx: number,
	dy: number,
	dw: number,
	dh: number,
];

type FakeCanvas = {
	width: number;
	height: number;
	clears: [number, number, number, number][];
	draws: DrawCall[];
	getContext(id: "2d"): {
		clearRect(x: number, y: number, width: number, height: number): void;
		drawImage(
			image: FakeImage,
			sx: number,
			sy: number,
			sw: number,
			sh: number,
			dx: number,
			dy: number,
			dw: number,
			dh: number,
		): void;
	};
};

function makeFakeCanvas(width: number, height: number): FakeCanvas {
	const clears: [number, number, number, number][] = [];
	const draws: DrawCall[] = [];
	return {
		width,
		height,
		clears,
		draws,
		getContext() {
			return {
				clearRect(x, y, w, h) {
					clears.push([x, y, w, h]);
				},
				drawImage(_image, sx, sy, sw, sh, dx, dy, dw, dh) {
					draws.push([sx, sy, sw, sh, dx, dy, dw, dh]);
				},
			};
		},
	};
}

describe("runMediaPipeFaces", () => {
	test("decodes once, shrinks tiles to at most 512 px, reuses canvases, scales boxes back, and yields between tiles", async () => {
		const image: FakeImage = {
			width: 4000,
			height: 3000,
			closed: false,
			close() {
				this.closed = true;
			},
		};
		let decodeCount = 0;
		const created: FakeCanvas[] = [];
		const events: string[] = [];
		let tileCall = 0;

		const faces = await runMediaPipeFaces("blob:photo", {
			async decode() {
				decodeCount++;
				return image;
			},
			createCanvas(width, height) {
				const canvas = makeFakeCanvas(width, height);
				created.push(canvas);
				return canvas;
			},
			detect(canvas) {
				const currentTile = tileCall++;
				events.push(`detect:${canvas.width}x${canvas.height}`);
				// Return a face inside the whole-image tile (512x384 -> 4000x3000).
				if (currentTile === 0) {
					return {
						detections: [
							{
								boundingBox: {
									originX: 64,
									originY: 48,
									width: 32,
									height: 24,
								},
							},
						],
					};
				}
				// Return a face inside the second half-size tile (x=1500, y=0, 2000x2000 -> 512x512)
				// plus one touching its inner left edge (originX=0) which mergeFaces should drop.
				if (currentTile === 2) {
					return {
						detections: [
							{
								boundingBox: {
									originX: 128,
									originY: 256,
									width: 64,
									height: 64,
								},
							},
							{
								boundingBox: {
									originX: 0,
									originY: 128,
									width: 64,
									height: 64,
								},
							},
						],
					};
				}
				return { detections: [] };
			},
			async yieldToMain() {
				events.push("yield");
			},
		});

		const expectedTiles = faceTiles(4000, 3000);
		assert.equal(expectedTiles.length, 27);
		assert.equal(decodeCount, 1);
		assert.equal(image.closed, true);
		// Whole-image tile uses 512x384; all 6 half + 20 quarter tiles share 512x512.
		assert.equal(created.length, 2);
		assert.equal(created[0].draws.length, 1);
		assert.deepEqual(created[0].draws[0], [0, 0, 4000, 3000, 0, 0, 512, 384]);
		assert.equal(created[0].clears.length, 0);
		assert.equal(created[1].draws.length, 26);
		assert.equal(created[1].clears.length, 25);
		assert.deepEqual(created[1].draws[0], [0, 0, 2000, 2000, 0, 0, 512, 512]);
		assert.deepEqual(created[1].draws[6], [0, 0, 1000, 1000, 0, 0, 512, 512]);
		// Backing stores are released in finally.
		for (const canvas of created) {
			assert.equal(canvas.width, 0);
			assert.equal(canvas.height, 0);
		}
		// Yields happen between every pair of tiles (26 yields for 27 tiles), never after the last.
		const yields = events.filter((event) => event === "yield");
		assert.equal(yields.length, 26);
		assert.equal(events.at(-1), "detect:512x512");
		assert.deepEqual(faces, [
			{ x: 2000, y: 1000, width: 250, height: 250 },
			{ x: 500, y: 375, width: 250, height: 187.5 },
		]);
	});

	test("keeps small photos at native size without upscaling and closes resources on error", async () => {
		const image: FakeImage = {
			width: 300,
			height: 200,
			closed: false,
			close() {
				this.closed = true;
			},
		};
		const created: FakeCanvas[] = [];
		let yields = 0;

		await assert.rejects(
			() =>
				runMediaPipeFaces("blob:small", {
					async decode() {
						return image;
					},
					createCanvas(width, height) {
						const canvas = makeFakeCanvas(width, height);
						created.push(canvas);
						return canvas;
					},
					detect() {
						throw new Error("detector failed");
					},
					async yieldToMain() {
						yields++;
					},
				}),
			/detector failed/,
		);

		assert.equal(yields, 0);
		assert.equal(image.closed, true);
		assert.equal(created.length, 1);
		assert.deepEqual(created[0].draws, [[0, 0, 300, 200, 0, 0, 300, 200]]);
		assert.equal(created[0].width, 0);
		assert.equal(created[0].height, 0);
	});
});
