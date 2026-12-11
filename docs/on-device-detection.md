# On-Device Detection

Technical reference for `apps/tuck/modules/image-analysis/` (imported as `image-analysis`). Every detection model runs locally on the device — no cloud APIs, no third-party CDN fetches, and no telemetry.

## Platform Matrix

| Feature | iOS (Apple Vision / Core ML) | Android (ML Kit / ORT) | Web (`public/` self-hosted) |
|---|---|---|---|
| **Faces** (`detectFaces`) | `VNDetectFaceRectanglesRequest` (+ tiles) | ML Kit Face Detection (`minFaceSize: 0.02`) | MediaPipe Face Detector (`blaze_face_full_range`, + tiles) |
| **Text** (`detectText`) | `VNRecognizeTextRequest` (lines + words) | ML Kit Text Recognition v2 (Latin) | `tesseract.js` (WASM + English traineddata) |
| **Subjects / Remove BG** (`subjectMask`) | `VNGenerateForegroundInstanceMaskRequest` (iOS 17+, device only) | ML Kit Subject Segmentation (API 24+, Play services) | Two-stage `onnxruntime-web`: U²-Net-p (`u2netp.onnx`, 4.6 MB) → MobileSAM refinement (`IoU >= 0.70`, else U²-Net-p); MediaPipe MagicTouch (`magic_touch.tflite`) for early point fallback |
| **Object selection** (`objectSelection`) | MobileSAM via ONNX Runtime (Core ML encoder, CPU decoder) | MobileSAM via ONNX Runtime (CPU) | MobileSAM via `onnxruntime-web` module worker (WebGPU or WASM) |

All functions return document-space rectangles or grayscale masks (never pre-cut PNGs), so Skia applies masks non-destructively and detections become ordinary undoable layers. Native implementations normalize EXIF orientation so coordinates are always in upright image pixels.

## Per-Feature Notes

- **Faces (tiling):** Apple Vision and MediaPipe downscale the whole photo and miss small faces (~50 px) in group shots, so `src/faceTiles.ts` runs overlapping half/quarter tiles alongside the full image and merges boxes. ML Kit already searches down to `minFaceSize: 0.02` on the full image without tiling. `blaze_face_full_range` v1 is checked into `modules/image-analysis/models/` (not published on npm).
- **Text:** iOS returns lines and per-word ranges (`boundingBox(for:)`). Android includes only the Latin artifact (`com.google.android.gms:play-services-mlkit-text-recognition`). Web uses `tesseract.js` (strong on screenshots, weaker on natural-scene signs).
- **Object selection (MobileSAM):**
  - Box prompts pass two corners (labels 2 and 3, no padding point) and use the decoder's first mask output (no multi-scale grow/shrink after a box). A box drawn while the encoder is still running waits for MobileSAM rather than falling back to a center-point subject pick.
  - **Logit steepening:** Mask coverage uses `sigmoid(8 * logits)` rather than plain `sigmoid(logits)`. Without ×8 scaling, interior logits around `2.7` leave cutouts semi-transparent (~84%) and leave ghosts after subtraction.
  - **Small-object crop re-encode (`objectCrop.ts`):** When a dragged box's padded crop (10% of the box's longer side on all sides) is ≤ 50% of the photo's longer side, all three platforms crop the full-resolution photo, encode the crop into a temporary 1024×1024 tensor without evicting whole-image embeddings, decode straight into the crop inside a mask capped at 2048 px on its long side, and composite it back (falling back to the whole-image pass if empty). Tap/point picks stay on the whole-image pass to avoid clipping thin features or mixing resolutions across Smaller/Larger steps.
  - A guided filter for edge sharpening was tested and rejected (made low-contrast fur/hair semi-transparent and pulled blotches from bokeh).

## iOS Simulator Limitations

ML Kit has no arm64 iOS simulator slice (ruling out ML Kit on iOS altogether). Apple Vision and Core ML behave as follows on the iOS simulator:

| Model / Request | Simulator status |
|---|---|
| `VNRecognizeTextRequest` / `VNDetectTextRectanglesRequest` | Works |
| `VNDetectFaceRectanglesRequest` | Fails on simulator GPU; works when pinned to CPU (below) |
| `VNGenerateForegroundInstanceMaskRequest` | Fails (simulator GPU only) — test on a real iPhone |
| MobileSAM Core ML encoder | Fails ("Unable to compute the prediction…") — test on a real iPhone |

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
- **MediaPipe on web:** Metro rejects dynamic `import()` with computed paths (present in all `@mediapipe/tasks-vision` builds). The web adapter loads `public/mediapipe/vision_bundle.js` via `<script>` (global `Vision`), importing only TypeScript types. MagicTouch v1 runs via `InteractiveSegmenterLegacy`. Give each face tile its own canvas (`detect` fails on a resized canvas with `"ROI width and height must be > 0"`).
- **Unbundled web workers:** `src/web/mobileSamWorker.js` and `src/web/salientSubjectWorker.js` are plain JS module workers copied to `public/` by `copy-web-assets.mjs` — re-run the copy script after editing them. `onnxruntime-web`'s `.bundle` build includes its WASM glue, so pass `env.wasm.wasmPaths = { wasm }`. Create WebGPU sessions sequentially (concurrent creation throws), and warm the decoder once after encoding.
- **MobileSAM on Core ML (iOS):** Core ML partitions dynamic shapes into dozens of slow subgraphs and supports at most 5D tensors. The encoder ONNX is fixed at `1024×1024` (`make_dynamic_shape_fixed` + `onnxsim`) with TinyViT's 6D window reshapes rewritten to 5D; all platforms pad images to 1024×1024 with ImageNet mean. `ModelCacheDirectory` keys the compiled Core ML model by `COREML_CACHE_KEY` metadata so recompilation doesn't happen on every install — bump `COREML_CACHE_KEY` whenever the encoder model changes. The decoder stays on CPU (dynamic `orig_im_size`).
- **ONNX Runtime on Android:** Disable the CPU memory arena (otherwise it retains ~500 MB after encoding). Disable telemetry in `ObjectSelector` *and* strip `ai.onnxruntime.TelemetryInitializer` in `modules/image-analysis/android/src/main/AndroidManifest.xml` (it starts an HTTP client before JS runs).
- **ML Kit usage logging on Android:** ML Kit logs feature usage to Google Clearcut via `com.google.android.datatransport` with no opt-out API. `modules/image-analysis/android/src/main/AndroidManifest.xml` strips `TransportBackendDiscovery`, causing `DefaultScheduler` to drop events locally (`"Transport backend 'cct' is not registered"`). See [development.md](./development.md) for verifying both manifest strips in Release builds.
