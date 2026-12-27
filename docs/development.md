# Development

Operational guide for building, running, profiling, and testing Tuck across iOS, Android, and web. See [start-here.md](./start-here.md) for quick start, CI checks, and the doc map, and [architecture.md](./architecture.md) for code layout.

Paths below are relative to `apps/tuck/` unless rooted. The root `package.json` forwards `start`, `web`, `ios`, `android`, `build:web`, and `expo` to `apps/tuck/` (e.g. `pnpm expo install …`, `pnpm start --port 8090`).

## Native Builds

Dev build only (no Expo Go). Rebuild native binaries after changing `modules/`, `app.json`, or native deps; run `pnpm expo prebuild --clean` first when `app.json` or a config plugin changes (`ios/`/`android/` are generated and gitignored). After `pnpm expo install`, run `pnpm format`.

### iOS quirks
- **UTF-8 locale for CocoaPods:** Homebrew Ruby 4 fails with `Unicode Normalization not appropriate for ASCII-8BIT` without UTF-8:
  ```sh
  LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 pnpm expo run:ios
  ```
- **New local module:** `expo run:ios` doesn't run `pod install` automatically for a newly added folder under `modules/` — run `pod install` in `ios/` first.
- **Precompiled Expo modules:** If Xcode rejects prebuilt xcframeworks (`this SDK is not supported by the compiler`), run `pod install` with `EXPO_USE_PRECOMPILED_MODULES=0` and clean-rebuild JSI:
  ```sh
  PODS_ROOT=$PWD/ios/Pods node_modules/expo-modules-jsi/apple/scripts/build-xcframework.sh --clean
  ```
- **ONNX Runtime pods:** `download.onnxruntime.ai` is down ([microsoft/onnxruntime#34408](https://github.com/microsoft/onnxruntime/issues/34408)), so `modules/image-analysis/pods/` holds podspecs that take the same version from NuGet and GitHub, and `modules/image-analysis/app.plugin.js` adds them to the Podfile. To upgrade, change the version, URL, and `sha256` in both along with `ImageAnalysis.podspec`.
- **Switching a device between Debug and Release:** The prebuilt React, Hermes, and Expo frameworks are swapped by a build script trusting each pod's `.last_build_configuration` file, which `pod install` can reset without swapping the framework.
  - A Debug app that fails to link, or dies at launch with `Symbol not found … CDPDebugAPI`, has the Release frameworks. Write the real flavor into those files and the next build swaps them.

### Android SDK & Release builds
- **Environment:** Use JDK 17. Export `ANDROID_HOME=~/Library/Android/sdk` (macOS) or `~/Android/Sdk` (Linux) and add `platform-tools`/`emulator` to `PATH`. Use a Google Play image AVD so Play services can download ML Kit models (needs network once; otherwise detection reports models still downloading).
- **Testing R8 in Release builds:** R8 shrinking can strip reflection-loaded classes (`modules/image-analysis/android/consumer-rules.pro`). Verify new native deps with a Release APK:
  ```sh
  pnpm expo prebuild --platform android --clean
  (cd apps/tuck/android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a)
  adb install -r apps/tuck/android/app/build/outputs/apk/release/app-release.apk
  ```
  Exercise Find, Cut, and Remove BG while watching `adb logcat` for `ClassNotFoundException`, `NoSuchMethodError`, or crashes.
- **Telemetry stripping checks (Android Release):**
  - ONNX Runtime: `TelemetryInitializer` is stripped in `modules/image-analysis/android/src/main/AndroidManifest.xml`. `"Android telemetry is unavailable because the 1DS Java HttpClient was not initialized"` is expected; an `ORTTelemetry` line at launch means an ORT upgrade renamed it (check the merged manifest).
  - ML Kit: `TransportBackendDiscovery` is stripped likewise. `"Transport backend 'cct' is not registered"` is expected; if it disappears and `TransportRuntime.JobInfoScheduler` schedules uploads, a dependency reintroduced the backend.

### Telemetry check (iOS)

ONNX Runtime's iOS builds post to `events.data.microsoft.com` by default; `OnnxRuntime.swift` sets `ORT_DISABLE_TELEMETRY` before creating the `ORTEnv`. After an ONNX Runtime upgrade, open Cut on a photo in the simulator, wait 30 seconds, and check that this prints nothing:

```sh
xcrun simctl spawn booted log show --last 2m --predicate 'process == "Tuck"' | grep -i microsoft
```

## Loading Dev Bundles

To reload a fresh JS bundle against a specific Metro port:
- **iOS simulator:**
  ```sh
  xcrun simctl terminate <udid> com.nverk.tuck
  xcrun simctl openurl <udid> 'exp+tuck://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A<port>'
  ```
- **Android:**
  ```sh
  adb reverse tcp:<port> tcp:<port>
  adb shell am start -a android.intent.action.VIEW -d 'exp+tuck://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A<port>'
  ```
- `expo run:ios --no-bundler` ignores `--port` and always opens `8081`; reopen the dev client URL on your port afterward.
- Don't set `CI=1` when starting Metro for development — it disables file watching.
- Prefer LAN mode over `--tunnel`; dropped tunnels can leave stale bundles with no visible error.

## Dependencies & Tooling

Run `pnpm install` at the repo root. `apps/docs` and `packages/skia-text-input` share app deps via `link:` paths (`link:../tuck/node_modules/…`, `link:../../apps/tuck/node_modules/…`), making `apps/tuck/package.json` the single version source.
- **TypeScript versions:** Root `pnpm typecheck`, `apps/docs`, `packages/skia-text-input`, and editor settings use TypeScript 7 (`link:../../node_modules/typescript`); `apps/tuck` stays on TypeScript 6 until Expo CLI drops the JS API requirement.
- **Never replace a `link:` with a version or `catalog:`:** two copies of `react-native` or a native library crash iOS at launch. Any library that peer-depends on a linked dependency must also be linked.
- **Adding a shared dependency:** add to `apps/tuck/package.json` first, add the `link:` entry to the workspace package, install, and confirm it appears once under `snapshots:` in `pnpm-lock.yaml` (no `node_modules+` key) and `pnpm peers check` passes.
  - Fresh-install warnings about non-existent link dirs are harmless when `pnpm peers check` passes.
- **Strict deps & install builds:** List every direct import (or resolve from its owning package); install scripts need `allowBuilds` in `pnpm-workspace.yaml`.
  - Same-day packages hit `minimumReleaseAge`; override in shell with `pnpm_config_minimum_release_age=0` (never commit exclusions). After upgrading deps, start Metro with `--clear`.

## Remote iOS Builds from Linux

Metro, checks, web, and Android (with KVM `-gpu host`) run on Linux. For iOS native builds, offload to a Mac over SSH:
- Start Metro on Linux with `REACT_NATIVE_PACKAGER_HOSTNAME=$(hostname) pnpm start` (App Transport Security treats bare hostnames as local networking, unlike `100.x` Tailscale IPs).
- Run `TUCK_MAC=<ssh-host> pnpm ios:remote` (extra args forward to `expo run:ios`; set `RCT_METRO_PORT` if Metro isn't on 8081). It sends the working tree, uncommitted files included, to the Mac's clone (`~/Dev/tuck`) as a commit on no branch, builds there, and launches against Linux Metro.
  - It stops if that clone has uncommitted changes, and leaves it on the sent commit: `git switch main` there puts it back.
  - After an `app.json` or config plugin change, regenerate the Mac's `ios/` too: `pnpm expo prebuild --platform ios --clean` there, on the sent commit.
  - After a `patches/` change to a native library, run `pod install` in the Mac's `apps/tuck/ios/` on the sent commit, then build again. pnpm puts each patch version in its own folder, and the Pods project keeps compiling the old one while the build still succeeds.
- The Mac needs Node/pnpm on a `zsh -lc` `PATH`.
- Code signing fails over SSH (`errSecInternalComponent`), so builds for a physical device have to start in the Mac's desktop session.

The `device-checks` skill covers which machine does what, and tapping through the app on simulators and devices.

## Devices & Profiling

- **iOS 27 devices:** Launch via `xcrun devicectl device process launch --device <udid> --terminate-existing --payload-url <dev-client-url> com.nverk.tuck`; inspect crashes via `xcrun devicectl device info files --domain-type systemCrashLogs` (exit 0 can still crash at launch).
- **iPad & keyboard:** Check wide layouts on the iPad Pro 13-inch simulator. Headless iOS simulators attach a hardware keyboard, so verify software keyboard layout on a real device.
- **Color space check (iOS):** Read neutral gray pixels from `xcrun simctl io booted screenshot` (sRGB) — grays match in sRGB/Display P3, isolating filter math.
- **Process memory (iOS):** Enable Settings → Debug info in a dev build to show the Dev HUD's real process footprint and Jetsam headroom (`modules/process-memory`) beside the bitmap estimate. Repeat an open/edit/export/close cycle to verify footprint plateaus.
- **Measuring performance & memory:** Before trusting a speedup or memory drop, verify both sides ran in matching mode (production vs dev, warm vs cold), run alternating repeats and report median + range, confirm the work ran inside the timed path, and name what limits the number.
- **Hermes JS heap over CDP:** Fetch the WebSocket URL from `http://127.0.0.1:<port>/json/list` and connect with `Origin: http://127.0.0.1:<port>`.
  - Use `Runtime.evaluate` for `gc()` and `HermesInternal.getInstrumentedStats()`, `__r.getModules()` to locate modules, and `HeapProfiler.takeHeapSnapshot` to diff snapshots after forced GC (ignore React DevTools / React Refresh retainers in dev builds).

## Web & Headless Chrome Testing

Check web changes in the running app with `scripts/verify-web.mjs`, which drives headless Chrome on the agent ports. `--help` lists every command.

```sh
pnpm build:web
node scripts/verify-web.mjs start --serve-export   # or --url http://127.0.0.1:<port> for your own Metro
node scripts/verify-web.mjs doctor                 # expect "ok": true and "errors": []
node scripts/verify-web.mjs snapshot               # the labels and text on screen now
node scripts/verify-web.mjs cleanup                # stops only what this session started
```

- **Finding controls:** Take labels from `snapshot`, not from docs or memory.
- **Layouts:** Check wide (1280×800, the default) and phone (`--width 390 --height 844 --mobile`) when changing layout or chrome. `--session <name>` runs both side by side.
- **Evidence:** Go through the UI a person would use, and capture before and after (`screenshot`, `canvas-read`). Save it outside `/tmp/tuck-verify-<session>`, which `cleanup` deletes.
- **Drags:** Use at least 10 `--steps`, or a stroke can count as a tap.
- **Models:** Cut, Fill, and Find run slower in headless Chrome without a GPU; raise `--wait`.
- **Export preview:** It's an `<img>`, not a canvas, so use `screenshot` instead of `canvas-read`.
- **When the script breaks:** Find out first whether Tuck or the script is wrong, since the failure may be a real bug. If Tuck changed on purpose, update the script in the same PR and say what changed. Never drop a check, hide an error, or loosen what counts as passing just to get a clean run.

Caveats for driving Chrome without the script, or changing it:

- **Throttle warning:** Hidden browser tabs/panes throttle to ~2 fps and can stall WebGPU. Run timing-sensitive checks and GPU inference benchmarks in headless Chrome over CDP.
- **Viewport size:** Without a display, `--window-size` can leave the viewport 1 px tall; open a window via `Target.createTarget` with `newWindow: true` and explicit dimensions.
- **Synthetic gestures & pixel reads:**
  - RNGH calls `setPointerCapture`/`releasePointerCapture`, which throw for untrusted `PointerEvent`s — wrap both prototypes in `try/catch` before dispatching synthetic pointer drags, or drive drags with multi-step `Input.dispatchMouseEvent` over CDP.
  - To inspect full-resolution canvas pixels, `drawImage` the Skia canvas onto a 2D canvas inside `requestAnimationFrame` → `setTimeout` before presentation.
  - To inject a file into `expo-image-picker`, listen for `click` on `window` in capture phase, `preventDefault()`, set `input.files`, dispatch `change` in `setTimeout`, and stop propagation on `cancel` (otherwise the picker calls `removeChild` twice).
- **Testing static web exports (`pnpm build:web`):**
  - Serve `apps/tuck/dist/` with `serve`. To emulate `vercel.json` headers and rewrites (`/projects/:id` → `/projects/[id].html` and `/export`), write `apps/tuck/dist/serve.json` before starting `serve`.
  - Unregister the service worker and clear caches before reusing the same origin/port for a dev server, or the old export keeps serving.
  - Verify Vercel routing locally with `pnpm dlx vercel build` (inspect `.vercel/output/config.json`).

## Testing Share Targets

- **Web:** Submit a multipart form POST to `/share-target` from `about:blank` in headless Chrome over CDP (the app's CSP sets `form-action 'none'`).
  - Test `file_handlers` by wrapping `LaunchQueue.prototype.setConsumer` via `Page.addScriptToEvaluateOnNewDocument` with a handle from `navigator.storage.getDirectory()`.
- **iOS simulator:** `xcrun simctl addmedia` a photo and share from Photos, or copy into `shared-photos/` under `xcrun simctl get_app_container <udid> com.nverk.tuck group.com.nverk.tuck` and open the deep link. Terminate first (Fast Refresh replays the last link).
- **Android:**
  ```sh
  adb shell am start -a android.intent.action.SEND -t image/jpeg \
    --eu android.intent.extra.STREAM content://media/external/images/media/<id> \
    --grant-read-uri-permission
  ```

## Asset Scripts

### Subsetting the numeral font

`assets/fonts/ArchivoNarrow-Medium.ttf` and `ArchivoNarrow-SemiBold.ttf` are subset to Basic Latin + readout punctuation (~16 KB vs 64 KB full). To expand the glyph set, pull the full TTFs from `@expo-google-fonts/archivo-narrow` and subset with `fonttools`:

```sh
pyftsubset ArchivoNarrow_600SemiBold.ttf \
  --unicodes="U+0020-007E,U+00A0,U+00B0,U+00B7,U+00D7,U+2009,U+2013,U+2014,U+2026,U+2190-2193,U+2212" \
  --layout-features+=tnum,pnum,lnum,zero,case \
  --output-file=assets/fonts/ArchivoNarrow-SemiBold.ttf
```

### Drawing the pen icons

`assets/fonts/PenIcons.ttf` holds the pens and erasers in the phone's dock, each tip's fill as a glyph of its own so it can take a color. Edit the shapes in `scripts/build-pen-icons.py`, then run `uv run scripts/build-pen-icons.py`. A new icon also needs its code point in `src/editor/controls/PenGlyph.tsx`.

### Cutting the fallback fonts

`public/fallback-fonts/` holds the Noto fonts that draw what Tuck's text fonts lack on web: 480 small files, each with the characters `index.json` lists for it. `node scripts/subset-fallback-fonts.mjs` cuts them all again from Google Fonts (needs `brew install harfbuzz woff2`).

- **To add a script:** add its family to `index.json` with a file and its character ranges, in the order fonts should be tried, then run the script and add the font to `credits.ts`.
- **To check them:** type several languages and emoji into a text layer of a web export. Text should show boxes for a moment, then redraw, and Latin text should request nothing from `/fallback-fonts/`.

## Patched Dependencies

Re-verify or carry forward when upgrading these packages:
- **`patches/react-native-skia@3.9.0.patch`** (`src/` Metro, `lib/module/` docs Vite, `cpp/`/`android/` native):
  1. Web `colorSpace="srgb"`: check that canvas `getImageData(…, { colorSpace: "srgb" })` matches exported pixels on a P3 display.
  2. `LoadSkiaWeb` retry: block `/canvaskit.wasm`, open a project, unblock, and press "Try again" — it should recover.
  3. Native Graphite/Dawn GPU memory trimming & Android `ComponentCallbacks2` (`onTrimMemory`/`onLowMemory`): open a 12 MP framed project, export, return to Projects, wait ~15 s, and check `dumpsys meminfo com.nverk.tuck` — `Gfx dev`/`EGL mtrack` should return near launch levels instead of retaining ~250–300 MB.
  4. Native swapchain/submission recovery & Android `FrameScheduler` watchdog: run `:react-native-skia:testDebugUnitTest` (`FrameSchedulerTest`), and verify editing + `RUNNING_CRITICAL` + background/resume never leaves a `TextureView` canvas stalled.
  5. Canvas updates at touch priority (`sksg/HostConfig`): `canvasPriority.test.tsx` must pass, and on an iPad text must follow a Letter spacing drag ([GOTCHAS.md](./GOTCHAS.md#the-canvas-stood-still-until-a-slider-was-let-go)).
  6. Android frames in parts: on an older Adreno phone, open a project with 165 blurs from Home 25 times — the canvas must draw each time, and a screenshot must match one taken with `kReadsPerPart` at 0 (with 100 blurs, which draws either way).
  7. No frame relies on another's uploads (`RNSkGraphiteTarget.h`): open projects over each other as in [GOTCHAS.md](./GOTCHAS.md#the-canvas-lost-its-drop-shadow-after-opening-a-project) — the canvas must keep its drop shadow each time.
- **`patches/expo-router@58.1.0.patch`** (`build/useScreens.js`):
  - In a web export, block the project chunk (`index-….js`), open a project, unblock, press "Try again"; repeat by reopening from Home — both must re-request and open.
- **`patches/react-native-reanimated@4.7.1.patch`** (`src/`, which only native bundles read):
  - Log the gesture callbacks ([GOTCHAS.md](./GOTCHAS.md#quick-drags-were-lost-while-gesture-handlers-were-swapped)), then on an Android phone send six `adb shell input swipe` calls in one command over a selected layer, ten times, on a dev bundle and on `EXPO_NO_METRO_LAZY=1 pnpm start --no-dev --minify`. Each swipe must log `onBegin`, `onActivate`, `onDeactivate` and `onFinalize`. Drop the patch once upstream's `updateEventHandler` serializes the new handler before it removes the old one.
- **`patches/react-native-worklets@0.13.0.patch`** (`src/memory/serializable.native.ts`, `Common/cpp/`, `android/`):
  1. Weak-caching clones holding remote functions: open/close a project repeatedly on iOS/Hermes measuring the JS heap after `gc()` — closed editor fibers/worklets must not accumulate.
  2. Android `ComponentCallbacks2` memory trimming & `collectGarbageOnUI` (`workletsPatch.test.ts`): on Android, repeat 6 open → export → Home cycles on a multi-layer / 12 MP framed project, send `TRIM_MEMORY_RUNNING_CRITICAL` and `TRIM_MEMORY_BACKGROUND`, and check `dumpsys meminfo com.nverk.tuck` — `Worklet[UI]` collects its Old-Gen heap before follow-up JS GC so closed editor `NativeState` and `(Custom)` roots do not accumulate, and trimming while the editor is open does not break drawing, panning, export, backgrounding, or reload.
- **`patches/react-native-gesture-handler@3.3.0.patch`** (`android/` and `apple/` native):
  - Dispatches Android config and relation updates onto the UI thread, configures new handlers before registering them, synchronizes `RNGestureHandlerInteractionManager`, and avoids clearing `dispatchesReanimatedEvents`/`dispatchesAnimatedEvents`/`needsPointerData` or bouncing `enabled`/`manualActivation` mid-update on Android and iOS (`gestureHandlerPatch.test.ts`). Re-verify with dense pen bursts on a 165-layer project on Android (minified and dev) logging `globalThis.__RUNTIME_KIND === 1` — zero JS-thread dispatches and every stroke saved exact.

## Releasing

- Cut releases from a clean `main` with `pnpm release <version>` (`--dry-run` to preview); see [architecture.md](./architecture.md#web--deployment) for staging vs. production deploy rules.
- EAS manages native builds (`apps/tuck/eas.json`, `appVersionSource: "remote"`). Store listing copy and screenshot scripts live in [store-listing/listing.md](./store-listing/listing.md).
- When adding a new SDK, font, sticker set, or library, update `apps/tuck/src/screens/info/credits.ts` and check `apps/tuck/src/screens/info/` privacy policy accuracy.
