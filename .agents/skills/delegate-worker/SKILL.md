---
name: delegate-worker
description: >-
  Flagship-to-worker delegation workflow. Use when a flagship model plans,
  delegates scoped scouting, bug fixes, tests, or feature slices to a
  cheaper/faster worker model (e.g., a flash or open-weight model), and
  reviews the resulting diff before integrating or shipping.
disable-model-invocation: true
---

# Delegate Worker

Use a flagship model as **Architect + Reviewer** and a cheaper/faster worker
model (e.g., a flash or open-weight model) as **Scout + Implementer** to keep
costs low without paying a flagship cleanup tax.

Rely on the current repository's own docs (`AGENTS.md`, `CLAUDE.md`, CI
workflows, architecture/gotcha docs) and local skills for project-specific
invariants, verification commands, and shipping rules.

## Division of labor

| Delegate to worker | Keep on the flagship |
| --- | --- |
| Codebase scouting and call-site tracing | Architecture, ambiguous scoping, and cross-cutting invariants |
| Well-specified bug fixes with a clear repro | Deep root-cause debugging (symptom far from cause) |
| Unit tests, mechanical refactors, docs updates | Visual, GPU/canvas, gesture/worklet, or cross-platform runtime bugs that unit tests cannot prove |
| Bounded feature slices with an explicit spec | Reviewing diffs, catching subtle bugs, and landing changes |

A visual or runtime bug can go to a worker when the issue already has a measured
repro. The brief must then ask for the same measurement before and after the fix.

Skip delegation when a change is trivial (a few lines you can edit directly in
one turn) or when the task is too ambiguous to specify cleanly.

## Worker defaults

- **Model & reasoning:** Use the models the user or the calling skill names, and
  never silently switch if one is unavailable. Otherwise:

  | Role | Default |
  | --- | --- |
  | Implementer | `claudeAgent/claude-sonnet-5-6`, high |
  | Escalation | `claudeAgent/claude-opus-5-6`, medium |
  | Read-only scout | the implementer's model, low |

- **Escalation:** An attempt fails when its checks fail, the bug still
  reproduces, or review finds a substantive gap. Send the second attempt to the
  same worker, which already has the context. After two failed attempts, reset
  the checkout and brief the escalation model from scratch, with a few lines on
  what was tried and why it failed. If that fails twice too, stop and ask the
  user. Start with the escalation model only when the task is clearly too complex
  for the default.
- **Dispatch:** In T3 Code, use `delegate_task` with `target` set to the
  provider, model and `options.effort`. Elsewhere, use the harness's own
  subagents. Wait for the result to arrive; don't poll.
- **Isolation:** Run read-only scouting and **synchronous** single-worker edits
  in the **shared checkout** (`isolation: "shared"`) on a clean feature branch
  so workers reuse existing `node_modules/`, workspace builds, and native/web
  build caches without cold reinstalls or rebuilds. Commit a clean git
  checkpoint before dispatching each worker so rollback is a one-command
  `git reset --hard`. Use an isolated worktree (`isolation: "worktree"`) only
  when running concurrent editing workers or when a separate PR per child is
  explicitly needed.
- **Other machines:** A delegate on the Mac works in its one clone, never a
  worktree, and only for what `device-checks` says needs it.

## Step 1: Prepare a high-signal brief

### For scouting (read-only)

State the exact question, search scope, and required output (file paths, line
numbers, call sites, and key snippets). Explicitly specify **read-only / no
edits**.

### For implementation (file edits)

The quality of the brief is the main lever for zero-cleanup runs. Before
delegating an edit:

1. **Read the target files, their test harness, and the repo's instructions
   (`AGENTS.md` / CI config) first.** Spot subtle constraints (test harness
   quirks, platform/runtime gaps where unit tests don't cover the real surface,
   import/boundary rules, ordering or state assumptions) that a fresh worker
   without parent context would otherwise miss.
2. **Write a crisp, self-contained brief** containing:
   - **Exact files to modify** (and any files not to touch).
   - **Concrete requirements and edge cases** (every acceptance criterion, plus
     the subtle gotchas you just spotted).
   - **Relevant repo invariants & pointers only:** Distill the specific rules
     from `AGENTS.md` and project docs that apply to this slice (module
     boundaries, style/comment rules, platform guards, dev-server/port rules if
     running servers). Point the worker to relevant project docs or skills
     (e.g., runtime verification or comment-cleanup skills) instead of pasting
     whole docs.
   - **Exact verification commands** to run before finishing: targeted tests
     first, then the repo's relevant CI checks (format/lint, typecheck,
     dead-code or build checks as applicable). State explicitly if unit tests
     alone cannot prove the change and whether runtime verification is expected
     from the worker or reserved for the flagship.
   - **Checkout hygiene:** Leave changes uncommitted in the checkout (unless
     committing is explicitly requested), clean up any dev servers or background
     processes started, and start no subagents.
   - **Report:** Under 200 words: cause, files changed, before and after
     measurements, checks run, evidence paths, and open doubts. No logs or diffs.
   - *Worktree tip (parallel runs only):* If a fresh worktree is missing
     workspace dependencies, the worker can run the repo's offline/frozen
     install (e.g., `pnpm install --frozen-lockfile --prefer-offline`) before
     running checks.

## Step 2: Review the diff before integrating

Never rely on the worker's summary alone, and don't redo its work either: skip
checks it already passed unless the code changed since, and open evidence only
where the numbers leave a doubt.

1. Inspect `git status --short` and the full `git diff` in the worker's
   checkout.
2. Check for:
   - Subtle edge cases (error paths, cleanup/teardown, platform parity,
     ordering or timezone assumptions).
   - Test quality (do the new tests actually exercise the failure mode rather
     than mocking it away?).
   - Scope creep, comment noise, or violations of repo invariants (run the
     project's comment-cleanup or runtime verification skill if warranted).
3. **Fix small polish yourself** (1–2 lines) rather than burning another
   delegate turn. Only follow up or re-delegate if there is a substantive gap.
4. **Integrate or ship:** Commit following the repository's commit conventions
   (from `AGENTS.md`) onto your working branch, or push and open a PR (using
   the project's shipping skill if one exists) when landing standalone.

## Calibration rule of thumb

Track three signals across runs: worker spend, first-pass check rate, and
flagship cleanup effort. If a task type repeatedly needs more than one quick
flagship fixup pass, tighten the brief—or keep that class of task on the
flagship.
