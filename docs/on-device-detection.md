# On-Device Detection

Technical reference for `apps/tuck/modules/image-analysis/` (imported as `image-analysis`). Every model runs locally — no cloud APIs, CDN fetches, or telemetry.

## Platform Matrix

| Feature | iOS (Vision / Core ML) | Android (ML Kit / ORT) | Web (`public/` self-hosted) |
|---|---|---|---|
| **Faces** (`detectFaces`) | `VNDetectFaceRectanglesRequest` (+ tiles) | ML Kit (`minFaceSize: 0.02`) | MediaPipe `blaze_face_full_range` (+ tiles) |
| **Text** (`detectText`) | `VNRecognizeTextRequest` (lines + words) | ML Kit Text Recognition v2 (Latin) | `tesseract.js` (WASM + English traineddata) |
| **Subjects** (`subjectMask`) | `VNGenerateForegroundInstanceMaskRequest` (iOS 17+, device) | ML Kit Subject Segmentation (API 24+) | `onnxruntime-web`: U²-Net-p → MobileSAM (`IoU >= 0.70`), MagicTouch fallback |
| **Object selection** (`objectSelection`) | MobileSAM (Core ML encoder, CPU decoder) | MobileSAM (CPU) | MobileSAM in module worker (WebGPU or WASM) |
| **Fill** (`fillHole`) | MI-GAN (Core ML GPU) | MI-GAN (CPU) | MI-GAN in module worker (WebGPU or WASM) |

Except Fill, functions return document-space rectangles or grayscale masks (never pre-cut PNGs) so Skia applies masks non-destructively as undoable layers; native code normalizes EXIF orientation to upright pixels.

## Per-Feature Notes

- **Faces:** Vision/MediaPipe downscale the photo and miss small faces (~50 px), so `src/faceTiles.ts` runs overlapping half/quarter tiles beside the full image and merges boxes. Web scales tiles to ≤ 512 px longer side, then maps boxes back. ML Kit searches `minFaceSize: 0.02` without tiling. `blaze_face_full_range` v1 lives in `modules/image-analysis/models/` (not npm).
- **Text:** iOS returns lines and per-word ranges (`boundingBox(for:)`); Android ships only the Latin artifact (`com.google.android.gms:play-services-mlkit-text-recognition`); web `tesseract.js` is strong on screenshots, weaker on natural-scene signs.
- **Object selection (MobileSAM):**
  - Box prompts pass two corners (labels 2/3, no padding point) and use the first mask output (no grow/shrink). A box drawn during encoding waits for MobileSAM rather than center-point pick.
  - **Logit steepening:** Coverage uses `sigmoid(8 * logits)`, not plain `sigmoid(logits)`; without ×8, interior logits around `2.7` leave cutouts ~84% opaque and ghosts after subtraction.
  - **Hole filling:** `maskHoles.js`, `MaskHoles.swift`, `MaskHoles.kt` fill an enclosed unselected patch when half or more scores above −0.5, then make remaining enclosed see-through pixels solid (above −0.5 is speckle; below, mostly real gaps; exterior specks stay). Keep all three in sync; only web has tests.
  - **Small-object crop re-encode (`objectCrop.ts`):** When a dragged box's padded crop (10% longer side each side) is ≤ 50% of the photo's longer side, platforms crop full-res, encode to a temporary 1024×1024 tensor without evicting whole-image embeddings, decode in a mask capped at 2048 px long side, and composite back (fallback if empty). Tap/point picks stay whole-image.
  - Guided edge-sharpening filters are rejected (semi-transparent fur, bokeh blotches).
- **Heal (MI-GAN):**
  - **Loose strokes:** `brushedObject` (`useFillQueue.ts`) boxes strokes with 30% then 15% extra room for MobileSAM, taking the object if the brush covers half (or a quarter while 70% within). Prevents cutting off at the brush edge and keeps logos off shirts.
  - **Storage & privacy:** A PNG patch lives in the layer's `fills`, drawn over the photo and under its cut. Only `fillSelection` needs the model, so fills open/export without it. The original stays in the project/thumbnail and Find/Tap/Subjects still read it — fills hide nothing; use Redact for privacy.
  - **Steps:** `fillMath.ts` crops twice the selection's longer side (≥ 512 px), grows the hole 4%, and stretches to 512×512. Selections over 15% of the photo fill the middle a second time. `fillHole` takes/returns raw RGBA with alpha 0 marking the hole.
  - **Tint limit:** Each filled pixel's tint is clamped to the range found in the crop.
  - **Limits & cost:** 512×512 patches make large fills in large photos soft; shadows/reflections stay unless selected; busy scenes fill poorly. A 12 MP fill takes ~4.7 s on a Pixel 3a (2.6 s model), peaks ~880 MB; a 512×512 pixel loop costs ~0.1 s on Hermes (no JIT).
  - **Model lifetime:** `withHoleFiller` drops MobileSAM before a heal and MI-GAN after; MI-GAN reloads in ~0.2 s (M1 iPad < 0.1 s).
    - Android keeps MobileSAM until Heal closes (re-reading ~6 s; peak ~650→700 MB).
    - Web runs MobileSAM, MI-GAN, U²-Net-p in one shared `onnx-worker.js` worker (one WASM/WebGPU device) and keeps both while Heal is open; Cut's one-shot Heal releases MobileSAM first, then ends the worker.
    - iOS keeps neither (M1 iPad re-reads in < 0.4 s, saving 200–300 MB).
  - **Model:** `migan_fill.onnx` (14 MB), converted from Picsart's MI-GAN 512 Places2 weights (MIT); recipe in [#134](https://github.com/nverkhachoyan/tuck/issues/134). Bump `COREML_CACHE_KEY` metadata whenever the model changes.

## iOS Simulator Limitations

ML Kit has no arm64 iOS simulator slice (ruling out ML Kit on iOS). Apple Vision/Core ML on the simulator:

| Model / Request | Simulator status |
|---|---|
| `VNRecognizeTextRequest` / `VNDetectTextRectanglesRequest` | Works |
| `VNDetectFaceRectanglesRequest` | Fails on simulator GPU; works pinned to CPU |
| `VNGenerateForegroundInstanceMaskRequest` | Fails (simulator GPU only) — test on a real iPhone |
| MobileSAM Core ML encoder | Fails ("Unable to compute the prediction…") — test on a real iPhone |
| MI-GAN | Works, pinned to ONNX Runtime CPU provider |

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

- **iOS 16:** Minimum OS is 16.4; subject masks need iOS 17+. The module reports availability so the UI hides unsupported actions.
- **Android without Play services:** ML Kit requires Play services and post-install model downloads. The module reports availability; `app.plugin.js` declares `com.google.mlkit.vision.DEPENDENCIES`.
- **Self-hosted web assets:** Every WASM runtime and model is copied to `apps/tuck/public/` by `copy-web-assets.mjs` (never jsDelivr/Google Storage) for strict CSP and offline caching.

## Implementation Notes

- **ML Kit manifest merger:** `expo-dev-launcher` also sets `com.google.mlkit.vision.DEPENDENCIES` (`barcode_ui`), so declaring it in the module manifest causes merge conflicts. Add models to `MODELS` in `modules/image-analysis/app.plugin.js` (writes `tools:replace`).
- **MediaPipe on web:** Metro rejects dynamic `import()` with computed paths (all `@mediapipe/tasks-vision` builds). Load `public/mediapipe/vision_bundle.js` via `<script>` (global `Vision`), importing only TS types; MagicTouch v1 uses `InteractiveSegmenterLegacy`. Face detection decodes once, shrinks tiles to ≤ 512 px longer side, reuses one fixed-size `OffscreenCanvas` per tile size (resize breaks `detect` with `"ROI width and height must be > 0"`), clears before redrawing, yields between tiles.
- **Unbundled web workers:** `src/web/onnxWorker.js` and its model modules (`mobileSamWorker.js`, `salientSubjectWorker.js`, `holeFillWorker.js`, `maskHoles.js`) are plain JS copied to `public/` by `copy-web-assets.mjs` — re-run after editing. `onnxWorker.js` loads `ort.jspi.bundle.min.mjs` + `ort-wasm-simd-threaded.jspi.wasm` where `WebAssembly.Suspending` exists (Safari 27.2+, Chrome 137+), falling back to JSEP (`ort.bundle.min.mjs` + `ort-wasm-simd-threaded.jsep.wasm`), never Asyncify (see [GOTCHAS.md](./GOTCHAS.md); blocked by `invariants.test.ts`). Send `env.wasm.wasmPaths = { wasm }`; messages run sequentially; decoder warms once after encoding.
- **MobileSAM on Core ML (iOS):** Core ML splits dynamic shapes into slow subgraphs and allows ≤ 5D tensors. Fix the encoder ONNX at `1024×1024` (`make_dynamic_shape_fixed` + `onnxsim`) and rewrite TinyViT 6D window reshapes to 5D; all platforms pad to 1024×1024 with ImageNet mean. `ModelCacheDirectory` keys compiled models by `COREML_CACHE_KEY` (bump when the encoder changes); decoder stays on CPU.
- **ONNX Runtime on Android:** Disable the CPU memory arena (retains ~500 MB after encoding); keep default CPU provider/threads (XNNPACK measured slower/higher peak on Pixel 3a). Disable telemetry in `ObjectSelector`/`HoleFiller` and strip `ai.onnxruntime.TelemetryInitializer` in the module `AndroidManifest.xml` (starts an HTTP client before JS).
- **ML Kit usage logging:** ML Kit logs to Google Clearcut via `com.google.android.datatransport` with no opt-out. The module `AndroidManifest.xml` strips `TransportBackendDiscovery`, so `DefaultScheduler` drops events locally (`"Transport backend 'cct' is not registered"`). See [development.md](./development.md) for verifying both manifest strips in Release builds.
