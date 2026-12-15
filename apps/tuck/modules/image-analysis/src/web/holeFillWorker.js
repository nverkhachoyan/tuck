// `copy-web-assets.mjs` serves this as it is, unbundled, as
// /hole-fill-worker.js, so it imports ONNX Runtime by its URL.
import * as ort from "/onnxruntime/ort.webgpu.bundle.min.mjs";

// As `mobileSamWorker.js` sets them up.
ort.env.wasm.wasmPaths = {
	wasm: "/onnxruntime/ort-wasm-simd-threaded.asyncify.wasm",
};
ort.env.wasm.numThreads = 1;

const SIDE = 512;
const COUNT = SIDE * SIDE;

let session = null;

function load() {
	session ??= ort.InferenceSession.create("/migan/migan_fill.onnx", {
		executionProviders: ["webgpu", "wasm"],
	}).catch((error) => {
		session = null;
		throw error;
	});
	return session;
}

// `pixels` is a square of RGBA whose alpha is 0 in the hole. Resolves to the
// square as MI-GAN paints it, hole and all.
async function fill(pixels) {
	// Whether each pixel is kept, less a half, then its colors from -1 to 1,
	// each in a plane of its own, with the hole blank.
	const planes = new Float32Array(COUNT * 4);
	for (let i = 0; i < COUNT; i++) {
		const kept = pixels[i * 4 + 3] !== 0;
		planes[i] = kept ? 0.5 : -0.5;
		if (!kept) continue;
		for (let channel = 0; channel < 3; channel++) {
			planes[(channel + 1) * COUNT + i] = pixels[i * 4 + channel] / 127.5 - 1;
		}
	}
	const input = new ort.Tensor("float32", planes, [1, 4, SIDE, SIDE]);
	let output;
	try {
		({ output } = await (await load()).run({ input }));
		const colors = output.data;
		// Clamped and rounded as it's written.
		const filled = new Uint8ClampedArray(COUNT * 4).fill(255);
		for (let i = 0; i < COUNT; i++) {
			for (let channel = 0; channel < 3; channel++) {
				filled[i * 4 + channel] = colors[channel * COUNT + i] * 127.5 + 127.5;
			}
		}
		return new Uint8Array(filled.buffer);
	} finally {
		input.dispose();
		output?.dispose();
	}
}

async function release() {
	const loaded = session;
	session = null;
	await (await loaded)?.release();
}

async function answer(data) {
	if (data.type === "release") {
		await release().catch(() => {});
		return;
	}
	try {
		const pixels = await fill(data.pixels);
		self.postMessage({ id: data.id, pixels }, [pixels.buffer]);
	} catch (error) {
		self.postMessage({ id: data.id, error: String(error?.message ?? error) });
	}
}

// One after the other: WebGPU sessions can't be made at the same time.
let last = Promise.resolve();
self.addEventListener("message", ({ data }) => {
	last = last.then(() => answer(data));
});
