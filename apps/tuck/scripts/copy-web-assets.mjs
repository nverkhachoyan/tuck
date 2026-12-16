// Copies the WebAssembly and models the web app loads into public/, so the app
// serves them itself rather than fetching them from CDNs.

import { copyFileSync, mkdirSync, rmSync } from "node:fs";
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

// Tesseract's worker picks one core by what the browser supports. The app never
// asks for the legacy engine, so only the LSTM engine's are needed.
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

// MediaPipe's FilesetResolver picks the SIMD build where the browser has SIMD.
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
// npm has neither model, so version 1 of each, from Google's MediaPipe models,
// is kept in the repository.
for (const model of ["blaze_face_full_range.tflite", "magic_touch.tflite"]) {
	copy(`modules/image-analysis/models/${model}`, `mediapipe/${model}`);
}

// The runtime's package exports none of these files. Clean the folder first so
// removed builds (such as the old Asyncify binary) aren't left behind in dist/.
rmSync(join(publicFolder, "onnxruntime"), { recursive: true, force: true });
const onnxRuntime = dirname(require.resolve("onnxruntime-web"));
for (const file of [
	"ort.jspi.bundle.min.mjs",
	"ort-wasm-simd-threaded.jspi.wasm",
	"ort.bundle.min.mjs",
	"ort-wasm-simd-threaded.jsep.wasm",
]) {
	copy(join(onnxRuntime, file), `onnxruntime/${file}`);
}
copy("modules/image-analysis/src/web/onnxWorker.js", "onnx-worker.js");
// An ONNX export of MobileSAM, from Acly/MobileSAM on Hugging Face.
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
copy("modules/image-analysis/src/web/maskHoles.js", "mask-holes.js");

// MI-GAN's generator, with its weights in half precision (docs/on-device-detection.md).
copy("modules/image-analysis/models/migan_fill.onnx", "migan/migan_fill.onnx");
copy("modules/image-analysis/src/web/holeFillWorker.js", "hole-fill-worker.js");

copy(
	"modules/image-analysis/models/u2netp.onnx",
	"salient-subject/u2netp.onnx",
);
copy(
	"modules/image-analysis/src/web/salientSubjectWorker.js",
	"salient-subject-worker.js",
);
