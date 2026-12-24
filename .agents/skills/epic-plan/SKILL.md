---
name: epic-plan
description: >-
  Explores a codebase, spec, or decided direction document against HEAD, aligns
  on a phased plan with the user, and files a concrete GitHub Epic with linked
  native sub-issues and a ready-to-paste handoff prompt for a fresh session to
  implement Sub-issue 1. Plans only; writes no code. Use when the user wants to
  scope multi-PR work into an epic with sequential sub-issues and session
  handoffs (also the final step of Brainstorm -> Debate -> Judge -> Epic Plan).
  For a batch of bug reports that need reproducing first, use bug-epic.
disable-model-invocation: true
---

# Epic Plan

Turns a codebase audit, refactor goal, or agreed direction into a GitHub Epic with concrete, ordered sub-issues that fresh agents can execute one PR at a time via `epic-ship` or `issue-ship`. (For single-PR work, use `issue-plan` instead.)

**Plans only. Never edit source code in this session.**

## 1. Explore first

1. Read the repository's instructions (`AGENTS.md`, `.github/ISSUE_TEMPLATE/`, `.github/workflows/`) for issue conventions, labels, checks, and architecture constraints.
2. Inspect the actual codebase at `HEAD` (`git rev-parse --short HEAD`) rather than relying on memory or old closed epics. Capture baseline metrics where helpful (file/dir/line counts, hotspot sizes, caller counts).
3. Search open and closed issues first to avoid duplicating existing work.
4. Identify the **hard invariants** every sub-issue must preserve (performance, memory, threading/worklets, platform behavior, lazy-loading, public APIs, saved-data/format compatibility).
5. **When starting from a written direction or spec doc:**
   - Check what changed since its commit (`git log --oneline <commit>..HEAD`) and re-read every file it names at `HEAD` (a doc can be wrong even at its own commit).
   - Check for gaps in the direction itself: contradicting sentences, a behavior given for one entry point but not its siblings (toolbar, keyboard shortcut, context menu), misleading intermediate states between step N and N+1, or shared code treated as separate.
   - **Stop rule:** when a decision can't be built as written, costs far more than the direction assumes, or contradicts itself, stop and tell the user with the evidence and options (recommendation first) — don't quietly plan around it.

## 2. Align before filing

Pitch a concise phased plan before creating issues:
- Group work into **3–7 self-contained, reviewable phases**, ordered so every phase leaves CI 100% green on `main` and avoids misleading half-built states.
- **Measurement gates:** when a later phase's design depends on a number (performance, memory, bundle size), place a measurement phase before it specifying what to measure, on which target/build, a pass bar, and ordered fallbacks.
- Name concrete file targets, expected impact, compatibility notes (saved data/APIs/formats), and non-negotiable invariants.
- Ask only the high-leverage tradeoff questions (1–3 max) with a clear recommendation for each, and map any remaining open questions to the phase that settles them.
- Wait for user confirmation unless the user explicitly asked you to file the epic immediately.

## 3. File the Epic and linked sub-issues

Follow the repo's issue template headings (e.g., `### What`, `### Done when`, `### Context`), sentence-case titles with no prefix (no `[Epic]`), and repo labels (`task` + `epic` on the epic; `task` plus area labels on sub-issues).

**Epics of bugs:** skip the 3–7 phase grouping. Each confirmed bug is one sub-issue with the bug template and the `bug` label, and issues that already exist are linked rather than refiled. The epic holds the order, the traps and the verification plan.

1. **Create the Epic first:**
   - North star, baseline metrics at `HEAD`, hard invariants, compatibility notes (if touching persisted data/formats), direction commit & "Decided while planning" decisions (when started from a direction doc), sequential execution/relay workflow, and a `Done when` checklist of sub-issues.
2. **Create each sub-issue** (in execution order):
   - Concrete edits by file/symbol at `HEAD`, exact invariants to preserve, anything to settle first (open questions or measurement gates), specific CI and manual/device verification commands, and explicit dependency/sequence order in `Context` (`Depends on #<prev>. Next sub-issue: #<next>.`).
3. **Link native GitHub sub-issues** to the epic and update the epic's `Done when` checklist with exact `#NNN` links:
   ```sh
   export GH_PAGER="" PAGER="cat"
   for n in <sub-issue-numbers>; do
     id=$(gh api "repos/<owner>/<repo>/issues/$n" --jq '.id')
     gh api --method POST "repos/<owner>/<repo>/issues/<epic>/sub_issues" -F "sub_issue_id=$id" --jq '.number'
   done
   ```
   (If a tracker tool like `link_issue` is available, link the filed issues to the thread too.)
4. Verify `git status --short` is completely clean.

## 4. Hand off

End your reply with a compact list of the created Epic and sub-issue links, then one of these. Offer the first by default:

- **Whole epic:** a short prompt for one fresh session to run `epic-ship` on `#<epic>`. If the user asked you to start it, start one new thread with that prompt instead (`t3_thread_launch` in T3 Code, without `notifyOnCompletion`), give its link, and stop without following it.
- **One session per sub-issue:** a self-contained, ready-to-paste prompt for a fresh session to implement **Sub-issue 1** using the `issue-ship` workflow:
  - Read the epic and Sub-issue 1 only (don't burn context on unrelated closed epics).
  - Branch off `main` → implement → full local CI → PR (`Closes #<sub1>`) → wait for green CI → squash merge → delete branch & sync `main` → check off epic & comment with PR + deltas.
  - **Relay rule:** If open sub-issues remain on the epic, end with a ready-to-paste prompt for the next sub-issue; on the final sub-issue, post the full wrap-up and close the epic.
