import type * as Vision from "@mediapipe/tasks-vision";
import { faceTiles, mergeFaces } from "../faceTiles";
import type { Rect } from "../ImageAnalysis.types";
import { ASSETS, decode, lazyTask } from "./mediaPipe";

const faceDetector = lazyTask(
	(vision, fileset): Promise<Vision.FaceDetector> =>
		vision.FaceDetector.createFromOptions(fileset, {
			// The full-range model finds the small faces in group photos, which
			// the default, made for selfies, misses.
			baseOptions: {
				modelAssetPath: `${ASSETS}/blaze_face_full_range.tflite`,
			},
			runningMode: "IMAGE",
		}),
);

// Cap each tile's longer side before handing it to MediaPipe (whose model
// input is 192×192). Smaller caps (192–384 px) dropped faces on group photos,
// while 512 px matched or beat full-size recall and cuts tile work and memory.
const MAX_TILE_SIDE = 512;

type TileContext<TImage> = {
	clearRect(x: number, y: number, width: number, height: number): void;
	drawImage(
		image: TImage,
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

type TileCanvas<TImage> = {
	width: number;
	height: number;
	getContext(id: "2d"): TileContext<TImage> | null;
};

type FaceDetectionResult = {
	detections: {
		boundingBox?: {
			originX: number;
			originY: number;
			width: number;
			height: number;
		};
	}[];
};

type TileFaceRunnerDeps<
	TImage extends { width: number; height: number; close(): void },
	TCanvas extends TileCanvas<TImage>,
> = {
	decode: (uri: string) => Promise<TImage>;
	createCanvas: (width: number, height: number) => TCanvas;
	detect: (canvas: TCanvas) => FaceDetectionResult;
	yieldToMain: () => Promise<void>;
};

function tileCanvasSize(
	width: number,
	height: number,
): { width: number; height: number } {
	const longSide = Math.max(width, height);
	if (longSide <= MAX_TILE_SIDE) return { width, height };
	const scale = MAX_TILE_SIDE / longSide;
	return {
		width: Math.max(1, Math.round(width * scale)),
		height: Math.max(1, Math.round(height * scale)),
	};
}

export async function runMediaPipeFaces<
	TImage extends { width: number; height: number; close(): void },
	TCanvas extends TileCanvas<TImage>,
>(uri: string, deps: TileFaceRunnerDeps<TImage, TCanvas>): Promise<Rect[]> {
	const image = await deps.decode(uri);
	const canvases = new Map<
		string,
		{ canvas: TCanvas; context: TileContext<TImage>; used: boolean }
	>();
	try {
		const tiles = faceTiles(image.width, image.height);
		const found: Rect[][] = [];
		for (let index = 0; index < tiles.length; index++) {
			const tile = tiles[index];
			const size = tileCanvasSize(tile.width, tile.height);
			const key = `${size.width}x${size.height}`;
			let entry = canvases.get(key);
			if (!entry) {
				// One fixed-size canvas per scaled tile size: MediaPipe fails on one
				// resized between calls with "ROI width and height must be > 0".
				const canvas = deps.createCanvas(size.width, size.height);
				const context = canvas.getContext("2d");
				if (!context) throw new Error("Couldn't draw the image");
				entry = { canvas, context, used: false };
				canvases.set(key, entry);
			}
			if (entry.used) {
				entry.context.clearRect(0, 0, size.width, size.height);
			}
			entry.used = true;
			entry.context.drawImage(
				image,
				tile.x,
				tile.y,
				tile.width,
				tile.height,
				0,
				0,
				size.width,
				size.height,
			);
			found.push(
				deps.detect(entry.canvas).detections.flatMap(({ boundingBox }) =>
					boundingBox
						? [
								{
									x: tile.x + (boundingBox.originX * tile.width) / size.width,
									y: tile.y + (boundingBox.originY * tile.height) / size.height,
									width: (boundingBox.width * tile.width) / size.width,
									height: (boundingBox.height * tile.height) / size.height,
								},
							]
						: [],
				),
			);
			if (index < tiles.length - 1) {
				await deps.yieldToMain();
			}
		}
		return mergeFaces(tiles, found, image.width, image.height);
	} finally {
		for (const { canvas } of canvases.values()) {
			canvas.width = 0;
			canvas.height = 0;
		}
		image.close();
	}
}

function createYielder(): {
	yieldToMain: () => Promise<void>;
	close: () => void;
} {
	if (typeof MessageChannel === "function") {
		const channel = new MessageChannel();
		return {
			yieldToMain: () =>
				new Promise<void>((resolve) => {
					channel.port1.onmessage = () => resolve();
					channel.port2.postMessage(undefined);
				}),
			close: () => {
				channel.port1.onmessage = null;
				channel.port1.close();
				channel.port2.close();
			},
		};
	}
	return {
		yieldToMain: () => new Promise<void>((resolve) => setTimeout(resolve, 0)),
		close: () => {},
	};
}

export async function mediaPipeFaces(uri: string): Promise<Rect[]> {
	const detector = await faceDetector();
	const yielder = createYielder();
	try {
		return await runMediaPipeFaces(uri, {
			decode,
			createCanvas: (width, height) => new OffscreenCanvas(width, height),
			detect: (canvas) => detector.detect(canvas),
			yieldToMain: yielder.yieldToMain,
		});
	} finally {
		yielder.close();
	}
}
