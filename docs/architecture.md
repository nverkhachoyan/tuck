# Architecture

Tuck keeps the original photo untouched and models edits as an immutable `EditorDocument`. Layer transforms use document-space coordinates independent of preview resolution. During a gesture, live transforms run on the UI thread outside React and commit when it ends. Skia draws the editing surface, offscreen exports, and project thumbnails; React Native views render only the chrome. Native code stays behind local Expo modules (`apps/tuck/modules/`).

For `apps/tuck/src/editor/`, see [editor.md](./editor.md). For entry points and commands, see [start-here.md](./start-here.md).

## Workspace & Module Map

pnpm workspace; app paths below are relative to `apps/tuck/`.
- `apps/tuck/` — Expo app (iOS, Android, web) and local native modules (`modules/`).
- `apps/docs/` — "Inside Tuck", interactive Vite lessons importing real `apps/tuck/src/` modules via `@src` and quoting declarations via `SourceView`.
- `packages/skia-text-input/` — `@tuck/skia-text-input`, in-place Skia text editing (`/core` plain-TS layout + root primitives + `useSkiaTextInput`/`SkiaTextInput`); consumes `.ts` source in dev, `lib/` built for publish.
- Root — tooling (`biome.json`, `knip.json`, TS 7), `docs/`, `patches/`, `vercel.json`.

### App layers (`apps/tuck/src/`)

| Folder | Role |
|---|---|
| `app/` | Thin Expo Router routes (`/projects/[id]`, `/export`, info, `+html.tsx`, `+native-intent.ts`). |
| `screens/` | Screen folders (`home/`, `editor/`, `export/`, `info/`); call `session/` and never import each other. |
| `session/` | Active project session owner (`projectSession.ts` controller, `appSession.ts`, `useProjectSession.ts`, `useAutosave.ts`); starter/template actions. |
| `editor/` | Self-contained editor engine; knows nothing of projects/photos/routing (`EditorHost`). Includes device-local `savedKits/` (native `Paths.document/kits/`, web `"tuck-kits"` IndexedDB). See [editor.md](./editor.md). |
| `photos/` | Pick (single or multi via `pickPhotos`, `MAX_PICKED_PHOTOS = 12`), paste, drop, or receive shared photos; re-encodes stored image (JPEG opaque / PNG transparent) and preview in one pass, applying EXIF orientation. Multi-photo import re-encodes strictly one at a time (`for ... of` + `await`) so at most one full-size decoded bitmap is alive at once; web multi-drop/paste lives in `usePhotoDrop.web.ts` (`MAX_DROPPED_PHOTOS = 12`). |
| `projects/` | Local project storage, summaries, previews, and portable `.tuck` archives. |
| `ui/` | Theme tokens/density (`theme.ts`), `interaction.ts`, shared `controls/`, `overlays/` (`Popover`, `Dialog`, sheets, toasts, alerts, `BusyBanner`, `Announcement`), `color/`. |
| `site.tsx` | Website address, support email, `PageHead` (titles/metadata), used by routes/screens. |
| `platform/` | OS ports (`preferenceStore`/`usePreference`, haptics, temp files, `perf.ts`, `usePhotoDrop`, `skia(.web).ts`/`withSkia.tsx`, service worker) plus `indexedDb.ts`, the shared web IndexedDB helper (`createIndexedDatabase`) used by `projects/`, `savedKits/`, and `savedStickers/`. |

**`screens/` details:**
- Home: `Templates` filter, `Template` badge, template pickers (saved + `STARTER_TEMPLATES`), template actions. A template's card opens a copy wherever it's listed; only `Edit template` opens the template.
- Export v2: `supportedExportFormats()` (JPEG/PNG/WebP + quality), `documentFromSelection` for Selection Only, save/share/copy (`Cmd+Shift+C` quick copy PNG shares the selection document).

**`projects/` details:**
- Storage: `projectFile.ts` (`PROJECT_VERSION = 6`, `SUMMARY_VERSION = "6.7.<drawing version>"`, optional `template`), `projectStorage(.web).ts`, autosave queue, `projectService.ts`.
- Summaries/previews: Home lists from a summary saved beside each project file, rebuilt when missing/stale; previews live alongside photos (IndexedDB web; purgeable `Paths.cache/previews-<size>/<id>/` native). A thumbnail older than its document is never listed, whatever the document holds: it may show what was since cropped, deleted, or covered, so Home shows a placeholder until a new one is drawn. One of a project with a redaction must also be drawn by the current `THUMBNAIL_DRAWING_VERSION`, so raise that whenever a fix changes what a redaction hides; saved kits follow that rule too.
- Other tabs (web): `projectStorage.web.ts` tells them by `BroadcastChannel` which project it's about to save with an outdated picture, and which it saved or removed: the id only. Home hides the picture on the first and reads that one project again on the second. A tab shown again lists everything, as it may have missed some.
- Templates: `starterTemplates.ts` (4 zero-asset starters importing only `@/editor/core` so Home never reaches Skia; `Before / After Split` and `Step-by-Step Guide` include real rectangle `photoSlot`s); `openProjects.ts` persists `template` and exposes `createProjectFromDocument`.
- Archives: `storedZip.ts` (limits), `tuckArchive.ts` (manifest, `template`, photos), `projectTransfer(.web).ts`, archive import/export in `projectLibrary.ts`; Home accepts dropped `.tuck` via `usePhotoDrop.web.ts` (`onTuckFile`).

### Local native modules (`apps/tuck/modules/`)
Autolinked without `package.json` entries:
- `modules/image-analysis/` — on-device face/text/subject/object detection; see [on-device-detection.md](./on-device-detection.md).
- `modules/share-target/` — iOS Share Extension and Android `ShareActivity`.
- `modules/process-memory/` — iOS process memory footprint for the Dev HUD.
- `modules/emoji-font/` — Android EmojiCompat font loader for Skia text.

## Import Boundaries & Platform Files

Imports flow strictly downward:

```text
app → screens → session → editor / projects   (photos/ beside them)
                         ↘ ui → platform      (site.tsx used only by app & screens)
```

Key rules:
- `photos/` and `projects/` import only `@/editor/core` from the editor.
- Outside `src/editor/`, import only `@/editor`, `@/editor/openDocument`, or `@/editor/core` (no internal barrels/shims). Nothing in `src/editor/` imports routes, screens, `session/`, `photos/`, `projects/`, `site.tsx`, or `expo-router`.
- Inside `src/editor/`:
  - `document/` and lowercase `layers/` `.ts` files are plain TS (no React/RN/Skia/Expo; except `textLayerLayout.ts`).
  - `layers/` views and `render/` import only each other and plain `document/`/`layers/` files — never the store; one layer view never imports another.
  - `canvas/` imports only `controls/`, `layers/`, `render/`, `document/` — never `editorMode`, `tools/`, `chrome/`.
  - Tools and `chrome/layersPanel/` never import each other; tools never import tools except `cut/` → `fill/`, one way (only wiring files join tools).
  - Active tool hooks run in `<ActiveToolSession>` above `EditorContext`; only tool views and Properties sections read `tools/editorContext.ts`.
  - `chrome/` renders tools and `controls/`; `tools/` and `controls/` never import `chrome/`.
  - `controls/` imports only `document/`/`layers/` from `editor/`; `detection/` imports nothing from `editor/`; `savedStickers/` imports only `render/`, `layers/`, `document/`.
  - `ui/` never imports app code except `platform/preferenceStore` in `theme.ts`; `platform/` imports only itself; `site.tsx` nothing from the app.

`biome.json` has no import rules; `src/__tests__/imports.test.ts` enforces the high-risk boundaries (plain-TS files, lazy web Skia, `canvas/`/`tools/`/`controls/` isolation).

Platform differences use `.web.ts`/`.web.tsx` beside identical-extension natives; `.web` files only type-import their counterpart (`src/__tests__/invariants.test.ts`). Guard browser APIs with `Platform.OS === "web"` (Hermes defines `window`; `typeof window === "undefined"` only skips Node/SSR prerender).

## Web & Deployment

- **Lazy Skia:** `index.web.ts` preloads CanvasKit (`platform/skia.web.ts`) beside a dynamic `import("expo-router/entry")` (after importing `expo` for Metro's async chunk loader). Drawing routes wrap with `withSkia`; other routes and `src/app/` never reach Skia statically.
- **No hydration:** `__EXPO_ROUTER_HYDRATE__ = false` in `index.web.ts` (server HTML can't match palette/icon font); `+html.tsx` applies the saved palette early.
- **Routes & recovery:** `/projects/[id]` opens from storage via `useProjectSession`; `/export` mounts as a `containedTransparentModal` over the editor. `unstable_settings.screenErrorBoundary` retries in place without reloading (losing unsaved state).
- **Vercel & CI:** Vercel Git integration is disabled; GitHub Actions builds/deploys via `vercel deploy --prebuilt`. PRs get previews, merges to `main` alias `staging.tuck.tools` (protected `staging`), `v*.*.*` tags (`release.yml`) deploy to `www.tuck.tools` and publish the GitHub Release (prerelease skips deploy). See [development.md](./development.md#releasing).
    - `vercel.json` enables `cleanUrls`, rewrites `/projects/:id` → `/projects/[id]`; `build:web` copies `+not-found.html` to `404.html`.
- **CSP:** `vercel.json` allows `'self'`, `blob:`, `data:`, `'wasm-unsafe-eval'`; `scripts/check-csp.mjs` verifies inline script hashes during `build:web`; `connect-src 'self'` blocks MediaPipe telemetry.
- **Service worker:** `build:web` generates `dist/sw.js` (precaches core assets, caches detection engines/stickers on first use; ETag revalidation; checks `CURRENT` before older versions; production only). Removing it needs a self-unregistering `sw.js`.
- **Shared photos:** Web `share_target` posts through the service worker into `tuck-shared` and redirects to `/?shared=…`; `file_handlers` arrive via `window.launchQueue`.

## Native

- `ios/` and `android/` are generated by `expo prebuild`; keep native config in `app.json` and config plugins.
- iOS 27 requires Scene lifecycle adoption (provided by Expo 58's `SceneDelegate.swift`).
- iPad (`ios.supportsTablet`) supports all four orientations and resizable windows; iPhone stays portrait.
- `modules/share-target` copies incoming shared images into the iOS App Group (`group.<bundle id>`) or Android cache and opens `<scheme>://share?file=<name>`, mapped by `src/app/+native-intent.ts` via `router.dismissTo`.

See [start-here.md](./start-here.md) for the full documentation map.
