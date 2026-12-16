# On-Device Detection

Technical reference for `apps/tuck/modules/image-analysis/` (imported as `image-analysis`). Every detection model runs locally on the device — no cloud APIs, no third-party CDN fetches, and no telemetry.

## Platform Matrix

| Feature | iOS (Apple Vision / Core ML) | Android (ML Kit / ORT) | Web (`public/` self-hosted) |
|---|---|---|---|
| **Faces** (`detectFaces`) | `VNDetectFaceRectanglesRequest` (+ tiles) | ML Kit Face Detection (`minFaceSize: 0.02`) | MediaPipe Face Detector (`blaze_face_full_range`, + tiles) |
| **Text** (`detectText`) | `VNRecognizeTextRequest` (lines + words) | ML Kit Text Recognition v2 (Latin) | `tesseract.js` (WASM + English traineddata) |
| **Subjects / Remove BG** (`subjectMask`) | `VNGenerateForegroundInstanceMaskRequest` (iOS 17+, device only) | ML Kit Subject Segmentation (API 24+, Play services) | Two-stage `onnxruntime-web`: U²-Net-p (`u2netp.onnx`, 4.6 MB) → MobileSAM refinement (`IoU >= 0.70`, else U²-Net-p); MediaPipe MagicTouch (`magic_touch.tflite`) for early point fallback |
| **Object selection** (`objectSelection`) | MobileSAM via ONNX Runtime (Core ML encoder, CPU decoder) | MobileSAM via ONNX Runtime (CPU) | MobileSAM via `onnxruntime-web` module worker (WebGPU or WASM) |
| **Fill** (`fillHole`) | MI-GAN via ONNX Runtime (Core ML on the GPU) | MI-GAN via ONNX Runtime (CPU) | MI-GAN via `onnxruntime-web` module worker (WebGPU or WASM) |

Except for Fill, all functions return document-space rectangles or grayscale masks (never pre-cut PNGs), so Skia applies masks non-destructively and detections become ordinary undoable layers. Native implementations normalize EXIF orientation so coordinates are always in upright image pixels.

## Per-Feature Notes

- **Faces (tiling):** Apple Vision and MediaPipe downscale the whole photo and miss small faces (~50 px) in group shots, so `src/faceTiles.ts` runs overlapping half/quarter tiles alongside the full image and merges boxes. On web, each tile is scaled down to at most 512 px on its longer side (preserving aspect ratio) before detection and boxes are scaled back to photo pixels. ML Kit already searches down to `minFaceSize: 0.02` on the full image without tiling. `blaze_face_full_range` v1 is checked into `modules/image-analysis/models/` (not published on npm).
- **Text:** iOS returns lines and per-word ranges (`boundingBox(for:)`). Android includes only the Latin artifact (`com.google.android.gms:play-services-mlkit-text-recognition`). Web uses `tesseract.js` (strong on screenshots, weaker on natural-scene signs).
- **Object selection (MobileSAM):**
  - Box prompts pass two corners (labels 2 and 3, no padding point) and use the decoder's first mask output (no multi-scale grow/shrink after a box). A box drawn while the encoder is still running waits for MobileSAM rather than falling back to a center-point subject pick.
  - **Logit steepening:** Mask coverage uses `sigmoid(8 * logits)` rather than plain `sigmoid(logits)`. Without ×8 scaling, interior logits around `2.7` leave cutouts semi-transparent (~84%) and leave ghosts after subtraction.
  - **Hole filling (`maskHoles.js`, `MaskHoles.swift`, `MaskHoles.kt`):** Larger objects come back speckled with holes, so an enclosed patch of unselected pixels is filled when half or more of it scores above −0.5, then any see-through pixels left enclosed are made solid. The line comes from 3,384 masks over 29 photos: above it every patch viewed was speckle, and below it most were real gaps, such as a handle or the space under an arm. Size doesn't tell them apart, since a patch of 69,000 pixels was speckle. Specks outside the object stay: dropping them took real parts with it. Keep the three versions the same; only the web one has tests.
  - **Small-object crop re-encode (`objectCrop.ts`):** When a dragged box's padded crop (10% of the box's longer side on all sides) is ≤ 50% of the photo's longer side, all three platforms crop the full-resolution photo, encode the crop into a temporary 1024×1024 tensor without evicting whole-image embeddings, decode straight into the crop inside a mask capped at 2048 px on its long side, and composite it back (falling back to the whole-image pass if empty). Tap/point picks stay on the whole-image pass to avoid clipping thin features or mixing resolutions across Smaller/Larger steps.
  - A guided filter for edge sharpening was tested and rejected (made low-contrast fur/hair semi-transparent and pulled blotches from bokeh).
- **Fill (MI-GAN):** Cut's Fill paints in what was probably behind the selection, and the Fill tool behind what's brushed over.
  - **Loose strokes:** whatever the brush misses stays behind, and the model builds on it, so the Fill tool fills the whole object too. `brushedObject` (`useFillQueue.ts`) boxes the strokes with 30% more room (then 15%) for MobileSAM, and takes the object if the brush covers half of it, or a quarter while keeping to it 70% (`brushesObject`). Tuned on 14 strokes over 13 photos: without the extra room the object ends where the brush does, and a logo must not take the shirt with it.
  - **What's stored:** a PNG patch in the photo layer's `fills`, drawn over the photo and under its cut. Nothing but `fillSelection` needs the model, so projects with fills keep opening and exporting without it. The original photo is still in the project and the layer thumbnail, and Find, Tap, and Subjects still read it: a fill hides nothing, so use Redact for anything private.
  - **Steps:** `fillMath.ts` crops twice the selection's longer side (at least 512 px), grows the hole by 4%, and stretches the crop to the model's 512×512. A selection over 15% of the photo has its middle filled a second time. `fillHole` takes and returns raw RGBA, with alpha 0 marking the hole.
  - **Tint limit:** the model can paint a blue streak into a sepia photo, so each filled pixel's tint is held to the range found in the crop.
  - **Limits:** patches are 512×512 over the whole crop, so large fills in large photos are soft. Shadows and reflections stay unless they're selected, and busy scenes such as crowds fill poorly.
  - **Cost:** on a Pixel 3a with a 12 MP photo, a fill takes 4.7 s (2.6 s in the model) and the app peaks near 880 MB. Hermes has no JIT, so a loop over all 512×512 pixels costs about 0.1 s there: time changes to `fillMath.ts` on an old phone.
  - **When the models are loaded:** `withHoleFiller` lets go of MobileSAM before a fill and of MI-GAN after it, so a phone needn't hold both. Loading MI-GAN takes about 0.2 s on a Pixel 3a and 0.1 s on an M1 iPad, so keeping it isn't worth its memory. In the Fill tool:
    - **Android** keeps MobileSAM, and what it read of the photo, until the tool closes: reading it again takes a Pixel 3a 6 s, which a quick second stroke waits for (14 s instead of 20 s with it kept). The peak goes from about 650 to 700 MB.
    - **Web** runs MobileSAM, MI-GAN, and U²-Net-p in one shared worker (`onnx-worker.js`, one WASM instance and WebGPU device), and while Fill is open keeps both MobileSAM and MI-GAN until the tool closes (releasing and recreating MI-GAN on WebGPU churned GPU buffers without lowering peak memory). Cut's one-shot Fill releases MobileSAM in-worker before MI-GAN runs, then ends the worker when done.
    - **iOS keeps neither:** an M1 iPad reads the photo again in under 0.4 s, so keeping MobileSAM saved nothing and cost 200–300 MB.
  - **Model:** `migan_fill.onnx` (14 MB) was converted from Picsart's MI-GAN 512 Places2 weights, published under MIT; the recipe is in [#134](https://github.com/nverkhachoyan/tuck/issues/134). Change `COREML_CACHE_KEY` in its metadata whenever the model changes.

## iOS Simulator Limitations

ML Kit has no arm64 iOS simulator slice (ruling out ML Kit on iOS altogether). Apple Vision and Core ML behave as follows on the iOS simulator:

| Model / Request | Simulator status |
|---|---|
| `VNRecognizeTextRequest` / `VNDetectTextRectanglesRequest` | Works |
| `VNDetectFaceRectanglesRequest` | Fails on simulator GPU; works when pinned to CPU (below) |
| `VNGenerateForegroundInstanceMaskRequest` | Fails (simulator GPU only) — test on a real iPhone |
| MobileSAM Core ML encoder | Fails ("Unable to compute the prediction…") — test on a real iPhone |
| MI-GAN | Works, pinned to ONNX Runtime's CPU provider |

Pin Vision face requests to CPU on the simulator:

```swift
#if targetEnvironment(simulator)
if let devices = try? request.supportedComputeStageDevices {
	for (stage, list) in devices {
		if let cpu = list.first(where: { if case .cpu = $0 { true } else { false } }) {
			request.setComputeDevice(cpu, for: stage)
		}
	}
}
#endif
```

## Platform Constraints

- **iOS 16:** Minimum OS is iOS 16.4, while subject masks require iOS 17+. The module reports availability so the UI hides unsupported actions on iOS 16 rather than raising the deployment target.
- **Android without Google Play services:** ML Kit requires Play services and downloads models post-install. The module reports availability, and `app.plugin.js` declares `com.google.mlkit.vision.DEPENDENCIES` so models download at install time.
- **Self-hosted web assets:** Every WASM runtime and model is copied to `apps/tuck/public/` by `copy-web-assets.mjs` (never loaded from jsDelivr or Google Storage) so detection respects the strict CSP and works offline once cached by the service worker.

## Implementation Notes

- **ML Kit manifest merger:** `expo-dev-launcher` also sets `com.google.mlkit.vision.DEPENDENCIES` (`barcode_ui`), causing manifest merge conflicts if declared inside the module's `AndroidManifest.xml`. Add new ML Kit models to `MODELS` in `modules/image-analysis/app.plugin.js` (which writes `tools:replace`).
- **MediaPipe on web:** Metro rejects dynamic `import()` with computed paths (present in all `@mediapipe/tasks-vision` builds). The web adapter loads `public/mediapipe/vision_bundle.js` via `<script>` (global `Vision`), importing only TypeScript types. MagicTouch v1 runs via `InteractiveSegmenterLegacy`. Face detection decodes the photo once, shrinks tiles to at most 512 px on their longer side (192–384 px lost faces on group photos while 512 px matched or beat full-size recall), reuses one fixed-size `OffscreenCanvas` per scaled tile size (`detect` fails on a resized canvas with `"ROI width and height must be > 0"`), clears reused canvases before redrawing, and yields to the main thread between tiles so the page can paint.
- **Unbundled web workers:** `src/web/onnxWorker.js` and the model modules it imports (`mobileSamWorker.js`, `salientSubjectWorker.js`, `holeFillWorker.js`, `maskHoles.js`) are plain JS modules copied to `public/` by `copy-web-assets.mjs` — re-run the copy script after editing them. `onnxWorker.js` loads `ort.jspi.bundle.min.mjs` + `ort-wasm-simd-threaded.jspi.wasm` where `WebAssembly.Suspending` is available (Safari 27.2+, Chrome 137+) and falls back to `ort.bundle.min.mjs` + `ort-wasm-simd-threaded.jsep.wasm` elsewhere — never the Asyncify build, which adds ~1.5 GB per worker in WebKit's WASM compiler ([GOTCHAS.md](./GOTCHAS.md)). Both `.bundle` builds include their WASM glue, so pass `env.wasm.wasmPaths = { wasm }`. Messages run sequentially (concurrent WebGPU session creation throws), and the decoder is warmed once after encoding.
- **MobileSAM on Core ML (iOS):** Core ML partitions dynamic shapes into dozens of slow subgraphs and supports at most 5D tensors. The encoder ONNX is fixed at `1024×1024` (`make_dynamic_shape_fixed` + `onnxsim`) with TinyViT's 6D window reshapes rewritten to 5D; all platforms pad images to 1024×1024 with ImageNet mean. `ModelCacheDirectory` keys the compiled Core ML model by `COREML_CACHE_KEY` metadata so recompilation doesn't happen on every install — bump `COREML_CACHE_KEY` whenever the encoder model changes. The decoder stays on CPU (dynamic `orig_im_size`).
- **ONNX Runtime on Android:** Disable the CPU memory arena (otherwise it retains ~500 MB after encoding). Keep the default CPU provider and thread count: on a Pixel 3a, XNNPACK encoded 2.4 to 2.8 times slower with a higher peak, and 1, 2, or 4 threads were slower too. Newer phones weren't measured. Disable telemetry in `ObjectSelector` and `HoleFiller` *and* strip `ai.onnxruntime.TelemetryInitializer` in `modules/image-analysis/android/src/main/AndroidManifest.xml` (it starts an HTTP client before JS runs).
- **ML Kit usage logging on Android:** ML Kit logs feature usage to Google Clearcut via `com.google.android.datatransport` with no opt-out API. `modules/image-analysis/android/src/main/AndroidManifest.xml` strips `TransportBackendDiscovery`, causing `DefaultScheduler` to drop events locally (`"Transport backend 'cct' is not registered"`). See [development.md](./development.md) for verifying both manifest strips in Release builds.
