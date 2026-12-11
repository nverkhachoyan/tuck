# On-device detection

Research into three features, done in September 2026:

* Detect faces, so they can be redacted in one step.
* Detect text, so it can be redacted in one step.
* Remove a photo's background.

Everything must run on the device. No external APIs, no cloud inference, and no photo ever leaves the phone or the browser.

## Recommendation

On iOS and Android, don't install a third-party package. Write one local Expo module over the platforms' own tools: Apple Vision on iOS and Google ML Kit on Android. On web, use two libraries: `@mediapipe/tasks-vision` and `tesseract.js`.

No single dependency covers all three features. The closest, `react-native-nitro-vision-kit`, does background removal and text but not faces, needs iOS 18 for text, and has no web version. On web, MediaPipe covers faces and background removal but has no text recognition.

So one module, `apps/tuck/modules/image-analysis/`, covers all three features. They need the same development build, so faces and text cost little extra alongside background removal.

## Dependencies

### Native (iOS and Android)

1. **A local Expo module**, `apps/tuck/modules/image-analysis/`, with three functions:
   * `detectFaces(uri)` returns a rectangle in image pixels for every face.
   * `detectText(uri)` returns a rectangle in image pixels for every line, and for every word in it.
   * `subjectMask(uri, point)` writes a grayscale mask and returns its URI and size.

   iOS uses the Vision framework, which ships with the OS: no npm packages or CocoaPods. Android adds three Gradle artifacts, each a model Google Play services downloads on its own:
   * `com.google.android.gms:play-services-mlkit-face-detection` (about 800 KB added to the app)
   * `com.google.android.gms:play-services-mlkit-text-recognition` (Latin script, about 260 KB)
   * `com.google.android.gms:play-services-mlkit-subject-segmentation` (beta, about 200 KB)
2. **`expo-dev-client`**, since the app leaves Expo Go once it has a native module.

### Web

3. **`@mediapipe/tasks-vision`** (Apache 2.0), for faces and background removal. Both share one WebAssembly runtime of about 11.8 MB.
4. **`tesseract.js`** (Apache 2.0), for text: about 2.9 MB of WebAssembly, plus about 3 MB of English language data.

Serve every WebAssembly file and model from the app's own `apps/tuck/public/` folder, not the libraries' default CDNs (jsDelivr and Google's storage). Then the page makes no third-party requests, and detection works offline once cached. MediaPipe takes the paths in `FilesetResolver.forVisionTasks` and each task's `modelAssetPath`; Tesseract takes `workerPath`, `corePath`, and `langPath`.

## Per feature

| | iOS: Apple Vision | Android: ML Kit | Web |
|---|---|---|---|
| Faces | `VNDetectFaceRectanglesRequest` | Face detection | MediaPipe Face Detector, full-range model |
| Text | `VNRecognizeTextRequest` | Text recognition v2 | `tesseract.js` |
| Background | `VNGenerateForegroundInstanceMaskRequest` (iOS 17+) | Subject segmentation | U²-Net-p → MobileSAM (`onnxruntime-web`) for automatic Remove BG; MediaPipe MagicTouch for point fallback |

### Faces

* **iOS:** `VNDetectFaceRectanglesRequest` returns every face's box. On the simulator it needs to be pinned to the CPU (see below).
* **Android:** ML Kit face detection returns every face's box. Google advises faces of at least 100×100 pixels, and its default `minFaceSize` is 0.1 (a head a tenth of the image's width), so lower it for group photos. If ML Kit misses too many small faces, MediaPipe's Android tasks run the same full-range model as web.
* **Web:** MediaPipe's Face Detector with **`blaze_face_full_range`** (1.1 MB). Its default short-range model (230 KB) is built for selfies from a front camera and misses the small faces in group photos and back-camera shots. The sparse full-range model its docs describe isn't published (a 404 in September 2026).

Tried on three photos with 9 to 36 faces, 3000 pixels wide (September 2026), Vision and MediaPipe found no faces in a group photo whose faces are about 50 pixels wide, since each looks at the image shrunk to a few hundred pixels. Looking at overlapping tiles too (half and a quarter of the longer side) found 31 on iOS and 25 on web. ML Kit with `minFaceSize` 0.02 found 36 in the whole image, and tiling it only made it seven times slower. The full-range model isn't on npm (`@mediapipe/tasks-vision` ships only the WebAssembly, and the deprecated `@mediapipe/face_detection`'s copy lacks the metadata the Tasks API reads), so version 1 is kept in the repository at `apps/tuck/modules/image-analysis/models/`.

### Text

* **iOS:** `VNRecognizeTextRequest` returns each line, and `boundingBox(for:)` returns the box of any range of it, so words can be redacted on their own.
* **Android:** ML Kit text recognition v2 returns blocks, lines, elements (words), and symbols, each with a box and corner points. Google advises characters of at least 16×16 pixels. Add only the Latin script; each other script is its own artifact.
* **Web:** `tesseract.js` returns blocks, paragraphs, lines, words, and symbols with boxes. It's strongest on screenshots, the main case for redaction, and weaker on text in photos (signs, license plates). If that matters, `ppu-paddle-ocr` (PaddleOCR on ONNX Runtime) detects text in photos better, but pulls in opencv.js (13 MB) and ONNX Runtime Web.

### Background removal

* **iOS:** `VNGenerateForegroundInstanceMaskRequest` separates every prominent subject (people, animals, objects) and returns a mask. It needs iOS 17, and only runs on a real device.
* **Android:** ML Kit subject segmentation returns a foreground confidence mask, or one per subject. It's in beta, needs Android API 24, and wants images of at least 512×512 pixels.
* **Web:** Automatic Remove BG and Cut → Subjects (`at === null`) run a two-stage pipeline in `onnxruntime-web`: **U²-Net-p** (`u2netp.onnx`, 4.6 MB, Apache-2.0) locates salient subjects anywhere in the frame and returns null on empty scenes, then the shared **MobileSAM** worker refines each merged subject box (using `planObjectCrop` at up to 2048 px for small subjects, or the 1024 px whole-image pass for large ones), falling back to U²-Net-p's mask if MobileSAM fails or disagrees (`IoU < 0.70`). Point-prompted fallback (`at !== null`, before MobileSAM finishes encoding) stays on MediaPipe's Interactive Segmenter with **MagicTouch** (`magic_touch.tflite`, 6.2 MB). Stock 1024×1024 `BiRefNet_lite` ONNX fails in `onnxruntime-web` (11 storage buffers > WebGPU's 10-buffer limit on M1; `std::bad_alloc` on WASM), while the 512×512 FP16 export (`studioludens/birefnet-lite-512`, 98.5 MB, MIT) gives sharper edges on large subjects but suppresses small off-center landscape subjects and costs ~1.5 s WebGPU / ~5.8 s WASM.

Built (September 2026) with MagicTouch version 1 (`magic_touch.tflite`, 6.2 MB) through `InteractiveSegmenterLegacy`, with the point at the photo's center. `@mediapipe/tasks-vision` 1.0 also has a new `InteractiveSegmenter` for version 2 of MagicTouch (`interactive_segmentation.task`), which takes strokes, including a lasso, but is a 30 MB download; try it if version 1's edges aren't good enough. On two animal portraits, version 1 found each subject in under half a second with soft edges and a faint fringe of the background's color.

Return a mask, not a cutout. Skia applies the mask to the image layer, so the original photo stays untouched and a cutout can be refined or undone like a crop or an adjustment. Every native background-removal package reviewed returns a finished PNG with the background already gone.

### Selecting objects

Added after this research (October 2026): Cut's Tap selects the object at a tap, or inside a box dragged around it, with MobileSAM, run with ONNX Runtime on every platform (Core ML on iOS, the CPU on Android, and a module worker with WebGPU or WebAssembly on web), alongside the subject masks above. `apps/tuck/modules/image-analysis/src/objectSelection.ts` and its `.web.ts` are its entry points; [Implementation notes](#implementation-notes) records how the models were prepared and what each platform needs.

A box goes to the decoder as its two corners, labelled 2 and 3, with no padding point, and gets one mask: the decoder's first output, the one it gives when told not to guess. On web (November 2026) its other three outputs scored higher on some boxes but drew the same object, within a few percent of its area, so there's no grow and shrink after a box. A box drawn while Segment Anything is still reading the image waits for it, showing that it's finding the object, rather than picking the subject at its center: the center of a box is often not what it boxes. Only if reading fails, or the device can't select objects, does a box fall back to the subject at its center. A tap that early still picks the subject under it.

A mask's coverage is the sigmoid of eight times its logits, not of the logits themselves. On an iPhone 17 Pro Max (November 2026) a box around one of several people got logits no higher than 2.7 inside, so at their plain sigmoid no pixel was fully covered: an Adds left the person about 84% opaque, and a Subtracts of the same box afterward left a ghost of them at up to half strength. Eight times steeper, the inside is solid and the soft band stays within a few pixels of the edge, where the logits cross 0; the edge's shape doesn't change, so "Sharper edges" below still applies.

#### Sharper edges

Segment Anything's masks are 256 by 256 logits scaled up four times, so their edges are smooth curves rather than strands. Two ways to sharpen them were measured in headless Chrome on an M1 Mac with WebGPU:

- **A guided filter (November 2026, not built)** (He, Sun, and Tang) on the 1024-pixel mask, changing only a band along its edge, measured on four openly licensed photos whose subjects filled most of the frame (loose dark hair against bokeh, a gray-and-white malamute against a pale sky, a tabby cat against sky and branches, and a red apple among leaves). The gray guide at radius 4 to 16 and epsilon 1e-4 to 1e-2, a color guide at radius 8, and the fast guided filter with a 2048-pixel guide all followed the hair's real outline better than the mask, but made gray fur against a sky of the same brightness see-through (the malamute's ears, and the cat's at radius 8 and up), bit into hair where it met an equally dark background, and, at radius 16, pulled blotches out of the bokeh. The color guide did least harm and still wasn't clearly better. Each took 60–80 ms per mask in JavaScript on the main thread (gray), about 210 ms (color), and 110–160 ms (fast, at 2048).
- **Decoding again on a crop (built for boxed small objects, #132):** when a dragged box's padded crop (a tenth of the box's longer side added on every side, clamped to the photo) has a longer side at most half the photo's (`objectCrop.ts`), all three platforms crop from the full-resolution photo, encode the crop into a temporary 1024-square tensor without replacing the cached whole-image embeddings, decode the box straight into the crop's rectangle inside a mask capped at 2048 pixels on its longer side (falling back to the whole-image pass if the crop returns nothing), and paste it back. Measured on three small objects in large photos on WebGPU (headless Chrome, M1 Mac) and one large-subject control (3688×3316 dog, skipped with 0 ms extra):
  - **Perched bird (4752×3168, ~5%×11% of frame, crop share 0.088):** whole 1024 left a cyan sky halo and soft feather/twig edges; crop re-encode at 2048 eliminated the sky halo and sharpened the beak, head, tail, and perch (`321 ms` encode + `44 ms` decode + `27 ms` PNG, ~0.39 s).
  - **Distant hiker (2816×2112, ~5%×19% of frame, crop share 0.169):** whole 1024 kept rock halo and adjacent hiker bleed; crop re-encode at 2048 separated the hiker's limbs, boots, and cap cleanly (`325 ms` encode + `50 ms` decode + `43 ms` PNG, ~0.42 s). Equal padding on all sides from the box's longer side kept narrow objects from hitting the crop border and avoided stray twigs on the bird better than per-side 10% padding.
  - **Stop sign in street scene (3024×4032, ~22%×19% of frame, crop share 0.234):** smoothed the octagonal rim (`~327 ms` encode + `~49 ms` decode + `~30 ms` PNG, ~0.41 s).
  - Passing `orig_im_size` below 1024 directly to `sam_mask_decoder_multi.onnx` matched encoding at 1024 and downsampling at 0.996–0.999 IoU, and capping the output mask at 2048 beat 1024 visually while matching 4096 at a third of the PNG time and size.
  - Tap/point picks stay on the whole-image pass: cropping around a coarse point mask clipped thin tips like the bird's beak (box prompts on the coarse bounds), grabbed neighboring objects at crop scale (point prompts), filled in hollow shapes like the letter O, and mixed resolutions across `Smaller`/`Larger` steps.

## The simulator

These results come from a Swift program compiled for the simulator and run on the iPhone 17 Pro simulator (iOS 26.5, Xcode 27):

| Vision request | Simulator |
|---|---|
| `VNRecognizeTextRequest` | Works, with a box for every word |
| `VNDetectTextRectanglesRequest` | Works |
| `VNDetectFaceRectanglesRequest` | Fails ("Could not create inference context"), but works when pinned to the CPU |
| `VNGenerateForegroundInstanceMaskRequest` | Fails: it only offers the simulator's GPU |
| `VNGeneratePersonSegmentationRequest` | Fails ("E5RT is not supported") |

To detect faces on the simulator, pin the request to the CPU:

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

MobileSAM's encoder doesn't run on the simulator either: Core ML stops it with "Unable to compute the prediction using a neural network model" (November 2026, iOS 26.5), so taps and boxes there fall back to the subject at that point, which fails as the table says. Check selecting objects on a phone.

Background removal on iOS can only be tried on a real device.

ML Kit is worse off: its iOS binaries have no arm64 simulator slice, and Xcode 26 dropped Rosetta simulators, so an iOS build that links ML Kit can't run on an Apple silicon simulator at all. That rules out ML Kit on iOS.

## Rejected

| Package | Why |
|---|---|
| `expo-face-check` | Returns only the single dominant face (or that there are several), never every face |
| `@react-native-ml-kit/face-detection`, `@react-native-ml-kit/text-recognition` | Use ML Kit on iOS too (`GoogleMLKit` 8.0.0), which can't run on the simulator; the text package bundles Chinese, Japanese, Korean, and Devanagari models; an Objective-C bridge |
| `expo-text-extractor` | Returns recognized strings with no positions |
| `react-native-background-remover` | Last published December 2024; returns a finished cutout, not a mask |
| `@six33/react-native-bg-removal` | Below iOS 17 its "fallback" is an error telling the app to call a remote API; returns a finished cutout; refuses to run on the simulator |
| `react-native-nitro-vision-kit` | No face detection; text needs iOS 18; needs Nitro Modules; young (59 stars) |
| `@imgly/background-removal` | AGPL-3.0, which would require publishing the web app's source; downloads its models from IMG.LY's servers by default |
| RMBG-1.4 and RMBG-2.0 (BRIA) | Model weights licensed for non-commercial use only |
| ISNet (`onnx-community/ISNet-ONNX`) | Published as AGPL-3.0 |
| MODNet | Apache 2.0 and small (7 MB), but it only separates people (portraits) |
| `@huggingface/transformers` | Runs BiRefNet with a background-removal pipeline, but pins its own development build of ONNX Runtime; if BiRefNet is needed, `onnxruntime-web` alone does it with little code |

## Platform notes

* **iOS 16.** Expo SDK 58's minimum iOS is 16.4, but subject masks need iOS 17. Hide subject detection on 16.x (the module reports whether it's available) rather than raise the whole app's minimum.
* **Android without Google Play services** (Huawei phones, for example) can't run any of the ML Kit features, and on other phones the models download after install. The module reports what's available, and the UI hides what isn't. Declare the models in the manifest's `com.google.mlkit.vision.DEPENDENCIES` so they download at install rather than on first use.
* **Development build.** The app runs in `expo-dev-client` rather than Expo Go ([development.md](./development.md) records how to build and reload it on the simulator and emulator).

## How it fits the editor

Faces and text come back as rectangles, which become ordinary redaction boxes: movable, resizable, and undoable like one drawn by hand. The background comes back as a mask, which becomes a property of the image layer that the editor, export, and thumbnails all apply. Detection only proposes layers and properties the document already describes; the only new drawing is the mask.

The web versions sit in the same module's `.web.ts` file, with the same three functions, as `projects/projectStorage.web.ts` does for storage. The editor doesn't know which implementation answered.

## Implementation notes

What building the module taught, for anyone changing it.

* **Face tiles.** `detectFaces` has Vision and MediaPipe look at overlapping tiles as well as the whole image, planned and merged in `apps/tuck/modules/image-analysis/src/faceTiles.ts` (tested with `pnpm test`). ML Kit searches every scale down to its `minFaceSize` itself, so Android gets only the whole image.
* **ML Kit's manifest entry.** `com.google.mlkit.vision.DEPENDENCIES` is one comma-separated value, and `expo-dev-launcher` sets it too (`barcode_ui`), so the manifest merger fails if a library declares it. `apps/tuck/modules/image-analysis/app.plugin.js` sets it in the app's manifest with `tools:replace`: add a new model to its `MODELS`, not to the module's `AndroidManifest.xml`.
* **Loading MediaPipe on web.** Metro rejects an `import()` with a computed path, even inside `node_modules`, and every build of `@mediapipe/tasks-vision` has one. The web module loads the library's script build (`vision_bundle.js`, which defines a global `Vision`) from `public/mediapipe/` with a `<script>` tag, and imports only its types. MagicTouch version 1 runs only through `InteractiveSegmenterLegacy`. MediaPipe's `detect` fails ("ROI width and height must be > 0") on a canvas resized since the call before, so each tile gets its own canvas.
* **MobileSAM on web** runs with `onnxruntime-web` in a module worker that isn't bundled: `apps/tuck/modules/image-analysis/src/web/mobileSamWorker.js` is plain JavaScript, copied to `public/` by `copy-web-assets.mjs` like the runtime and models, so rerun that script after editing it. The runtime's package `exports` none of its `dist/` files (its folder is resolved from the package's main file). Its `.bundle` build already holds its WebAssembly glue: `env.wasm.wasmPaths` takes the `.wasm` file's URL as `{ wasm }`, since a folder prefix makes it fetch the glue anyway. WebGPU sessions must be created one after another ("another WebGPU EP inference session is being created"), and a session's first run on WebGPU takes about a second to set up, so the worker runs the decoder once after encoding.
* **U²-Net-p → MobileSAM on web** (`apps/tuck/modules/image-analysis/src/web/salientSubjectWorker.js` + `salientSubject.ts`) follows the same unbundled module worker pattern for automatic Remove BG and Cut → Subjects (`subjectMask(uri, null)`), sharing the `onnxruntime-web` build in `public/onnxruntime/` and caching `public/salient-subject/u2netp.onnx` (4.6 MB) on first use in the service worker. The worker transfers the raw 320×320 probability map back to `salientSubject.ts`, which checks foreground coverage (`evaluateSalientMask`), extracts merged component boxes (`salientSubjectBoxes`), refines each box through `objectSelection.web.ts`'s shared MobileSAM worker (`refineBoxMask`), and verifies agreement (`maskAgreementIoU >= 0.70`) before returning the crisp mask (falling back to U²-Net-p's mask otherwise).
* **MobileSAM's encoder on Core ML.** ONNX Runtime's Core ML execution provider only takes nodes whose shapes are fixed: with the encoder taking any height and width, it split the model into dozens of partitions and ran several times slower than the CPU. The encoder file is fixed at 1024×1024 (`onnxruntime.tools.make_dynamic_shape_fixed`, then `onnxsim`), and every platform pads the image to that square with ImageNet's mean, which the encoder normalizes to zero, as its own padding did: the embeddings come out identical. Core ML also takes at most five dimensions, so TinyViT's six-dimensional window reshapes (whose first dimension is 1) were rewritten to five, leaving one Core ML model instead of 21 (a gigabyte of buffers between them).
* **Core ML's compiled model.** Core ML compiles the model when a session first loads it, which takes seconds. `ModelCacheDirectory` keeps the compiled model under the file's `COREML_CACHE_KEY` metadata (otherwise a hash of its path, which changes with every install), so change that key when the model changes. The decoder's output size follows its `orig_im_size` input, so it stays on the CPU.
* **ONNX Runtime on Android.** The CPU arena kept half a gigabyte after the encoder ran, so sessions turn it off. Version 1.31 ships telemetry in two places: `ObjectSelector` turns off the environment's, and the module's `AndroidManifest.xml` removes `ai.onnxruntime.TelemetryInitializer`, a content provider that starts an HTTP client at launch before any code can stop it. ORT offers no other opt-out for it.
* **ML Kit's usage logs on Android.** Each ML Kit library (`common`, `vision-common`, and the Play services face, text, and subject clients) logs feature starts, model downloads, detections, latency, and error codes to Google's Clearcut through `com.google.android.datatransport` with a `CCTDestination`, from inside the app (Google lists what in its [Android data disclosure](https://developers.google.com/ml-kit/android-data-disclosure)). There's no setting to turn it off. The module's `AndroidManifest.xml` removes `TransportBackendDiscovery`, the service whose metadata registers the `cct` backend: with no backend, datatransport's `DefaultScheduler` drops each event ("Transport backend 'cct' is not registered") before storing or scheduling it, and events an earlier build stored are deleted unsent when their upload job runs ("Unknown backend … deleting event batch"). Detection doesn't depend on it: Find and Cut's Subjects worked in an Android Release build without it (November 2026). Code Google Play services runs in its own process is out of the app's reach, which the privacy policy says. `ACCESS_NETWORK_STATE` stays merged from the transport libraries; it lets code read the network type and sends nothing.

## Sources

* [expo-face-check](https://expo-face-check.dev/)
* [react-native-ml-kit](https://github.com/a7medev/react-native-ml-kit)
* [react-native-nitro-vision-kit](https://github.com/sagawrr/react-native-nitro-vision-kit)
* [react-native-background-remover](https://github.com/atlj/react-native-background-remover)
* [@six33/react-native-bg-removal](https://www.npmjs.com/package/@six33/react-native-bg-removal)
* [@imgly/background-removal](https://github.com/imgly/background-removal-js) and [its license](https://github.com/imgly/background-removal-js/blob/main/packages/web/LICENSE.md)
* ML Kit on Apple silicon simulators: [googlesamples/mlkit #810](https://github.com/googlesamples/mlkit/issues/810), [infinitered/react-native-mlkit #259](https://github.com/infinitered/react-native-mlkit/issues/259), [google_ml_kit_flutter #861](https://github.com/flutter-ml/google_ml_kit_flutter/issues/861)
* [Vision on the simulator](https://developer.apple.com/forums/thread/764948) (Apple Developer Forums)
* ML Kit on Android: [subject segmentation](https://developers.google.com/ml-kit/vision/subject-segmentation/android), [face detection](https://developers.google.com/ml-kit/vision/face-detection/android), [text recognition v2](https://developers.google.com/ml-kit/vision/text-recognition/v2/android)
* MediaPipe: [face detector](https://developers.google.com/edge/mediapipe/solutions/vision/face_detector), [interactive segmenter](https://developers.google.com/edge/mediapipe/solutions/vision/interactive_segmenter)
* [Tesseract.js performance](https://github.com/naptha/tesseract.js/blob/master/docs/performance.md)
* [ppu-paddle-ocr](https://github.com/PT-Perkasa-Pilar-Utama/ppu-paddle-ocr)
* Models: [U²-Net](https://github.com/xuebinqin/U-2-Net), [BiRefNet_lite-ONNX](https://huggingface.co/onnx-community/BiRefNet_lite-ONNX), [studioludens/birefnet-lite-512](https://huggingface.co/studioludens/birefnet-lite-512), [RMBG-1.4](https://huggingface.co/briaai/RMBG-1.4)
