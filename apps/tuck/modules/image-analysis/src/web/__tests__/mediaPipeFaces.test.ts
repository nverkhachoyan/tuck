/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { faceTiles } from "../../faceTiles.ts";
import { runMediaPipeFaces } from "../mediaPipeFaces.ts";

type FakeImage = {
	width: number;
	height: number;
	closed: boolean;
	close(): void;
};

type FakeCanvas = {
	width: number;
	height: number;
	clears: [number, number, number, number][];
	draws: [number, number][];
	getContext(id: "2d"): {
		clearRect(x: number, y: number, width: number, height: number): void;
		drawImage(image: FakeImage, dx: number, dy: number): void;
	};
};

function makeFakeCanvas(width: number, height: number): FakeCanvas {
	const clears: [number, number, number, number][] = [];
	const draws: [number, number][] = [];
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
				drawImage(_image, dx, dy) {
					draws.push([dx, dy]);
				},
			};
		},
	};
}

describe("runMediaPipeFaces", () => {
	test("decodes once, reuses one canvas per tile size, clears reused canvases, and yields between tiles", async () => {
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
				events.push(`detect:${canvas.width}x${canvas.height}`);
				// Return a face inside the whole-image tile so mergeFaces keeps it.
				if (canvas.width === 4000 && canvas.height === 3000) {
					return {
						detections: [
							{
								boundingBox: {
									originX: 100,
									originY: 200,
									width: 150,
									height: 150,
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
		assert.equal(created.length, 3);
		// Reused canvases are cleared before subsequent draws; first draw doesn't need a clear.
		assert.equal(created[0].draws.length, 1);
		assert.equal(created[0].clears.length, 0);
		assert.equal(created[1].draws.length, 6);
		assert.equal(created[1].clears.length, 5);
		assert.equal(created[2].draws.length, 20);
		assert.equal(created[2].clears.length, 19);
		// Backing stores are released in finally.
		for (const canvas of created) {
			assert.equal(canvas.width, 0);
			assert.equal(canvas.height, 0);
		}
		// Yields happen between every pair of tiles (26 yields for 27 tiles), never after the last.
		const yields = events.filter((event) => event === "yield");
		assert.equal(yields.length, 26);
		assert.equal(events.at(-1), "detect:1000x1000");
		assert.deepEqual(faces, [{ x: 100, y: 200, width: 150, height: 150 }]);
	});

	test("doesn't yield on a single-tile small photo and closes resources on error", async () => {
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
		assert.equal(created[0].width, 0);
		assert.equal(created[0].height, 0);
	});
});
