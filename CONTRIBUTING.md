# Contributing

## Getting started

Tuck (`apps/tuck/`) includes local native modules, so it runs in a development build rather than Expo Go. After `pnpm install`, run `pnpm ios`, `pnpm android`, or `pnpm web`. See [docs/development.md](./docs/development.md) for simulator, device, and platform quirks.

## Before you push

CI runs all of these on every PR. Always run the first three; run the others when touching affected areas:

```sh
pnpm check       # Biome formatting and lint (pnpm format fixes)
pnpm knip        # unused files, exports, and dependencies
pnpm typecheck   # TypeScript across app and workspace packages
pnpm test        # Node unit tests (document, layers, store slices, modules, packages)
pnpm build:web   # static web export, service worker, and CSP check
```

If you change `apps/tuck/src/editor/` APIs or imports quoted by an "Inside Tuck" lesson, also verify `pnpm --dir apps/docs build` and update the lesson in the same change.

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org/): `feat: add text editing`, `fix: handle invalid image input`, `refactor: make Crop a tool`.

## Key conventions

See [AGENTS.md](./AGENTS.md) for the full list of conventions and platform footguns, and [docs/architecture.md](./docs/architecture.md) for module boundaries. The essentials:

- **One-way imports:** Outside `apps/tuck/src/editor/`, import only from `@/editor`, `@/editor/openDocument`, or `@/editor/core`. Critical boundaries are tested by `src/__tests__/imports.test.ts`.
- **Plain TypeScript core:** `editor/document/` and lowercase `.ts` files in `editor/layers/` import no React, React Native, or Skia.
- **Theme tokens:** Pull colors, typography, radii, and spacing from `ui/theme.ts` — never hardcode palette-specific colors.
- **Tools:** Each tool lives in `apps/tuck/src/editor/tools/<name>/` with a plain-TS spec and a definition. Its `useController` takes `ToolEnv`, the store, and preferences; only its views read `EditorContext`.
- **Tests:** Live in `__tests__/` beside the source file with explicit `.ts` import extensions (Node runs them via type stripping).
- **Platform overrides:** Put web variants in a `.web.ts` / `.web.tsx` file beside the native file with the same extension.
