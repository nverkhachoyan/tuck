---
name: correct
description: >-
  Turns recurring agent mistakes or repeated corrections into durable repo
  safeguards instead of more prose: mines history, GOTCHAS, and footguns for
  mistake classes, fixes each at the highest level that holds (architecture,
  types, invariant test/CI check, behavior test, docs last), proves each new
  check fails on a real violation, and deletes replaced prose. Use when the
  user says agents keep making the same mistake or invokes /correct.
disable-model-invocation: true
---

# Correct

When agents repeat a mistake, change the repo so the next agent cannot make it. Assume a future agent only sees the files it opens, copies the nearest pattern, and takes the shortest path that compiles.

## 1. Identify mistake classes

If the user named a mistake, start there. Otherwise inspect recent commits/reverts, PR review comments, `docs/GOTCHAS.md`, `docs/platform-footguns.md`, and `AGENTS.md`. Group recurring failures into distinct classes (a pattern that happened 2+ times, or a high-cost single bug like a crash/leak/bad deploy).

## 2. Pick the highest level that holds

Evaluate levels in strict order and stop at the first one that prevents the mistake cleanly without locking in brittle structure:

1. **Architecture / single source of truth** — give state one owner, remove dead/legacy patterns an agent might copy, replace hand-synced lists with one table.
2. **Types** — make illegal states unrepresentable or narrow signatures so bad calls fail `pnpm typecheck`.
3. **CI / invariant check** — add a focused check in `apps/tuck/src/__tests__/invariants.test.ts` (keep `biome.json` minimal) whose failure message names the exact replacement file, API, or pattern.
   - *Guardrail:* do **not** encode speculative or unaudited architectural/import boundary rules that will rot as the codebase evolves. Encode concrete runtime, build, or platform invariants (crashes, leaks, bundler footguns, duplicate deps).
4. **Behavior test** — assert user-observable behavior so the test fails when behavior breaks and survives internal refactors.
5. **Docs / `AGENTS.md` (last resort)** — only for irreducible judgment calls that cannot be checked mechanically.

## 3. Prove and clean up

For each accepted class (one focused commit per class when shipping multiple):
1. Implement the fix or check.
2. **Prove the check fails** on a real past violation (either via a dedicated scanner unit test or a temporary scratch violation that you revert) — a check never seen failing proves nothing.
3. Run the repo CI checks (`pnpm check`, `pnpm typecheck`, `pnpm test`).
4. **Delete duplicate prose** in `AGENTS.md` or `docs/` that the new check now enforces (leave at most a one-line pointer if the *why* still helps readers).

## Output

For each class: evidence (commits/files/gotchas), chosen enforcement level, why a higher level did not fit, how the new check was proven to fail, and any prose removed.
