# Contributing

## Getting started

See [docs/start-here.md](./docs/start-here.md) for setup, entry points, and commands, and [docs/development.md](./docs/development.md) for simulator, device, and platform quirks.

## Before you push

Run the [CI checks](./docs/start-here.md#ci-checks) before pushing. Always run `pnpm check`, `pnpm knip`, and `pnpm typecheck`; run `pnpm test`, `pnpm --dir packages/skia-text-input build`, and `pnpm build:web` when touching affected areas.

If you change `apps/tuck/src/editor/` APIs or imports quoted by an "Inside Tuck" lesson, also run `pnpm --dir apps/docs build` and update the lesson in the same change.

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org/): `feat: add text editing`, `fix: handle invalid image input`, `refactor: make Crop a tool`.

## Key conventions

See [AGENTS.md](./AGENTS.md) for coding conventions, [docs/platform-footguns.md](./docs/platform-footguns.md) for Skia/RNW/Expo footguns, and [docs/architecture.md](./docs/architecture.md) for module boundaries. The essentials:

- **One-way imports:** Outside `apps/tuck/src/editor/`, import only from `@/editor`, `@/editor/openDocument`, or `@/editor/core`. Critical boundaries are tested by `src/__tests__/imports.test.ts`.
- **Plain TypeScript core:** `editor/document/` and lowercase `.ts` files in `editor/layers/` import no React, React Native, or Skia.
- **Theme tokens:** Pull colors, typography, radii, and spacing from `ui/theme.ts` — never hardcode palette-specific colors.
- **Tools:** Each tool lives in `apps/tuck/src/editor/tools/<name>/` and is wired explicitly via `toolSpecs.ts` and `<ActiveToolSession>` (`activeTool.tsx`). Active tool hooks take `ToolEnv`, the store, and preferences; only tool views and Properties sections read `EditorContext`.
- **Tests:** Live in `__tests__/` beside the source file. The app's run in Jest (`jest-expo`), and `packages/` on Node.
- **Platform overrides:** Put web variants in a `.web.ts` / `.web.tsx` file beside the native file with the same extension.
