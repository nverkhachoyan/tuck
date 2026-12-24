# AGENTS.md

Start with [docs/start-here.md](docs/start-here.md) for the repo map, entry points, and doc index.

Paths below are relative to `apps/tuck/` unless rooted (`apps/docs/`, `docs/`, `packages/`, `patches/`, `vercel.json`).

## Checks & Git

- **CI checks** (`.github/workflows/checks.yml`):
  - `pnpm check` — Biome format/lint (`pnpm format` fixes)
  - `pnpm knip` — dead code and unused deps
  - `pnpm typecheck` — TS 7 across app and workspace packages
  - `pnpm test` — Jest for the app, Node for `packages/`
  - `pnpm --dir packages/skia-text-input build`
  - `pnpm --dir apps/docs build` — required when touching `editor/` APIs or imports quoted/used by lessons
  - `pnpm build:web` — required after changing `.web` files, entry files, assets, or untyped imports
- **Commits:** Conventional Commits (`feat: …`, `fix: …`, `refactor: …`); no co-author/"Generated with" lines.
- **Issues:** One issue per leftover bug/device check via `.github/ISSUE_TEMPLATE/` headings (search open issues first). Sentence-case title, no prefix; type label (`bug`, `task`, `enhancement`, `documentation`, `accessibility`) plus `tool: <name>`, `platform: …`, `needs device` when applicable.
- **Builds, deps, patches & releases:** Read [docs/development.md](docs/development.md) before changing `package.json`, `app.json`, `modules/`, `patches/`, or releasing. Always `pnpm install` at repo root (`invariants.test.ts` guards workspace `link:` deps).

## Conventions

- **Architecture & imports:** Imports flow downward (`app` → `screens` → `session` → `editor`/`projects`; `photos/` beside them, `ui/` and `platform/` beneath).
  - Outside `src/editor/`, import only `@/editor`, `@/editor/openDocument`, `@/editor/core` — no other barrels/shims.
  - `imports.test.ts` enforces boundaries (keep `biome.json` minimal). Prefer explicit unions/switches, positive ownership routers, single-source registries over type-erased plugins/inverted booleans.
  - Read [docs/editor.md](docs/editor.md) before tools/layers/strokes; [docs/architecture.md](docs/architecture.md) for modules/web/Vercel/SW.
- **Theme tokens:** Colors from `colors` (`ui/theme.ts`), text `typography`, radii `radii`, spacing `space` (one-off gaps literal).
  - No hardcoded palette colors (day/night chosen at launch). Draw over photos in `colors.selection`; fade with `fadeTo`. Literal font sizes only for Anton display, font previews, hidden 16px text input ([DESIGN.md](DESIGN.md)).
- **Naming & files:** PascalCase components, camelCase modules. Split files along cohesive responsibilities without trivial pass-through wrappers.
  - Prefer clear domain names (`openedFromLayerId`, `hasUnappliedWork`, `activeChromePanel`). Name the editor document `document`, never `doc` (DOM `document` hides missing params).
- **Platform & library rules:** Read [docs/platform-footguns.md](docs/platform-footguns.md) before Skia, Web/RNW UI, layout, gestures/worklets, or Expo native APIs; [docs/GOTCHAS.md](docs/GOTCHAS.md) when tracing races/leaks/crashes (add entries when fixed).
  - Guard browser APIs with `Platform.OS === "web"` (Hermes defines `window`; `typeof window === "undefined"` only skips Node/SSR prerender).
  - `invariants.test.ts` enforces `.web` parity/type-only imports, `expo-file-system` `.web` counterparts + awaited `write`/`move`/`copy`, no `toSorted`, no Skia `useImage`/`Paragraph`/`drawAsImage`/`drawAsImageFromPicture`, `<Canvas colorSpace="srgb">`, worklet hoisting/default-param rules, `bundledAsset` over `Asset.fromModule`, no Asyncify/`ort.webgpu` ONNX literals.
- **Root causes:** Trace faults to origin, not guards for impossible states. If two fixes sharing an assumption fail the same check, test the assumption before a third fix.
- **Tests & verification:** Tests live in `__tests__/` beside source, without file extensions.
  - Jest (`jest-expo`) loads iOS files in Node, so green `pnpm test` doesn't verify `.web`, worklets, Skia GPU, or native — verify on matching runtime with evidence (`scripts/verify-web.mjs` for web, the `device-checks` skill for iOS and Android, [docs/development.md](docs/development.md)).
  - When a change breaks `scripts/verify-web.mjs`, first find out whether the app or the script is wrong. Update the script in the same PR only if the app changed on purpose; never weaken a check just to silence it.
  - Import `describe`/`test`/`jest` from `@jest/globals`; Node-using files start with `/// <reference types="node" />`. `packages/skia-text-input` uses `node --test` (`.ts` extensions, no RN).
- **Code comments:** Default to none. Comment non-obvious *why* (invariants, gotchas, cross-file sync, workarounds, units/ranges) beside the governed line, or a contract comment at module boundaries. Never narrate code/types/diff. Comments stand alone with no links or plan-doc/section citations (stable `docs/*.md`/issue links as breadcrumbs are fine). Use `comment-cleanup` skill.
- **Test data:** Projects in simulators/emulators/local web storage are disposable; don't restore or report edits to them.

## Dev Servers & Ports

- **Never touch port 8081.** The user's Metro runs there — never kill, restart, bind, or send automated traffic. Always pass `--port` to `pnpm start`/`pnpm web`/`expo start`; reopen the dev client URL on your port after `expo run:ios --no-bundler`.
- **Agent port ranges:** `8082–8099` (Metro/static), `5180–5189` (Vite docs), `9333–9339` (Chrome CDP); see `.claude/launch.json`.
- **Reuse & ownership:** Check listeners (`lsof -nP -iTCP -sTCP:LISTEN`) and `cwd` (`lsof -a -p <pid> -d cwd`) before reusing Metro; never stop another session's server.
- **Clean up:** Stop only processes you started (by PID), never `pkill node`, `killall`, or `kill $(lsof -ti :<port>)` (except orphaned `PPID=1` agent-port servers or `/lean-machine`). Shut down every dev/static server and headless Chrome profile you started — idle Metro holds 1–2 GB.
