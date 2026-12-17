---
name: readability-refactor
description: >-
  Audits and runs a structural readability refactor pass focused on fewer files
  and folders, lower Go-to-Definition hop counts, smaller prop bags, flatter
  structure, and cutting ceremonial abstractions—without hurting performance,
  memory, or runtime invariants. Use when the user asks for a structural
  readability refactor, codebase decluttering pass, or to flatten fragmented
  files and folders.
disable-model-invocation: true
---

# Readability Refactor

An editor's pass over codebase structure: cut bloat, collapse fragmentation, and shorten Go-to-Definition paths—not rearrange ceremony.

## North star

- **Fewer files and folders** to hunt through; delete single-caller micro-files and pass-through wrappers.
- **Lower hop counts** when tracing a feature from entry point to behavior.
- **Smaller prop bags** and cleaner ownership boundaries; prefer explicit typed shapes over repetitive switch dispatchers or `unknown` erasure.
- **Do not treat existing layout rules or boundary tests as sacred** when those rules themselves cause fragmentation—update `AGENTS.md`, architecture docs, interactive docs, and boundary tests so everything stays truthful and coherent.

## Hard constraints (never regress)

Before changing anything, list the codebase's non-negotiable runtime invariants and verify every edit preserves them:
- UI-thread worklets, memo/gesture stability, and zero extra React re-renders on hot paths.
- Component mount stability (e.g., never remounting GPU/WebGL canvases or running closed tools' hooks).
- Manual memory/resource lifecycles, platform `.web` counterparts, lazy-loading boundaries, and Node-testable pure-TS seams.

## Phase 1: Quantitative audit

Measure `HEAD` before pitching changes:
1. Inventory directories, file counts, line counts, and tiny files (`<= 55` lines) with production caller counts.
2. Spot structural smells:
   - Single-caller micro-files and pass-through wrappers
   - Blurry sibling folders with cross-imports or misplaced exports
   - Repeated `switch` dispatchers or mirrored boilerplate across sibling modules
   - Oversized orchestrators and giant prop bags
   - Duplicate helpers / listeners / platform workarounds
3. Check external/docs consumers (e.g., interactive docs or tests that import internal paths).

## Phase 2: Pitch & scope

- Present a concise phased plan with target file/line reductions, proposed folder renames/merges, and any genuine tradeoffs (1–2 questions max).
- For multi-PR passes, pair with `epic-plan` (file a GitHub Epic + linked sub-issues) and execute one phase per session via `issue-ship`.
- For single-PR tracked passes, pair with `issue-plan` and execute via `issue-ship` (or execute directly once aligned).

## Phase 3: Verify & walk through

- Run the repository's full CI suite (format/lint, dead-code check, typecheck, tests, package/docs/web builds).
- Walk the user through the result conversationally with:
  1. **Before / after directory trees**
  2. **File, directory, and line count deltas**
  3. **Concrete before / after code snippets** with file links so the clarity gain is immediately visible.
