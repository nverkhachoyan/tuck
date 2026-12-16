# Inside Tuck

Interactive lessons on Tuck's codebase, from the bottom up: document, store, and rendering. Each lesson runs the app's real code and quotes live declarations directly from source.

For the upper editor stack (`chrome/`, `tools/`, `canvas/`), see [docs/architecture.md](../../docs/architecture.md) (module map and glossary) and [docs/editor-traces.md](../../docs/editor-traces.md) (end-to-end Pen stroke and Cut apply walkthroughs).

```sh
pnpm install
pnpm --dir apps/docs dev
```

Opens at `http://localhost:5180`.

## Adding a lesson

1. Create a component in `src/lessons/<chapter>/` and wire it into `src/lessons.ts` (entries without a component show as "soon").
2. Import real modules from `@src/…` (`apps/tuck/src/`) instead of copying code, and quote declarations with `<SourceView file="src/editor/document/geometry.ts" name="toLayerSpace" />`. Register any quoted file in `src/source/sources.ts`.
3. Put interactive steps in a `<Flow>`: each step explains what to try and checks live lesson state for completion.

`pnpm --dir apps/docs build` type-checks and bundles lessons against `apps/tuck/src/`. CI runs it, so changes to covered code require updating the affected lesson.

## Rendering lessons

The rendering chapter runs `apps/tuck/src/editor/render/` and `src/editor/layers/` on React Native Skia (CanvasKit) and React Native Web, linked from `apps/tuck/node_modules/`. `vite.config.ts` aliases `react-native` to `react-native-web`, prefers `.web` files, and shims native-only modules (`src/platform/`: Reanimated, asset registry, `expo-asset`, `expo-font`, `.ttf` requires). Any lesson importing Skia must load through `withSkia` (`src/lessons/render/loadSkia.ts`) so CanvasKit initializes first.
