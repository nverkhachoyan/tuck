---
name: epic-plan
description: >-
  Explores a codebase or spec, aligns on a phased plan with the user, and files
  a concrete GitHub Epic with linked native sub-issues and a ready-to-paste
  handoff prompt for a fresh session to implement Sub-issue 1. Plans only;
  writes no code. Use when the user wants to scope multi-PR work into an epic
  with sequential sub-issues and session handoffs.
disable-model-invocation: true
---

# Epic Plan

Turns a codebase audit, refactor goal, or agreed direction into a GitHub Epic with concrete, ordered sub-issues that fresh agent sessions can execute one PR at a time via `issue-ship`. (For single-PR work, use `issue-plan` instead.)

**Plans only. Never edit source code in this session.**

## 1. Explore first

1. Read the repository's instructions (`AGENTS.md`, `.github/ISSUE_TEMPLATE/`, `.github/workflows/`) for issue conventions, labels, checks, and architecture constraints.
2. Inspect the actual codebase at `HEAD` (`git rev-parse --short HEAD`) rather than relying on memory or old closed epics. Capture baseline metrics where helpful (file/dir/line counts, hotspot sizes, caller counts).
3. Search open issues first to avoid duplicating existing work.
4. Identify the **hard invariants** every sub-issue must preserve (performance, memory, threading/worklets, platform behavior, lazy-loading, public APIs).

## 2. Align before filing

Pitch a concise phased plan before creating issues:
- Group work into **3–7 self-contained, reviewable phases**, ordered so every phase leaves CI 100% green on `main`.
- Name concrete file targets, expected impact, and non-negotiable invariants.
- Ask only the high-leverage tradeoff questions (1–3 max) with a clear recommendation for each.
- Wait for user confirmation unless the user explicitly asked you to file the epic immediately.

## 3. File the Epic and linked sub-issues

Follow the repo's issue template headings (e.g., `### What`, `### Done when`, `### Context`), sentence-case titles with no prefix (no `[Epic]`), and repo labels (`task` + `epic` on the epic; `task` plus area labels on sub-issues).

1. **Create the Epic first:**
   - North star, baseline metrics at `HEAD`, hard invariants, sequential execution/relay workflow, and a `Done when` checklist of sub-issues.
2. **Create each sub-issue** (in execution order):
   - Concrete edits by file/symbol, exact invariants to preserve, specific verification commands from CI, and explicit dependency/sequence order in `Context` (`Depends on #<prev>. Next sub-issue: #<next>.`).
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

## 4. Emit the first-session handoff prompt

End your reply with:
- A compact list of the created Epic and sub-issue links.
- A self-contained, ready-to-paste prompt for a fresh session to implement **Sub-issue 1** using the `issue-ship` workflow:
  - Read the epic and Sub-issue 1 only (don't burn context on unrelated closed epics).
  - Branch off `main` → implement → full local CI → PR (`Closes #<sub1>`) → wait for green CI → squash merge → delete branch & sync `main` → check off epic & comment with PR + deltas.
  - **Relay rule:** If open sub-issues remain on the epic, end with a ready-to-paste prompt for the next sub-issue; on the final sub-issue, post the full wrap-up and close the epic.
