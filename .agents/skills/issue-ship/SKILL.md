---
name: issue-ship
description: >-
  Executes a GitHub issue end-to-end — standalone or as a sub-issue of an Epic:
  reads the issue (and parent epic if present), implements on a clean branch
  while preserving invariants, passes all local CI and runtime verification,
  opens a PR, squash merges on green CI, syncs main, updates the issue and
  parent epic (closing the epic on its final sub-issue), and emits a
  ready-to-paste handoff prompt if open epic sub-issues remain. Also has an
  implement-only mode for workers whose coordinator reviews and lands the change.
disable-model-invocation: true
---

# Issue Ship

Ships one GitHub issue cleanly from `main` to squash merge, whether it is a standalone issue or a sub-issue of a tracked Epic.

## Modes

- **Full (default):** every step below.
- **Implement only:** when the brief says so. The coordinator has already created the branch and will review, commit and land the change.
  - Do step 1 without the branch, metrics or epic. The brief has what you need from the epic.
  - Do step 2, but leave the changes uncommitted.
  - In step 3, run the targeted tests, format/lint, dead-code check and typecheck, and leave the rest to CI. Still verify on the matching runtime, before and after the fix.
  - Skip steps 4–6. Stop your servers, start no subagents, and send the report described in `delegate-worker`.

## 1. Read & verify starting state

1. Read the **target issue** in full.
2. Check whether the issue belongs to a **parent epic** (via `gh api "repos/<owner>/<repo>/issues/<n>/parent"` or an explicit epic link in the issue body/comments):
   - **If linked to an epic:** read the epic in full too (for hard invariants, ordering, and checklist). Skip unrelated closed epics unless explicitly referenced as required context.
   - **If standalone:** proceed with the issue alone.
3. Read `AGENTS.md` (and any relevant docs it points to) for commit conventions, CI commands, and invariants.
4. Ensure local `main` is clean and up to date (`git status`, `git pull --ff-only` on `main`), then create a focused branch (e.g. `fix/<short-slug>`, `feat/<short-slug>`, `refactor/<short-slug>`, `perf/<short-slug>`).
5. Record quick before-metrics for the touched area (file/dir/line counts) so you can report exact deltas afterward.

## 2. Implement within scope

- Complete every item in the issue's requirements and `Done when` checklist while honoring **every hard invariant** stated in the issue (and its parent epic, if linked).
- Keep commits clean using the repo's commit convention (e.g., Conventional Commits, no co-author or attribution lines).
- Do not creep out of scope or into later epic sub-issues; if you discover an unrelated bug or follow-up, file a separate issue (or note it for the epic comment and next-session prompt when working inside an epic).
- Update any directly affected tests, generated/interactive docs, or boundary tests required to keep CI green.

## 3. Verify locally before pushing

1. Run the repository's full CI check suite (from `AGENTS.md` / `.github/workflows/`), fixing every failure before opening the PR. Do not skip slow checks (builds, dead-code checks, docs builds) when the workflow runs them.
2. **Match verification to the touched surface.** Jest loads iOS files in Node and does not prove `.web` variants, gestures/worklets, Skia GPU drawing, or native behavior. If the issue touches those areas, verify on the matching runtime before opening the PR (e.g. `scripts/verify-web.mjs` for web, canvas, or export; the `device-checks` skill for iOS and Android) and include concrete command/output or artifact evidence in the PR body. If a physical-device check cannot run in this session, say so explicitly and file a `needs device` issue rather than claiming full verification. Skip that issue if the epic already ends with a device check that covers it.

## 4. Open PR, wait for CI, squash merge

1. Push your branch and open a PR against `main`:
   - Clear summary, verification evidence, `Closes #<issue>`, and `Part of #<epic>` (if linked to an epic).
   - Link the PR if the harness provides a PR-linking tool.
2. Wait for all GitHub CI checks to pass (fix and push if anything fails in CI).
3. Squash merge into `main`, delete the remote branch, switch back to local `main`, and fast-forward pull so the local checkout is clean and current.

## 5. Update the issue (and Epic, if linked)

1. Check off completed `Done when` items on `#<issue>` if it has a checklist (and post any required measurements/notes if the issue asks for them).
2. **If linked to a parent epic:**
   - Check off the completed sub-issue in the epic's `Done when` checklist.
   - Post a concise progress comment on the epic with:
     - Merged PR link
     - Before → after file and line count deltas
     - Any carry-over notes or gotchas for downstream sub-issues
   - **If this was the final open sub-issue:** post the overall epic wrap-up (before/after directory trees or summary, total file/line deltas, all merged PR links) and close the epic.

## 6. Report & hand off

1. Walk the user concisely through what shipped: PR link, before/after file & line deltas, verification summary, and 1–2 concrete before/after code snippets.
2. **Relay rule (when linked to a parent epic):** Check the epic for remaining open sub-issues:
   - **Work remains:** End your reply with a self-contained, ready-to-paste prompt for the next session naming the epic (`#<epic>`), the next sub-issue (`#<next>`), any fresh carry-over notes from your PR, and instructing the next agent to follow `/issue-ship` (implement → full CI → PR → squash merge → update epic → emit next prompt if work remains).
   - **Epic complete:** State that `#<epic>` is closed and no further handoff prompt is needed.
   - **Standalone issue:** No relay prompt is needed.
