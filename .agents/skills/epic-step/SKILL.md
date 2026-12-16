---
name: epic-step
description: >-
  Executes one sub-issue of a GitHub Epic end-to-end: reads the epic and target
  sub-issue, implements on a clean branch while preserving hard invariants,
  passes all local CI checks, opens a PR, squash merges on green CI, updates
  the epic with deltas, and writes a ready-to-paste handoff prompt for the next
  session if open sub-issues remain. Use when implementing a sub-issue of a
  tracked multi-PR epic.
disable-model-invocation: true
---

# Epic Step

Ships one sub-issue of an epic cleanly from `main` to squash merge, updates the epic, and hands off the next sub-issue to a fresh session.

## 1. Read & verify starting state

1. Read the **epic** and the **target sub-issue** in full. Skip unrelated closed epics unless specifically referenced as required context.
2. Read `AGENTS.md` (and any relevant docs it points to) for commit conventions, CI commands, and invariants.
3. Ensure local `main` is clean and up to date (`git status`, `git pull --ff-only` on `main`), then create a focused branch (e.g. `refactor/<short-slug>` or `feat/<short-slug>`).
4. Record quick before-metrics for the touched area (file/dir/line counts) so you can report exact deltas afterward.

## 2. Implement within scope

- Complete every item in the sub-issue's `What` and `Done when` sections while honoring **every hard invariant** stated in the epic.
- Keep commits clean using the repo's commit convention (e.g., Conventional Commits, no co-author or attribution lines).
- Do not creep into later sub-issues; if you discover a snag or follow-up that affects a downstream sub-issue, note it for the epic comment and next-session prompt.
- Update any directly affected tests, generated/interactive docs, or boundary tests required to keep CI green.

## 3. Verify locally before pushing

1. Run the repository's full CI check suite (from `AGENTS.md` / `.github/workflows/`), fixing every failure before opening the PR. Do not skip slow checks (builds, dead-code checks, docs builds) when the workflow runs them.
2. **Match verification to the touched surface.** Jest loads iOS files in Node and does not prove `.web` variants, gestures/worklets, Skia GPU drawing, or native behavior. If the sub-issue touches those areas, verify on the matching runtime before opening the PR (e.g. `verify-tuck` / `scripts/verify-web.mjs` for web, canvas, or export; simulator/emulator for native) and include the concrete command/output or artifact in the PR body. If a physical-device check cannot run in this session, say so explicitly and file a `needs device` issue rather than claiming full verification.

## 4. Open PR, wait for CI, squash merge

1. Push your branch and open a PR against `main`:
   - Clear summary, `Closes #<sub-issue>`, and `Part of #<epic>`.
   - Link the PR if the harness provides a PR-linking tool.
2. Wait for all GitHub CI checks to pass (fix and push if anything fails in CI).
3. Squash merge into `main`, delete the remote branch, switch back to local `main`, and fast-forward pull so the local checkout is clean and current.

## 5. Update the Epic

1. Check off the completed sub-issue in the epic's `Done when` checklist.
2. Post a concise progress comment on the epic with:
   - Merged PR link
   - Before → after file and line count deltas
   - Any carry-over notes or gotchas for downstream sub-issues
3. **If this was the final open sub-issue:** post the overall epic wrap-up (before/after directory trees, total file/line deltas, all merged PR links) and close the epic.

## 6. Report & hand off

1. Walk the user concisely through what shipped: PR link, before/after file & line deltas, and 1–2 concrete before/after code snippets.
2. **Relay rule:** Check the epic for remaining open sub-issues:
   - **Work remains:** End your reply with a self-contained, ready-to-paste prompt for the next session naming the epic (`#<epic>`), the next sub-issue (`#<next>`), any fresh carry-over notes from your PR, and instructing the next agent to follow `epic-step` (implement → full CI → PR → squash merge → update epic → emit next prompt if work remains).
   - **Epic complete:** State that `#<epic>` is closed and no further handoff prompt is needed.
