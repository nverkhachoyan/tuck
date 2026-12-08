import type * as Vision from "@mediapipe/tasks-vision";
import type { ImagePoint, SubjectMask } from "../ImageAnalysis.types";
import { ASSETS, decode, lazyTask } from "./mediaPipe";

// MagicTouch processes at 512 px, so capping input size avoids wasted memory.
const MAX_SIDE = 1024;
const SUBJECT_CONFIDENCE = 0.5;

// MagicTouch v1 runs only through `InteractiveSegmenterLegacy`.
const segmenter = lazyTask(
	(vision, fileset): Promise<Vision.InteractiveSegmenterLegacy> =>
		vision.InteractiveSegmenterLegacy.createFromOptions(fileset, {
			baseOptions: { modelAssetPath: `${ASSETS}/magic_touch.tflite` },
			outputConfidenceMasks: true,
			outputCategoryMask: false,
		}),
);

// Point-prompted fallback before MobileSAM finishes encoding.
export async function mediaPipeSubject(
	uri: string,
	at: ImagePoint | null,
): Promise<SubjectMask | null> {
	const image = await decode(uri);
	let canvas: OffscreenCanvas;
	try {
		const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
		canvas = new OffscreenCanvas(
			Math.round(image.width * scale),
			Math.round(image.height * scale),
		);
		const context = canvas.getContext("2d");
		if (!context) throw new Error("Couldn't draw the image");
		context.drawImage(image, 0, 0, canvas.width, canvas.height);
	} finally {
		image.close();
	}

	const result = (await segmenter()).segment(canvas, {
		keypoint: at ?? { x: 0.5, y: 0.5 },
	});
	try {
		// The last confidence mask is the subject category.
		const mask = result.confidenceMasks?.at(-1);
		if (!mask) throw new Error("MediaPipe returned no mask");
		return await encodeMask(mask.getAsFloat32Array(), mask.width, mask.height);
	} finally {
		result.close();
	}
}

async function encodeMask(
	confidences: Float32Array,
	width: number,
	height: number,
): Promise<SubjectMask | null> {
	const pixels = new ImageData(width, height);
	let found = false;
	for (let i = 0; i < confidences.length; i++) {
		const confidence = confidences[i];
		if (confidence >= SUBJECT_CONFIDENCE) found = true;
		const value = Math.round(Math.min(1, Math.max(0, confidence)) * 255);
		pixels.data[i * 4] = value;
		pixels.data[i * 4 + 1] = value;
		pixels.data[i * 4 + 2] = value;
		pixels.data[i * 4 + 3] = 255;
	}
	if (!found) return null;
	const canvas = new OffscreenCanvas(width, height);
	const context = canvas.getContext("2d");
	if (!context) throw new Error("Couldn't draw the mask");
	context.putImageData(pixels, 0, 0);
	const blob = await canvas.convertToBlob({ type: "image/png" });
	return { uri: URL.createObjectURL(blob), width, height };
}
