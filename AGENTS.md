# AGENTS.md

Start with [docs/start-here.md](docs/start-here.md) for the repo map, entry points, and full documentation index (architecture, editor traces, development/builds/patches, platform footguns, on-device detection, design system, and gotchas).

Paths below are relative to `apps/tuck/` (`src/`, `modules/`, `app.json`) unless naming repo-root paths (`apps/docs/`, `docs/`, `packages/`, `patches/`, `vercel.json`).

## Checks & Git

- **CI checks** (`.github/workflows/checks.yml`):
  - `pnpm check` (Biome format/lint; `pnpm format` fixes)
  - `pnpm knip` (dead code and unused deps)
  - `pnpm typecheck` (TS 7 across app and workspace packages)
  - `pnpm test` (Jest for the app, Node for `packages/`)
  - `pnpm --dir packages/skia-text-input build`
  - `pnpm --dir apps/docs build` (required when touching `editor/` APIs or imports quoted/used by lessons)
  - `pnpm build:web` (required after changing `.web` files, entry files, assets, or untyped imports)
- **Commits**: Conventional Commits (`feat: …`, `fix: …`, `refactor: …`). No co-author or "Generated with" attribution lines.
- **Issues**: File one issue per leftover bug/device check using `.github/ISSUE_TEMPLATE/` headings (search open issues first). Sentence-case title with no prefix; add type label (`bug`, `task`, `enhancement`, `documentation`, `accessibility`) plus `tool: <name>`, `platform: …`, and `needs device` as applicable.
- **Builds, deps, patches & releases**: See [docs/development.md](docs/development.md) before changing `package.json`, `app.json`, `modules/`, `patches/`, or releasing. Always run `pnpm install` at the repo root (`src/__tests__/invariants.test.ts` guards workspace `link:` deps).

## Conventions

- **Architecture & imports**: Imports flow downward (`app` → `screens` → `session` → `editor` / `projects`, with `photos/` beside them, `ui/` and `platform/` beneath). Outside `src/editor/`, import only `@/editor`, `@/editor/openDocument`, or `@/editor/core` — no other internal barrels or compatibility shims; update call sites directly. `src/__tests__/imports.test.ts` enforces boundaries (keep `biome.json` minimal with no import rules). Prefer explicit typed unions/switches, positive ownership routers, and single-source registries over type-erased plugin abstractions or inverted boolean flags. Read [docs/editor.md](docs/editor.md) before adding tools, layers, or strokes, and [docs/architecture.md](docs/architecture.md) for app-wide module boundaries or web startup/Vercel/SW.
- **Theme tokens**: Take colors from `colors` (`ui/theme.ts`), text from `typography`, radii from `radii`, and spacing from `space` (one-off gaps may stay literal). Never hardcode palette-specific colors (day/night is chosen at launch). Draw over photos in `colors.selection`; fade with `fadeTo`. Literal font sizes only for Anton display text, font previews, and the hidden 16px text input (see [DESIGN.md](DESIGN.md)).
- **Naming & files**: PascalCase components, camelCase modules. Split files along cohesive responsibilities rather than braiding unrelated concerns into one file, while avoiding trivial pass-through wrappers. Prefer clear, non-overloaded domain names (`openedFromLayerId`, `hasUnappliedWork`, `activeChromePanel`). Always name the editor document `document`, never `doc` (global DOM `document` hides missing params).
- **Platform & library rules**: Read [docs/platform-footguns.md](docs/platform-footguns.md) before editing Skia, Web/RNW UI, layout, gestures/worklets, or Expo native APIs, and [docs/GOTCHAS.md](docs/GOTCHAS.md) when tracing races/leaks/crashes (add new entries when fixed). Always-on rules: guard browser APIs with `Platform.OS === "web"` (Hermes defines `window`; use `typeof window === "undefined"` only to skip Node/SSR prerender); `src/__tests__/invariants.test.ts` enforces `.web` extension parity, no `toSorted`, no Skia `useImage`/`Paragraph`, and `<Canvas colorSpace="srgb">`.
- **Root causes & debugging**: Trace faults to their origin rather than adding defensive guards for impossible states. If two fixes sharing one assumption fail the same check, stop and test the assumption directly before writing a third fix.
- **Tests & verification**: Put tests in `__tests__/` beside the source file without file extensions. App tests run in Jest (`jest-expo`) and load iOS files in Node, so a green `pnpm test` does not verify `.web` files, gestures/worklets, Skia GPU rendering, or native behavior — verify changes on the matching runtime with concrete output/evidence (see the `verify-tuck` skill and [docs/development.md](docs/development.md)). Import `describe`, `test`, and `jest` from `@jest/globals`, and start files using Node modules with `/// <reference types="node" />`. `packages/skia-text-input` runs on `node --test` (use `.ts` extensions; keep tested files free of React Native).
- **Code comments**: Default to no comment. Comment non-obvious *why* (invariants, gotchas, cross-file sync obligations, workarounds, units/ranges) adjacent to the line it governs, or add a brief contract comment at a key module boundary. Never narrate code, restate types/names, or narrate the diff. Comments must stand alone without links; never cite temporary plan docs or section numbers (stable `docs/*.md` paths or issue links are fine as trailing breadcrumbs). Use the `comment-cleanup` skill for cleanup passes.
- **Test data**: Projects in simulators, emulators, and local web storage are disposable test data; don't restore or report edits to them.

## Dev Servers & Ports

- **Never touch port 8081.** The user's own Metro runs there — never kill, restart, bind to it, or send automated traffic to it. Always pass `--port` to `pnpm start` / `pnpm web` / `expo start`, and reopen the dev client URL on your port after `expo run:ios --no-bundler`.
- **Agent port ranges**: `8082–8099` (Metro / static servers), `5180–5189` (Vite docs), `9333–9339` (Chrome CDP). Check `.claude/launch.json` for standard launch configs.
- **Reuse & ownership**: Check running listeners (`lsof -nP -iTCP -sTCP:LISTEN`) and verify `cwd` (`lsof -a -p <pid> -d cwd`) before reusing a Metro server. Never stop another session's server.
- **Clean up**: Stop only processes you started (by PID), never `pkill node`, `killall`, or `kill $(lsof -ti :<port>)` (except orphaned `PPID=1` agent-port servers or `/lean-machine`). Shut down every dev server, static server, and headless Chrome profile you started before finishing — an idle Metro holds 1–2 GB.
