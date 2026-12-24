---
name: issue-plan
description: >-
  Explores a codebase at HEAD, aligns with the user on scope and tradeoffs,
  files a single well-scoped GitHub issue matching the repo's issue templates
  and labels, and emits a ready-to-paste handoff prompt for a fresh session to
  implement it via issue-ship. Plans only; writes no code. Use when scoping
  single-PR work (bug, task, or enhancement) into a GitHub issue, standalone
  or optionally linked to an existing epic.
disable-model-invocation: true
---

# Issue Plan

Turns a bug report, feature request, chore, or investigation into a single concrete GitHub issue that a fresh agent session can implement in one PR via `issue-ship`.

**Plans only. Never edit source code in this session.**

## 1. Explore first

1. Read the repository's instructions (`AGENTS.md`, `.github/ISSUE_TEMPLATE/`, `.github/workflows/`) for issue templates, labels, CI checks, and architecture rules.
2. Inspect the actual codebase at `HEAD` (`git rev-parse --short HEAD`) rather than guessing file paths, symbol names, or behavior.
3. Search open and closed issues first to avoid duplicating or colliding with existing work.
4. Identify the **invariants** the change must preserve (performance, memory, platform parity, module boundaries, public APIs) and the **runtime surface** required to verify it (Jest/Node tests, web export/CDP, simulator/emulator, or physical device).

5. **For a bug, reproduce it before filing** where you can: follow the steps from a fresh start, measure the result, and run a control without the trigger. `device-checks` covers iOS and Android. Record each platform as reproduced, not reproduced or not tested. If you can't reproduce it, say so and ask before filing. For several bug reports at once, use `bug-epic`.

## 2. Align before filing

Pitch a concise single-PR plan before creating the issue:
- State the problem or goal, concrete file/symbol targets at `HEAD`, non-negotiable invariants, and verification plan.
- If the scope clearly requires multiple sequential PRs, recommend switching to `epic-plan` instead of cramming it into one issue.
- Ask only the high-leverage tradeoff questions (1–3 max) with a clear recommendation for each.
- Wait for user confirmation unless the user explicitly asked you to file the issue immediately.

## 3. File the issue

Follow the repository's `.github/ISSUE_TEMPLATE/` headings, sentence-case title with no prefix, and repo labels (`bug`, `task`, or `enhancement`, plus `tool: <name>`, `platform: …`, `needs device`, etc. as applicable):

- **Bug (`bug`):** `### Steps`, `### Seen`, `### Expected`, `### Where`, `### Unknown`
- **Task (`task`):** `### What`, `### Done when`, `### Context`
- **Idea (`enhancement`):** `### Why`, `### Proposal`, `### Context`

Ground the body in `HEAD`:
- Name exact files, symbols, and invariants to preserve.
- Include concrete `Done when` / verification criteria matching the touched runtime surface (CI checks plus web/native/device verification where needed).
- Note the commit (`git rev-parse --short HEAD`) and any relevant PRs, docs, or measurements in `Context` / `Where`.
- If the user asked to add this issue to an existing epic, link it via GitHub's native sub-issues API and add it to the epic's `Done when` checklist:
  ```sh
  id=$(gh api "repos/<owner>/<repo>/issues/<n>" --jq '.id')
  gh api --method POST "repos/<owner>/<repo>/issues/<epic>/sub_issues" -F "sub_issue_id=$id" --jq '.number'
  ```
- If a tracker tool like `link_issue` is available, link the filed issue to the thread too.
- Verify `git status --short` is completely clean.

## 4. Emit the handoff prompt

If the user asked you to start the work, start one new thread with this prompt (`t3_thread_launch` in T3 Code, without `notifyOnCompletion`), give its link, and stop without following it. Otherwise end your reply with:
- The created issue link (and parent epic link, if attached).
- A self-contained, ready-to-paste prompt for a fresh session to implement `#<issue>` using `/issue-ship`:
  - Read `#<issue>` (and its parent epic, if linked) and `AGENTS.md`.
  - Branch off `main` → implement within scope → full local CI + runtime-matched verification → PR (`Closes #<issue>`) → wait for green CI → squash merge → delete branch & sync `main` → concise delta report.
