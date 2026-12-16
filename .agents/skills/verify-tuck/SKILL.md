---
name: verify-tuck
description: >-
  Project-local verification skill for Tuck: launches Tuck on web (dev Metro or
  static export) on an isolated agent port, checks health with doctor, drives
  real UI/canvas/gesture/export flows via scripts/verify-web.mjs, captures
  durable proof artifacts (screenshots, full-res Skia pixel reads, memory dumps),
  and cleans up without touching port 8081 or deleting proof artifacts. Use when
  verifying UI, .web files, gestures, worklets, Skia rendering, or reproducing
  bugs in the running app.
disable-model-invocation: true
---

# Verify Tuck

Prove Tuck behavior against the real running app instead of relying on Jest (which loads iOS files in Node and does not exercise `.web` variants, gestures, UI-thread worklets, CanvasKit GPU drawing, or static exports).

Read [features/README.md](./features/README.md) first to pick the feature guide matching the area you changed.

## Surfaces

- **Web (primary scripted surface):** Driven via `scripts/verify-web.mjs` over headless Chrome CDP — supports both live Metro dev (`pnpm web --port 8082`) and production static exports (`pnpm build:web` + `--serve-export`), in wide (`1280×800`, default) and phone (`390×844 --mobile`) viewports.
- **Native (iOS Simulator / Android Emulator):** Use the harness's device tools when available, or follow [docs/development.md](../../../docs/development.md) (`Loading Dev Bundles`, `Devices & Profiling`). Never touch port `8081`. If a check requires a physical device (e.g. iOS software keyboard, real camera/share sheet, Safari WebKit footprint), report it explicitly and file a `needs device` issue rather than guessing.

## Launch

**Never touch port 8081** (reserved for the user's Metro server). Use agent ports `8082–8099` for Metro/export servers and `9333–9339` for Chrome CDP.

### Option A: Live Metro web dev server
1. Check listening ports (`lsof -nP -iTCP -sTCP:LISTEN`) to pick an unused port in `8082–8099`.
2. Start Metro in the background, recording its PID (`METRO_PID`):
   ```sh
   pnpm web --port 8082 > /tmp/tuck-metro-8082.log 2>&1 &
   METRO_PID=$!
   ```
3. Start the isolated Chrome session once Metro answers:
   ```sh
   node scripts/verify-web.mjs start \
     --url http://127.0.0.1:8082 \
     --wait-text "Open a photo"
   ```
   Add `--width 390 --height 844 --mobile` for phone layout (< 1024 pt), or `--track-canvaskit` to track leaked CanvasKit handles. Pass `--session <name>` to run multiple sessions side by side without clobbering profiles.

### Option B: Production static web export (tests `vercel.json` rewrites, CSP, bundled `.web` chunks)
```sh
pnpm build:web
node scripts/verify-web.mjs start --serve-export --wait-text "Open a photo"
```

## Doctor

Run immediately after launch and whenever anything looks off:

```sh
node scripts/verify-web.mjs doctor
```

Healthy output has `"ok": true`, `"errors": []`, expected `url` and `viewport`, and (once inside a project) a non-zero `canvas` (`width`, `height`, `bufferWidth`, `bufferHeight`). If `errors` is non-empty or `canvas` is `null` on `/projects/<id>`, stop and inspect the error before driving further.

## Drive

Inspect visible handles before clicking—prefer ARIA labels and visible text over hardcoded coordinates:

```sh
node scripts/verify-web.mjs snapshot
node scripts/verify-web.mjs click --label "Square canvas, 1080 by 1080"
node scripts/verify-web.mjs type --key d
node scripts/verify-web.mjs drag --canvas-from 0.25,0.35 --canvas-to 0.75,0.65 --steps 16
node scripts/verify-web.mjs inject-file --file path/to/photo.jpg --trigger-text "Open a photo"
```

- `drag` dispatches real multi-step CDP mouse events so RNGH `setPointerCapture` works cleanly (supports `--modifiers alt|shift|meta|ctrl`).
- `inject-file` injects a real local image into `expo-image-picker` without opening an OS dialog.
- Always test both wide (`1280×800`) and phone (`390×844 --mobile`) viewports when changing layout, chrome, docks, or overlays.

## Evidence

Save proof artifacts **outside** the torn-down session scratch dir (`/tmp/tuck-verify-<session>`), e.g. `/tmp/tuck-verify-evidence/<run>/`:

```sh
EVIDENCE=/tmp/tuck-verify-evidence/$(date +%s)
node scripts/verify-web.mjs screenshot --out "$EVIDENCE/after.png"
node scripts/verify-web.mjs canvas-read --sample 0.5,0.5 --out "$EVIDENCE/canvas.png"
node scripts/verify-web.mjs memory --webgl
node scripts/verify-web.mjs memory --canvaskit   # requires start --track-canvaskit
```

Proof standards:
- Exercise the real user path (button/shortcut/gesture), not internal store setters.
- Capture **before and after** evidence (screenshots, pixel RGBA changes from `canvas-read`, or failing-then-passing repro output) alongside `doctor` showing `errors: []`.
- Never claim a fix passed on a wrong surface (e.g. Jest-only for a `.web` bug, or wide viewport for a phone dock bug).

## Cleanup

Always tear down what you started—and confirm evidence survived teardown:

```sh
node scripts/verify-web.mjs cleanup
# If you started Metro in this session, stop ONLY your Metro PID:
kill "$METRO_PID" 2>/dev/null || true
ls -la "$EVIDENCE"
```

Never run `pkill node`, `killall`, or kill port `8081`. `cleanup` kills only the Chrome (and `--serve-export`) PIDs recorded in its session file and removes `/tmp/tuck-verify-<session>`, leaving `/tmp/tuck-verify-evidence/` intact.

## Helpers

- `node scripts/verify-web.mjs --help` — full command and flag reference (`start`, `doctor`, `navigate`, `snapshot`, `click`, `drag`, `type`, `inject-file`, `screenshot`, `canvas-read`, `memory`, `eval`, `cleanup`).
- Feature guides: [features/README.md](./features/README.md).
