// `copy-web-assets.mjs` serves this as it is, unbundled, as
// /mobile-sam-worker.js, so its imports are by their URLs.
import { fillMaskHoles } from "/mask-holes.js";
import * as ort from "/onnxruntime/ort.webgpu.bundle.min.mjs";

// Only the WebAssembly's address: a folder would have the bundle fetch the
// glue it already holds.
ort.env.wasm.wasmPaths = {
	wasm: "/onnxruntime/ort-wasm-simd-threaded.asyncify.wasm",
};
// The site isn't cross-origin isolated, so WebAssembly gets no threads.
ort.env.wasm.numThreads = 1;

// WebGPU where the browser has it, which encodes about three times faster.
const PROVIDERS = ["webgpu", "wasm"];
// Masks whose areas are this close to a smaller one's add nothing to grow to.
const SAME_AREA = 0.05;
// How much steeper than its sigmoid a mask's coverage rises at its edge. A box's
// mask can be unsure all through, and the sigmoid alone left a ghost of it.
const SHARPNESS = 8;

let sessions = null;
let encoded = null;

function load() {
	// One after the other: WebGPU sessions can't be made at the same time.
	sessions ??= (async () => [
		await ort.InferenceSession.create(
			"/mobile-sam/mobile_sam_image_encoder.onnx",
			{ executionProviders: PROVIDERS },
		),
		await ort.InferenceSession.create(
			"/mobile-sam/sam_mask_decoder_multi.onnx",
			{ executionProviders: PROVIDERS },
		),
	])().catch((error) => {
		sessions = null;
		throw error;
	});
	return sessions;
}

// The encoder takes a fixed square, so Core ML can run it on iOS, and normalizes
// it. SAM pads it with ImageNet's mean, which normalizes to nothing.
const SIDE = 1024;
const MEAN_R = 123.675;
const MEAN_G = 116.28;
const MEAN_B = 103.53;
const PAD_ROW = new Float32Array(SIDE * 3);
for (let i = 0; i < PAD_ROW.length; i += 3) {
	PAD_ROW[i] = MEAN_R;
	PAD_ROW[i + 1] = MEAN_G;
	PAD_ROW[i + 2] = MEAN_B;
}

// Steepened logits past ±LOGIT_REACH saturate to 0 or 255; 64 steps per unit
// keep error within 1 level in 255, matching Android's ObjectSelector table.
const LOGIT_REACH = 8;
const LOGIT_STEPS = 64;
const COVERAGE = new Uint8Array(2 * LOGIT_REACH * LOGIT_STEPS + 1);
for (let i = 0; i < COVERAGE.length; i++) {
	COVERAGE[i] = Math.round(255 / (1 + Math.exp(LOGIT_REACH - i / LOGIT_STEPS)));
}

const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const CRC_TABLE = (() => {
	const table = new Uint32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let k = 0; k < 8; k++) {
			c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		}
		table[n] = c >>> 0;
	}
	return table;
})();

function crc32(bytes, start, end) {
	let c = 0xffffffff;
	for (let i = start; i < end; i++) {
		c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
	}
	return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
	const out = new Uint8Array(12 + data.length);
	const view = new DataView(out.buffer);
	view.setUint32(0, data.length);
	out[4] = type.charCodeAt(0);
	out[5] = type.charCodeAt(1);
	out[6] = type.charCodeAt(2);
	out[7] = type.charCodeAt(3);
	out.set(data, 8);
	view.setUint32(8 + data.length, crc32(out, 4, 8 + data.length));
	return out;
}

const IEND_CHUNK = pngChunk("IEND", new Uint8Array(0));

async function runEncoder(image) {
	const { width, height } = image;
	const canvas = new OffscreenCanvas(width, height);
	const context = canvas.getContext("2d");
	context.drawImage(image, 0, 0);
	image.close();
	const pixels = context.getImageData(0, 0, width, height).data;
	const input = new Float32Array(SIDE * SIDE * 3);
	const rowStride = SIDE * 3;
	const rightPad =
		width < SIDE ? PAD_ROW.subarray(0, (SIDE - width) * 3) : null;
	for (let row = 0; row < height; row++) {
		let from = row * width * 4;
		let to = row * rowStride;
		for (let column = 0; column < width; column++, from += 4, to += 3) {
			input[to] = pixels[from];
			input[to + 1] = pixels[from + 1];
			input[to + 2] = pixels[from + 2];
		}
		if (rightPad) input.set(rightPad, to);
	}
	for (let row = height; row < SIDE; row++) {
		input.set(PAD_ROW, row * rowStride);
	}
	const [encoder] = await load();
	const tensor = new ort.Tensor("float32", input, [SIDE, SIDE, 3]);
	try {
		const output = await encoder.run({ input_image: tensor });
		return { embeddings: output.image_embeddings, width, height };
	} finally {
		tensor.dispose();
	}
}

async function encode(image) {
	encoded?.embeddings.dispose();
	encoded = null;
	encoded = await runEncoder(image);
	// WebGPU's first run of the decoder takes a second to set up, which
	// would otherwise come with the first tap.
	disposeAll(await decode(pointPrompt(encoded.width / 2, encoded.height / 2)));
}

// A point, and the padding point SAM's decoder expects without a box.
function pointPrompt(x, y) {
	return { coords: [x, y, 0, 0], labels: [1, -1] };
}

// A box, as its top left and bottom right corners, labelled as SAM's are.
function boxPrompt([left, top, right, bottom]) {
	return { coords: [left, top, right, bottom], labels: [2, 3] };
}

function disposeAll(output) {
	for (const tensor of Object.values(output)) tensor.dispose();
}

async function decodeWith(embeddings, width, height, { coords, labels }) {
	const [, decoder] = await load();
	const pointCoords = new ort.Tensor("float32", new Float32Array(coords), [
		1,
		labels.length,
		2,
	]);
	const pointLabels = new ort.Tensor("float32", new Float32Array(labels), [
		1,
		labels.length,
	]);
	const maskInput = new ort.Tensor(
		"float32",
		new Float32Array(256 * 256),
		[1, 1, 256, 256],
	);
	const hasMaskInput = new ort.Tensor("float32", new Float32Array([0]), [1]);
	const origImSize = new ort.Tensor(
		"float32",
		new Float32Array([height, width]),
		[2],
	);
	try {
		return await decoder.run({
			image_embeddings: embeddings,
			point_coords: pointCoords,
			point_labels: pointLabels,
			mask_input: maskInput,
			has_mask_input: hasMaskInput,
			orig_im_size: origImSize,
		});
	} finally {
		pointCoords.dispose();
		pointLabels.dispose();
		maskInput.dispose();
		hasMaskInput.dispose();
		origImSize.dispose();
	}
}

async function decode(prompt) {
	if (!encoded) throw new Error("No image is encoded");
	return decodeWith(encoded.embeddings, encoded.width, encoded.height, prompt);
}

function coverageMask(logits, width, height) {
	fillMaskHoles(logits, width, height);
	const size = width * height;
	const values = new Uint8ClampedArray(size);
	let area = 0;
	for (let i = 0; i < size; i++) {
		const logit = logits[i];
		if (logit > 0) area++;
		const scaled = SHARPNESS * logit;
		if (scaled <= -LOGIT_REACH) continue;
		if (scaled >= LOGIT_REACH) {
			values[i] = 255;
		} else {
			values[i] = COVERAGE[((scaled + LOGIT_REACH) * LOGIT_STEPS + 0.5) | 0];
		}
	}
	return { values, area };
}

// The decoder's first output is the one mask a box needs. For a point, the other
// three go from a part of the object to the whole.
async function select(data) {
	const box = data.box !== undefined;
	const output = await decode(
		box ? boxPrompt(data.box) : pointPrompt(data.x, data.y),
	);
	const { width, height } = encoded;
	const logits = output.masks.data;
	const scores = output.iou_predictions.data;
	const size = width * height;
	const masks = [];
	const outputs = box
		? [0]
		: Array.from({ length: output.masks.dims[1] - 1 }, (_, i) => i + 1);
	for (const index of outputs) {
		const { values, area } = coverageMask(
			logits.subarray(index * size, (index + 1) * size),
			width,
			height,
		);
		if (area > 0) masks.push({ values, area, score: scores[index] });
	}
	disposeAll(output);
	masks.sort((a, b) => a.area - b.area);
	const distinct = masks.filter(
		(mask, i) => i === 0 || mask.area > masks[i - 1].area * (1 + SAME_AREA),
	);
	let likeliest = 0;
	distinct.forEach((mask, i) => {
		if (mask.score > distinct[likeliest].score) likeliest = i;
	});
	return {
		masks: await Promise.all(
			distinct.map(({ values }) => encodePng(values, width, height)),
		),
		likeliest,
	};
}

// Leaves the whole image's encoding in place.
async function selectCrop({ image, box, outputWidth, outputHeight, paste }) {
	const crop = await runEncoder(image);
	let output;
	try {
		output = await decodeWith(
			crop.embeddings,
			paste.width,
			paste.height,
			boxPrompt(box),
		);
		const { values, area } = coverageMask(
			output.masks.data.subarray(0, paste.width * paste.height),
			paste.width,
			paste.height,
		);
		if (area === 0) return { masks: [], likeliest: 0 };
		const full = new Uint8ClampedArray(outputWidth * outputHeight);
		for (let row = 0; row < paste.height; row++) {
			full.set(
				values.subarray(row * paste.width, (row + 1) * paste.width),
				(paste.y + row) * outputWidth + paste.x,
			);
		}
		return {
			masks: [await encodePng(full, outputWidth, outputHeight)],
			likeliest: 0,
		};
	} finally {
		if (output) disposeAll(output);
		crop.embeddings.dispose();
	}
}

async function encodePng(values, width, height) {
	if (typeof CompressionStream === "function") {
		const stride = width + 1;
		const raw = new Uint8Array(stride * height);
		for (let row = 0; row < height; row++) {
			raw.set(
				values.subarray(row * width, (row + 1) * width),
				row * stride + 1,
			);
		}
		const stream = new CompressionStream("deflate");
		const writer = stream.writable.getWriter();
		writer.write(raw);
		writer.close();
		const compressed = new Uint8Array(
			await new Response(stream.readable).arrayBuffer(),
		);
		const ihdr = new Uint8Array(13);
		const view = new DataView(ihdr.buffer);
		view.setUint32(0, width);
		view.setUint32(4, height);
		ihdr[8] = 8;
		return new Blob(
			[
				PNG_SIGNATURE,
				pngChunk("IHDR", ihdr),
				pngChunk("IDAT", compressed),
				IEND_CHUNK,
			],
			{ type: "image/png" },
		);
	}
	const pixels = new ImageData(width, height);
	for (let i = 0; i < values.length; i++) {
		pixels.data[i * 4] = values[i];
		pixels.data[i * 4 + 1] = values[i];
		pixels.data[i * 4 + 2] = values[i];
		pixels.data[i * 4 + 3] = 255;
	}
	const canvas = new OffscreenCanvas(width, height);
	canvas.getContext("2d").putImageData(pixels, 0, 0);
	return canvas.convertToBlob({ type: "image/png" });
}

// One message at a time, so a tap waits for the encoding before it.
let queue = Promise.resolve();

self.addEventListener("message", ({ data }) => {
	queue = queue.then(async () => {
		try {
			if (data.type === "encode") {
				// `image` is an ImageBitmap no larger than the encoder's square.
				await encode(data.image);
				self.postMessage({ id: data.id });
			} else if (data.type === "select") {
				// A point (`x`, `y`) or `box`, in the encoded image's pixels.
				self.postMessage({ id: data.id, ...(await select(data)) });
			} else if (data.type === "selectCrop") {
				self.postMessage({ id: data.id, ...(await selectCrop(data)) });
			}
		} catch (error) {
			self.postMessage({ id: data.id, error: String(error?.message ?? error) });
		}
	});
});
