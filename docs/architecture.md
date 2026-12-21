# Architecture

Tuck keeps the original photo untouched and models edits as an immutable `EditorDocument`. Layer transforms live in document-space coordinates (independent of preview resolution). During a gesture, live transforms run on the UI thread outside React and commit to the document when the gesture ends. Skia draws the entire editing surface, offscreen exports, and project thumbnails; React Native views render only the surrounding chrome. Native code stays behind narrow local Expo modules (`modules/`).

For everything inside `apps/tuck/src/editor/` (subfolders, tools, extension checklists, phone vs. wide layouts, rendering invariants, and glossary), see [editor.md](./editor.md).

## Workspace & Module Map

The repo is a pnpm workspace:
- `apps/tuck/` — the Expo app (paths below are relative to `apps/tuck/` unless rooted)
- `apps/docs/` — "Inside Tuck", interactive Vite lessons importing real `apps/tuck/src/` modules via `@src` and quoting declarations via `SourceView`
- `packages/skia-text-input/` — `@tuck/skia-text-input`, in-place Skia text editing (`/core` plain-TS grapheme/caret/navigation layout + root primitives `HiddenTextInput`, `Caret`, `SelectionHighlight`, `CompositionUnderline`, `SelectionHandles`, `EditMenu`, `useCanvasTextGesture`, plus turnkey `useSkiaTextInput` / `SkiaTextInput`); consumes `.ts` source directly in dev (`lib/` built for publish)
- Root — tooling (`biome.json`, `knip.json`, TypeScript 7), `docs/`, `patches/`, and `vercel.json`

### App layers (`apps/tuck/src/`)

| Folder | Role |
|---|---|
| `app/` | Thin Expo Router route files only (`/projects/[id]`, `/projects/[id]/export`, info pages, `+html.tsx`, `+native-intent.ts`). |
| `screens/` | Screen folders (`home/`, `editor/`, `export/`, `info/`). Screens call `session/` and never import each other. Home provides the `Templates` filter, tonal `Template` badge, `TemplatePickerDialog` / `TemplatePickerSheet` (saved templates plus `STARTER_TEMPLATES`), and `Use template` / `Edit template` / `Save as template` / `Use as template` actions. `export/` provides Export v2: `supportedExportFormats()` feeds the runtime format list (JPEG, PNG, WebP with quality), `documentFromSelection` powers Selection Only scope, and `useExportActions` handles save/share/copy (`EditorWorkspace` `Cmd+Shift+C` quick copy PNG uses the same selection document on web). |
| `session/` | Single owner of the active project session (`projectSession.ts` pure controller, `appSession.ts` singleton, `useProjectSession.ts`, `useAutosave.ts`). `projectSession.ts` exposes `startFromTemplate` for zero-asset starter documents and `useProjectAsTemplate` to open a copy. |
| `editor/` | Self-contained editor component and engine; knows nothing of projects, photos, or routing (communicates through `EditorHost`). Includes device-local `savedKits/` (`kitStorage.ts` under `Paths.document/kits/`, `kitStorage.web.ts` in its own `"tuck-kits"` IndexedDB store). See [editor.md](./editor.md). |
| `photos/` | Picking, pasting, dropping, or receiving shared photos; re-encodes stored image (JPEG opaque / PNG transparent) and canvas preview in one pass, applying EXIF orientation so stored images are always upright. |
| `projects/` | Local project storage (`projectFile.ts` versioned format with `PROJECT_VERSION = 6`, `SUMMARY_VERSION = "6.4"`, and `SavedProject.template?: boolean` omitted when false, `projectStorage(.web).ts`, `openProjects.ts`, `projectLibrary.ts`, `autosaveQueue.ts`, `projectService.ts`, `starterTemplates.ts` with 4 zero-asset starter templates importing only `@/editor/core` so Home never statically reaches Skia). Home lists projects from a small summary saved beside each project file and made again when it's missing or out of date. Stores per-image previews alongside photos (IndexedDB on web; purgeable `Paths.cache/previews/<id>/` on native). Portable `.tuck` project archives use `storedZip.ts` (`packZip`/`unpackZip` stored-ZIP codec with entry/size limits), `tuckArchive.ts` (`packTuckArchive`/`unpackTuckArchive`/`tuckArchiveFileName` with manifest, `template` round-trip, and referenced photos), and `projectTransfer(.web).ts` (`exportTuckFile`/`pickTuckFile`); `projectLibrary.ts` exposes `exportProjectArchive`/`importProjectArchive`/`setProjectTemplate`, `openProjects.ts` persists `template` across autosaves and exports and exposes `createProjectFromDocument`, and Home also accepts dropped `.tuck` files through `usePhotoDrop.web.ts` (`onTuckFile`). |
| `ui/` | Theme tokens and control density (`theme.ts`), interaction helpers (`interaction.ts`), shared `controls/`, `overlays/` (`Popover`, `Dialog`, sheets, toasts, alerts, `BusyBanner`, `Announcement`), and `color/` pickers/math. |
| `site.tsx` | The website's address, the support email, and `PageHead` (page titles and metadata), used by routes and screens. |
| `platform/` | OS ports (`preferenceStore`/`usePreference`, haptics, temporary files, `perf.ts`, `usePhotoDrop`, `skia(.web).ts` / `withSkia.tsx`, service worker). |

### Local native modules (`apps/tuck/modules/`)
Autolinked without `package.json` entries:
- `modules/image-analysis/` (imported as `image-analysis`) — on-device face, text, subject, and object detection; see [on-device-detection.md](./on-device-detection.md).
- `modules/share-target/` — iOS Share Extension and Android `ShareActivity`.
- `modules/process-memory/` (imported as `process-memory`) — iOS process memory footprint for the Dev HUD.
- `modules/emoji-font/` (imported as `emoji-font`) — Android EmojiCompat font loader from Google Play services for Skia text.

## Import Boundaries & Platform Files

Imports flow strictly downward:

```text
app → screens → session → editor / projects   (photos/ beside them)
                         ↘ ui → platform      (site.tsx used only by app & screens)
```

Key rules:
- `photos/` and `projects/` import only `@/editor/core` from the editor.
- Outside `src/editor/`, import only `@/editor`, `@/editor/openDocument`, or `@/editor/core` (no other internal barrels or compatibility shims; update call sites directly). Nothing inside `src/editor/` imports routes, screens, `session/`, `photos/`, `projects/`, `site.tsx`, or `expo-router`.
- Inside `src/editor/`:
  - `document/` and lowercase `.ts` files in `layers/` are plain TypeScript (no React, React Native, Skia, or Expo; exception: `textLayerLayout.ts`).
  - `layers/` views and `render/` import only each other and plain `document/`/`layers/` files — never the store, and one layer view never imports another.
  - `canvas/` imports only `controls/`, `layers/`, `render/`, and `document/` — never `editorMode`, `tools/`, or `chrome/`.
  - Tools and `chrome/layersPanel/` never import each other; tools never import other tools, except `cut/` → `fill/`, one way (only `toolSpecs.ts`, `activeTool.tsx`, `useEditorTools.ts`, `useToolVariants.ts`, `PanelViews.tsx`, and `PropertiesPanel.tsx` wire tools together).
  - Active tool hooks run in `<ActiveToolSession>` above `EditorContext` (reading `ToolEnv`, store, preferences); only tool views and Properties sections read `tools/editorContext.ts`.
  - `chrome/` renders the tools and `controls/`; nothing in `tools/` or `controls/` imports `chrome/`.
  - `controls/` imports only `document/` and `layers/` from `editor/`; `detection/` imports nothing from `editor/`; `savedStickers/` imports only `render/`, `layers/`, and `document/`.
  - `ui/` never imports app code except `platform/preferenceStore` in `theme.ts`. `platform/` imports only itself, and `site.tsx` nothing from the app.

`biome.json` has no import rules; `src/__tests__/imports.test.ts` enforces the high-risk boundaries (plain-TS `document/` & `layers/`, no static Skia from `index.web.ts` or `src/app/`, no `editorMode`, `tools/`, or `chrome/` in `canvas/`, no `chrome/` in `tools/` or `controls/`, no tool importing another except `cut/` → `fill/`).

Platform differences use `.web.ts` / `.web.tsx` files beside their native counterparts with identical extensions; `.web` files can only import types from their counterpart (checked by `src/__tests__/invariants.test.ts`). Guard browser APIs with `Platform.OS === "web"` (Hermes defines `window`; use `typeof window === "undefined"` only to skip Node/SSR prerendering).

## Web & Deployment

- **Lazy Skia startup:** `index.web.ts` starts preloading CanvasKit (`platform/skia.web.ts`) beside a dynamic `import("expo-router/entry")` (after importing `expo` to install Metro's async chunk loader). Drawing routes wrap with `withSkia`; non-drawing routes and `src/app/` never reach Skia statically.
- **No hydration:** `__EXPO_ROUTER_HYDRATE__ = false` in `index.web.ts` because server HTML cannot match the client's chosen palette or icon font; `+html.tsx` applies the saved palette early.
- **Routes & error recovery:** `/projects/[id]` opens directly from storage via `useProjectSession`; `/projects/[id]/export` mounts as a `containedTransparentModal` over the editor. `unstable_settings.screenErrorBoundary` retries in place without reloading the page (losing unsaved state).
- **Vercel & CI deploys:** Vercel Git integration is disabled; GitHub Actions builds and deploys via `vercel deploy --prebuilt`. PRs get preview deployments, merges to `main` alias to `staging.tuck.tools` (via a protected `staging` branch), and pushing a `v*.*.*` tag (`release.yml`) deploys to `www.tuck.tools` and publishes the GitHub Release (prerelease tags skip deploy). See [development.md](./development.md#releasing) for release commands.
  - `vercel.json` enables `cleanUrls` and rewrites dynamic routes without `.html` (`/projects/:id` → `/projects/[id]`); `build:web` copies `+not-found.html` to `404.html`.
- **CSP:** `vercel.json` restricts sources to `'self'`, `blob:`, `data:`, and `'wasm-unsafe-eval'`. `scripts/check-csp.mjs` verifies inline script hashes during `build:web`. Keeping `connect-src 'self'` blocks MediaPipe telemetry.
- **Service worker:** `build:web` generates `dist/sw.js` from `scripts/service-worker.js`, precaching core assets and caching detection engines/stickers on first use. Unhashed files revalidate via ETag; cache lookups check `CURRENT` before older versions. Registered in production only. To remove the service worker, deploy a self-unregistering `sw.js`.
- **Shared photos:** Web `share_target` posts through the service worker into the `tuck-shared` cache and redirects to `/?shared=…`; `file_handlers` arrive via `window.launchQueue`.

## Native

- `ios/` and `android/` are generated by `expo prebuild`; keep all native config in `app.json` and config plugins.
- iOS 27 requires Scene lifecycle adoption (provided by Expo 58's `SceneDelegate.swift`).
- iPad (`ios.supportsTablet`) supports all four orientations and resizable windows; iPhone stays portrait.
- `modules/share-target` copies incoming shared images into the iOS App Group (`group.<bundle id>`) or Android cache and opens `<scheme>://share?file=<name>`, mapped by `src/app/+native-intent.ts` via `router.dismissTo`.

See [start-here.md](./start-here.md) for the full documentation map.
