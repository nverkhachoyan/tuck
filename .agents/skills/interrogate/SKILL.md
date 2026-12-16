---
name: interrogate
description: >-
  Proof-gated adversarial review and blast-radius check for a branch diff or PR:
  states the intent, proves the single safety fact the diff depends on by
  running real code, tries to break the change, and keeps only findings proven
  by an actual run. Read-only; applies no fixes. Use when asked to interrogate,
  adversarially review, stress-test a diff, or check the blast radius of a
  change.
disable-model-invocation: true
---

# Interrogate

Try to break a change and verify its blast radius. A finding survives only when an actual run proves it. Report findings; do not modify tracked files.

## 1. Frame the intent

Determine scope (named files/PR, or `git diff` from merge-base with `main` through the working tree). Restate the intent in 2–3 plain sentences from the user's request, commit messages, and diff—including any subtle behavior change the diff does not spell out. Ask only if the intent is genuinely ambiguous.

## 2. Prove the key safety fact (blast radius)

Grep callers only as a starting point; the real bugs live where grep stops (Skia/CanvasKit lifecycles, worklet/JS timing, `.web` vs native resolution, persisted `project.json` format, event propagation, third-party patches).

1. Name **the one or two facts** the change is safe because of.
2. Push each fact as far down this ladder as is cheap, and state where it stopped:
   1. **Asserted** — worthless on its own.
   2. **Cited** — exact `file:line` (including library source or local patch).
   3. **Traced** — walked the execution path step by step to show the failure cannot reach.
   4. **Executed** — a test or throwaway script importing the real code that fails loud if wrong.
   5. **Observed live** — reproduced on the matching surface (e.g. via `verify-tuck` / `scripts/verify-web.mjs` or a simulator/device).

## 3. Try to break it (proof or drop)

Probe edge cases, cross-platform behavior (`.web` vs iOS/Android), concurrency/re-renders, undo/redo/autosave, and resource cleanup. For large or risky diffs, optionally fan out 2–3 independent reviewers (preferring different models when available) with the same scope and intent, then independently rerun every reported command.

**Strict survival bar:**
- Keep a finding **only** when a real run (failing test, repro script, or runtime command output) shows behavior that contradicts the intent.
- Drop style nitpicks, naming preferences, speculative "what if a future change does X", and anything not proven by execution.
- Merge findings that share a root cause.
- Clean up any temporary repro scripts/processes before reporting. "No verified findings" is a valid outcome.

## Output

- **Intent:** plain restatement of what the change does.
- **Key safety fact:** statement, proof level (1–5), and command/output (or `unproven`).
- **Verified findings:** for each, title, `file:line`, exact command, actual output, and required behavior.
- **Cleared risks:** high-risk paths checked and why they hold.
- **Dropped:** count of unproven/out-of-scope hypotheses dropped and brief reason.
