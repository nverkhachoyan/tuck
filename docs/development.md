# Development

Operational guide for building, running, profiling, and testing Tuck across iOS, Android, and web. See [start-here.md](./start-here.md) for quick start, CI checks, and the doc map, and [architecture.md](./architecture.md) for code layout.

Paths below are relative to `apps/tuck/` unless rooted. The root `package.json` forwards `start`, `web`, `ios`, `android`, `build:web`, and `expo` to `apps/tuck/` (e.g. `pnpm expo install …`, `pnpm start --port 8090`).

## Native Builds

Dev build only (no Expo Go). Rebuild native binaries after changing `modules/`, `app.json`, or native dependencies; run `pnpm expo prebuild --clean` first whenever `app.json` or a config plugin changes (`ios/` and `android/` are generated and gitignored). After `pnpm expo install`, run `pnpm format`.

### iOS quirks
- **UTF-8 locale for CocoaPods:** Homebrew Ruby 4 fails with `Unicode Normalization not appropriate for ASCII-8BIT` unless UTF-8 is set:
  ```sh
  LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 pnpm expo run:ios
  ```
- **New local module:** `expo run:ios` doesn't run `pod install` automatically for a newly added folder under `modules/` — run `pod install` in `ios/` first.
- **Precompiled Expo modules:** If a newer Xcode rejects prebuilt xcframeworks (`this SDK is not supported by the compiler`), run `pod install` with `EXPO_USE_PRECOMPILED_MODULES=0` and clean-rebuild JSI:
  ```sh
  PODS_ROOT=$PWD/ios/Pods node_modules/expo-modules-jsi/apple/scripts/build-xcframework.sh --clean
  ```
- **Switching a device between Debug and Release:** The prebuilt React, Hermes and Expo frameworks are swapped by a build script that trusts each pod's `.last_build_configuration` file, and `pod install` can reset that file without swapping the framework. A Debug app that fails to link, or dies at launch with `Symbol not found … CDPDebugAPI`, has the Release ones. Write the flavor that's really there into those files, and the next build swaps them.

### Android SDK & Release builds
- **Environment:** Export `ANDROID_HOME=~/Library/Android/sdk` (macOS) or `~/Android/Sdk` (Linux) and add `platform-tools` and `emulator` to `PATH`. Use a Google Play image AVD so Play services can download ML Kit models (ensure the emulator has network access once; otherwise detection reports models still downloading).
- **Testing R8 in Release builds:** R8 shrinking can strip classes loaded via reflection (`modules/image-analysis/android/consumer-rules.pro`). Verify new native dependencies with a Release APK:
  ```sh
  pnpm expo prebuild --platform android --clean
  (cd apps/tuck/android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a)
  adb install -r apps/tuck/android/app/build/outputs/apk/release/app-release.apk
  ```
  Exercise Find, Cut, and Remove BG while watching `adb logcat` for `ClassNotFoundException`, `NoSuchMethodError`, or native crashes.
- **Telemetry stripping checks (Android Release):**
  - ONNX Runtime: `TelemetryInitializer` is stripped in `modules/image-analysis/android/src/main/AndroidManifest.xml`. Seeing `"Android telemetry is unavailable because the 1DS Java HttpClient was not initialized"` is expected; an `ORTTelemetry` line at launch means an ORT upgrade renamed it (check the merged release manifest).
  - ML Kit: `TransportBackendDiscovery` is stripped the same way. Seeing `"Transport backend 'cct' is not registered"` is expected; if it disappears and `TransportRuntime.JobInfoScheduler` schedules uploads, a dependency reintroduced the backend.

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

Run `pnpm install` at the repo root. `apps/docs` and `packages/skia-text-input` share dependencies with the app via `link:` paths (`link:../tuck/node_modules/…` and `link:../../apps/tuck/node_modules/…`), so `apps/tuck/package.json` is the single source of truth for versions (`pnpm expo install` upgrades all packages together). The sole exception is TypeScript 7, which root `pnpm typecheck`, `apps/docs`, `packages/skia-text-input`, `.zed/settings.json`, and `.vscode/settings.json` use (`link:../../node_modules/typescript`) while `apps/tuck` stays on TypeScript 6 until Expo CLI drops the JS API requirement.

- **Never replace a `link:` with a version or `catalog:`:** two copies of `react-native` or a native library crash iOS at launch. Any library that peer-depends on a linked dependency must also be linked.
- **Adding a shared dependency:** add to `apps/tuck/package.json` first, add the `link:` entry to the workspace package, install, and confirm it appears once under `snapshots:` in `pnpm-lock.yaml` (no `node_modules+` key) and `pnpm peers check` is clean. Fresh-install warnings about non-existent link dirs are harmless when `pnpm peers check` passes.
- **Strict deps & install builds:** List every direct import (or resolve from its owning package). Install scripts need `allowBuilds` in `pnpm-workspace.yaml`. Same-day packages hit `minimumReleaseAge`; override in shell with `pnpm_config_minimum_release_age=0` (never commit exclusions). After upgrading deps, start Metro with `--clear`.

## Remote iOS Builds from Linux

Metro, checks, web, and Android (with KVM `-gpu host`) run on Linux. For iOS native builds, offload to a Mac over SSH:
- Start Metro on Linux with `REACT_NATIVE_PACKAGER_HOSTNAME=$(hostname) pnpm start` (App Transport Security treats bare hostnames as local networking, unlike `100.x` Tailscale IPs).
- Run `TUCK_MAC=<ssh-host> pnpm ios:remote` (extra args forward to `expo run:ios`). It syncs the tree to `~/Dev/tuck-remote` on the Mac, builds, and launches against the Linux Metro.
- The Mac needs Node and pnpm on a `zsh -lc` `PATH` and GNU rsync (`brew install rsync` — Apple's `openrsync` deletes gitignored `node_modules/` and `ios/` on `--delete`).

## Devices & Profiling

- **iOS 27 devices:** Launch via `xcrun devicectl device process launch --device <udid> --terminate-existing --payload-url <dev-client-url> com.nverk.tuck` and inspect crashes via `xcrun devicectl device info files --domain-type systemCrashLogs` (exit code 0 can still crash at launch).
- **iPad & keyboard:** Check wide layouts on the iPad Pro 13-inch simulator. Headless iOS simulators attach a hardware keyboard, so verify software keyboard layout on a real device.
- **Color space check (iOS):** Read neutral gray pixels from `xcrun simctl io booted screenshot` (sRGB-tagged) — grays are identical in sRGB and Display P3, isolating filter math.
- **Process memory (iOS):** Enable Settings → Debug info in a dev build to show the Dev HUD's real process footprint and Jetsam headroom (`modules/process-memory`) beside the bitmap estimate. Repeat an open/edit/export/close cycle to verify footprint plateaus.
- **Measuring performance & memory:** Before trusting or reporting a speedup or memory drop, check that both sides ran in matching mode (production/release vs dev, warm vs cold), run alternating repeats and report median + range, verify the work actually ran inside the timed path, and name what limits the number.
- **Hermes JS heap over CDP:** Fetch the WebSocket URL from `http://127.0.0.1:<port>/json/list` and connect with `Origin: http://127.0.0.1:<port>`. Use `Runtime.evaluate` for `gc()` and `HermesInternal.getInstrumentedStats()`, `__r.getModules()` to locate modules, and `HeapProfiler.takeHeapSnapshot` to diff snapshots after forced GC (ignore React DevTools / React Refresh retainers in dev builds).

## Web & Headless Chrome Testing

For repeatable web verification (launch, doctor, click/drag/type/file-inject, full-res Skia pixel readback, CanvasKit handle leaks, WebGL memory dumps, and PID-safe teardown), use the `verify-tuck` skill (`.agents/skills/verify-tuck/SKILL.md`) and its CLI helper `node scripts/verify-web.mjs --help`.

Key caveats behind those recipes:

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

- **Web:** Submit a multipart form POST to `/share-target` from `about:blank` in headless Chrome over CDP (the app's CSP sets `form-action 'none'`). Test `file_handlers` by wrapping `LaunchQueue.prototype.setConsumer` via `Page.addScriptToEvaluateOnNewDocument` with a handle from `navigator.storage.getDirectory()`.
- **iOS simulator:** `xcrun simctl addmedia` a photo and share from Photos, or copy into `shared-photos/` under `xcrun simctl get_app_container <udid> com.nverk.tuck group.com.nverk.tuck` and open the deep link. Terminate the app before judging cold starts (Fast Refresh replays the last link).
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
- **`patches/react-native-skia@3.9.0.patch`** (`src/` for Metro, `lib/module/` for `apps/docs` Vite, `cpp/` & `android/` for native):
  1. Web `colorSpace="srgb"`: check that canvas `getImageData(…, { colorSpace: "srgb" })` matches exported pixels on a P3 display.
  2. `LoadSkiaWeb` retry: block `/canvaskit.wasm`, open a project, unblock, and press "Try again" — it should recover.
  3. Native Graphite/Dawn GPU memory trimming & Android `ComponentCallbacks2` (`onTrimMemory` / `onLowMemory`): open a 12 MP framed project, export, return to Projects, wait ~15 s, and check `dumpsys meminfo com.nverk.tuck` — `Gfx dev` and `EGL mtrack` should fall back near launch levels rather than retaining ~250–300 MB.
  4. Native swapchain/submission failure recovery & Android `FrameScheduler` consume watchdog: check `:react-native-skia:testDebugUnitTest` (`FrameSchedulerTest`) and verify editing + `RUNNING_CRITICAL` + background/resume on Android never leaves a `TextureView` canvas stalled.
- **`patches/expo-router@58.1.0.patch`** (`build/useScreens.js`):
  - In a web export, block the project route's chunk (`index-….js`), open a project from Home, unblock, and press "Try again"; repeat by reopening from Home — both must re-request the chunk and open.
- **`patches/react-native-worklets@0.13.0.patch`**:
  - Open and close a project repeatedly on iOS/Hermes while measuring the JS heap after `gc()` — closed editor fibers/worklets must not accumulate.

## Releasing

- Cut releases from a clean `main` with `pnpm release <version>` (`--dry-run` to preview); see [architecture.md](./architecture.md#web--deployment) for staging vs. production deploy rules.
- EAS manages native builds (`apps/tuck/eas.json`, `appVersionSource: "remote"`). Store listing copy and screenshot scripts live in [store-listing/listing.md](./store-listing/listing.md).
- When adding a new SDK, font, sticker set, or library, update `apps/tuck/src/screens/info/credits.ts` and check `apps/tuck/src/screens/info/` privacy policy accuracy.
