// `copy-web-assets.mjs` serves this and the model modules it imports unbundled
// in public/, so imports use their root URLs.
import { fillHole, releaseHoleFill } from "/hole-fill-worker.js";
import {
	encode,
	releaseObjects,
	select,
	selectCrop,
} from "/mobile-sam-worker.js";
import { releaseSalient, segmentSalient } from "/salient-subject-worker.js";

// All ONNX models share one worker, WASM instance, and WebGPU device so
// switching between MobileSAM, MI-GAN, and U²-Net-p doesn't duplicate WebGPU
// buffer pools or leave Safari freeing ended workers late.
//
// JSPI avoids Emscripten's Asyncify instrumentation, which blows up WebKit's
// WASM compiler (over 1.5 GB per worker in Safari). Browsers without JSPI fall
// back to JSEP instead of Asyncify.
let ortPromise = null;

function loadOrt() {
	ortPromise ??= (async () => {
		const hasJspi = typeof WebAssembly.Suspending === "function";
		const ort = await import(
			hasJspi
				? "/onnxruntime/ort.jspi.bundle.min.mjs"
				: "/onnxruntime/ort.bundle.min.mjs"
		);
		// Only the WebAssembly's address: a folder would have the bundle fetch the
		// glue it already holds.
		ort.env.wasm.wasmPaths = {
			wasm: hasJspi
				? "/onnxruntime/ort-wasm-simd-threaded.jspi.wasm"
				: "/onnxruntime/ort-wasm-simd-threaded.jsep.wasm",
		};
		// The site isn't cross-origin isolated, so WebAssembly gets no threads.
		ort.env.wasm.numThreads = 1;
		return ort;
	})().catch((error) => {
		ortPromise = null;
		throw error;
	});
	return ortPromise;
}

async function handle(data) {
	switch (data.type) {
		case "encode":
			await encode(await loadOrt(), data.image);
			return {};
		case "select":
			return select(await loadOrt(), data);
		case "selectCrop":
			return selectCrop(await loadOrt(), data);
		case "releaseObjects":
			await releaseObjects();
			return null;
		case "fill": {
			const pixels = await fillHole(await loadOrt(), data.pixels);
			return { reply: { pixels }, transfer: [pixels.buffer] };
		}
		case "releaseHoleFill":
			await releaseHoleFill();
			return null;
		case "segment": {
			const { probs, side } = await segmentSalient(await loadOrt(), data.image);
			return { reply: { probs, side }, transfer: [probs.buffer] };
		}
		case "releaseSalient":
			await releaseSalient();
			return null;
		default:
			throw new Error(`Unknown worker message: ${data.type}`);
	}
}

// One message at a time: WebGPU sessions can't be created concurrently, and a
// tap waits for the encoding queued ahead of it.
let queue = Promise.resolve();

self.addEventListener("message", ({ data }) => {
	queue = queue.then(async () => {
		if (data.id === undefined) {
			await handle(data).catch(() => {});
			return;
		}
		try {
			const result = await handle(data);
			if (result && "transfer" in result) {
				self.postMessage({ id: data.id, ...result.reply }, result.transfer);
			} else {
				self.postMessage({ id: data.id, ...result });
			}
		} catch (error) {
			self.postMessage({ id: data.id, error: String(error?.message ?? error) });
		}
	});
});
