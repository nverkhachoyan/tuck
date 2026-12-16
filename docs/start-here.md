# Start Here

Onboarding map for Tuck. Tuck is a local-first Expo photo editor rendered with Skia: original photos stay untouched, edits live in an immutable `EditorDocument`, live gestures run on the UI thread outside React, and native capabilities stay behind local Expo modules (`apps/tuck/modules/`).

## Workspace Overview

The repo is a pnpm workspace with three packages:

- `apps/tuck/` — the Expo app (iOS, Android, web) and local native modules (`modules/`)
- `apps/docs/` — "Inside Tuck", interactive Vite lessons running the real document, store, and renderer from the bottom up
- `packages/skia-text-input/` — `@tuck/skia-text-input`, in-place text editing on a Skia canvas

For the full folder breakdown and import boundaries, see [architecture.md](./architecture.md#workspace--module-map); for everything inside `src/editor/`, see [editor.md](./editor.md).

## Key Entry Points

| Path | What it owns |
|---|---|
| `apps/tuck/index.ts` / `index.web.ts` | Native and web bootstrap (web preloads CanvasKit beside Expo Router and disables SSR hydration). |
| `apps/tuck/src/app/_layout.tsx` & `src/app/` | Root shell and thin Expo Router routes (`/`, `/projects/[id]`, `/projects/[id]/export`, info pages). |
| `apps/tuck/src/session/projectSession.ts` | Active project lifecycle and autosave coordination between screens, storage, and editor store. |
| `apps/tuck/src/editor/core.ts` | Plain-TS editor entrypoint (`@/editor/core`): document/layer types, factories, validators. |
| `apps/tuck/src/editor/openDocument.ts` | Store entrypoint without Skia (`@/editor/openDocument`) for `session/` and non-drawing screens. |
| `apps/tuck/src/editor/index.ts` | Skia-backed editor entrypoint (`@/editor`): `Editor`, offscreen rendering, font loading. |
| `apps/tuck/src/editor/Editor.tsx` & `EditorWorkspace.tsx` | The open editor: `Editor` holds the mode and the active tool's session; `EditorWorkspace` draws the canvas, panels, and overlays from them. |
| `apps/tuck/src/__tests__/imports.test.ts` | Import boundary tests: plain-TS `document/` and `layers/`, lazy web Skia, and what `canvas/`, `tools/`, and `controls/` may import. |

## Core Commands

Run from the repo root (`pnpm` forwards app commands to `apps/tuck/`):

```sh
pnpm install                              # install workspace deps and copy web detection assets
pnpm ios                                  # build and launch iOS simulator dev client
pnpm android                              # build and launch Android emulator dev client
pnpm start                                # Metro server for an already-installed dev build
pnpm web                                  # web dev server
pnpm --dir apps/docs dev                  # interactive "Inside Tuck" lessons (http://localhost:5180)
```

### CI Checks

CI (`.github/workflows/checks.yml`) runs these on every push and pull request:

```sh
pnpm check                                # Biome format and lint (pnpm format to fix)
pnpm knip                                 # dead code and unused dependencies
pnpm typecheck                            # TypeScript across app and workspace packages
pnpm --dir packages/skia-text-input build # package build
pnpm --dir apps/docs build                # interactive lessons build (catches editor API drift)
pnpm test                                 # Jest for the app, Node for packages/
pnpm build:web                            # static web export, service worker, and CSP check
```

See [development.md](./development.md) for native build quirks, simulator/device commands, profiling, headless Chrome/CDP testing, and releases.

## Reading Map

### `docs/`

| Doc | Use when you need… |
|---|---|
| [architecture.md](./architecture.md) | App-wide workspace & module map, import rules, web/Vercel/SW deployment, and native shell notes. |
| [editor.md](./editor.md) | `src/editor/` module & tool map, checklists for adding a tool/stroke/layer, phone vs. wide layouts, rendering invariants, and the editor glossary. |
| [editor-traces.md](./editor-traces.md) | End-to-end walkthroughs of drawing a Pen stroke and applying a Cut action across `chrome/`, `tools/`, `canvas/`, `store/`, and `render/`. |
| [development.md](./development.md) | Native build quirks, dependencies/pnpm links, Android R8/telemetry verification, dev bundle loading, remote iOS builds, profiling, web/CDP testing, font/icon scripts, dependency patches, and releasing. |
| [platform-footguns.md](./platform-footguns.md) | Skia/CanvasKit rules, Web & React Native Web quirks, layout traps, gestures/worklets, and Expo/Native API footguns. |
| [on-device-detection.md](./on-device-detection.md) | Technical reference for `modules/image-analysis/` (Vision, ML Kit, MediaPipe, MobileSAM, MI-GAN, iOS simulator limits, web workers). |
| [GOTCHAS.md](./GOTCHAS.md) | Past non-obvious races, WebGL/WASM leaks, Skia/Android bugs, and how to trace them. |
| [store-listing/listing.md](./store-listing/listing.md) | App Store and Google Play listing copy and screenshot generation scripts. |

### Elsewhere in the repo

| Doc | Use when you need… |
|---|---|
| [apps/docs/README.md](../apps/docs/README.md) | Running or authoring "Inside Tuck" interactive bottom-up lessons (`document/`, `store/`, `render/`). |
| [DESIGN.md](../DESIGN.md) | Visual design system: day/night palettes, typography, spacing, and layout tokens. |
| [CONTRIBUTING.md](../CONTRIBUTING.md) | PR checklist, commit style, and key coding conventions. |
| [AGENTS.md](../AGENTS.md) | Core agent workflow: CI checks, coding conventions, and dev server/port rules. |
