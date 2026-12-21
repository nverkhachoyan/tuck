# Contributing

## Getting started

See [docs/start-here.md](./docs/start-here.md) for setup, entry points, and commands, and [docs/development.md](./docs/development.md) for simulator, device, and platform quirks.

## Before you push

Run the [CI checks](./docs/start-here.md#ci-checks) before pushing. Always run `pnpm check`, `pnpm knip`, and `pnpm typecheck`; run `pnpm test`, `pnpm --dir packages/skia-text-input build`, and `pnpm build:web` when touching affected areas.

If you change `apps/tuck/src/editor/` APIs or imports quoted by an "Inside Tuck" lesson, also run `pnpm --dir apps/docs build` and update the lesson in the same change.

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org/): `feat: add text editing`, `fix: handle invalid image input`, `refactor: make Crop a tool`.

## Key conventions

Read [AGENTS.md](./AGENTS.md) for coding conventions, [docs/platform-footguns.md](./docs/platform-footguns.md) for Skia/RNW/Expo footguns, and [docs/architecture.md](./docs/architecture.md) for module boundaries. Essentials: one-way imports (only `@/editor`, `@/editor/openDocument`, `@/editor/core` outside `editor/`); plain-TS `document/` and lowercase `layers/`; theme tokens from `ui/theme.ts`; tools wired via `toolSpecs.ts` and `<ActiveToolSession>`; tests in `__tests__/`; `.web.ts`/`.web.tsx` counterparts beside native files.
