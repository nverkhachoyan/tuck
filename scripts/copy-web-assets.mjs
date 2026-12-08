// Copy WebAssembly binaries and ML models into `public/` to avoid CDN fetches.

import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const publicFolder = join(process.cwd(), "public");

function copy(source, destination) {
	const path = join(publicFolder, destination);
	mkdirSync(join(path, ".."), { recursive: true });
	copyFileSync(source, path);
}

copy(
	require.resolve("canvaskit-wasm/bin/full/canvaskit.wasm", {
		paths: [require.resolve("react-native-skia")],
	}),
	"canvaskit.wasm",
);

// Copy only LSTM Tesseract cores because the app never uses the legacy engine.
copy(
	require.resolve("tesseract.js/dist/worker.min.js"),
	"tesseract/worker.min.js",
);
const tesseractCore = { paths: [require.resolve("tesseract.js")] };
for (const core of ["", "-simd", "-relaxedsimd"]) {
	const file = `tesseract-core${core}-lstm.wasm.js`;
	copy(
		require.resolve(`tesseract.js-core/${file}`, tesseractCore),
		`tesseract/${file}`,
	);
}
copy(
	require.resolve("@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz"),
	"tesseract/eng.traineddata.gz",
);

// Copy MediaPipe's script and WASM builds; models are checked into the repo.
const mediaPipeFiles = ["vision_bundle.js"];
for (const build of ["", "_nosimd"]) {
	mediaPipeFiles.push(
		`vision_wasm${build}_internal.js`,
		`vision_wasm${build}_internal.wasm`,
	);
}
for (const file of mediaPipeFiles) {
	copy(require.resolve(`@mediapipe/tasks-vision/${file}`), `mediapipe/${file}`);
}
for (const model of ["blaze_face_full_range.tflite", "magic_touch.tflite"]) {
	copy(`modules/image-analysis/models/${model}`, `mediapipe/${model}`);
}

// Resolve ONNX Runtime files from its main entry because it exports none.
const onnxRuntime = dirname(require.resolve("onnxruntime-web"));
for (const file of [
	"ort.webgpu.bundle.min.mjs",
	"ort-wasm-simd-threaded.asyncify.wasm",
]) {
	copy(join(onnxRuntime, file), `onnxruntime/${file}`);
}
for (const model of [
	"mobile_sam_image_encoder.onnx",
	"sam_mask_decoder_multi.onnx",
]) {
	copy(`modules/image-analysis/models/${model}`, `mobile-sam/${model}`);
}
copy(
	"modules/image-analysis/src/web/mobileSamWorker.js",
	"mobile-sam-worker.js",
);

copy(
	"modules/image-analysis/models/u2netp.onnx",
	"salient-subject/u2netp.onnx",
);
copy(
	"modules/image-analysis/src/web/salientSubjectWorker.js",
	"salient-subject-worker.js",
);
