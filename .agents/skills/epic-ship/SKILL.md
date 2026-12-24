---
name: epic-ship
description: >-
  Orchestrates end-to-end execution of a GitHub Epic created by epic-plan or
  bug-epic, or of a list of issues: reads the epic and its linked sub-issues,
  builds a dependency-ordered wave plan, hands each sub-issue to a fresh
  sub-agent running issue-ship, reviews and lands the result
  (synchronously by default, or in parallel isolated worktrees when clearly
  independent), verifies merges and carry-over notes between waves, files or
  re-scopes discovered issues via issue-plan conventions, and wraps up and
  closes the epic when all sub-issues are complete.
disable-model-invocation: true
---

# Epic Ship

Facilitates the end-to-end execution of a GitHub Epic by dispatching fresh sub-agents to ship each sub-issue via `issue-ship`, verifying state between issues, and closing the epic once all sub-issues are merged.

**Coordinate and review; don't implement.** The only source edits in the primary session are one- or two-line fixes during review. Keep the primary context lean for scheduling, review, carry-over notes, GitHub bookkeeping, and escalation.

## Inputs

| Input | Default |
| --- | --- |
| Target | An epic. Or a list of issues without one: keep their order and skip the epic bookkeeping |
| Landing | `coordinator`: sub-agents implement only, you review, commit, open the PR and merge. Or `worker`: each sub-agent runs `issue-ship` to the end |
| Implementer, escalation | The defaults in `delegate-worker` |
| Test kit | None. If a path is given, pass it to sub-agents and use it for the device check |

**Spend tokens where they matter:**

- Don't investigate what a sub-agent is about to investigate. Read sub-issues just before you dispatch them, not all at once, unless the epic doesn't settle the order.
- Never poll sub-agents or CI. Let results arrive, and use the harness's PR watch if it has one (`watch_pull_request` in T3 Code).
- Review diffs, not whole files. Keep command output to failures.
- One line to the user per merged issue.

## 1. Read the Epic & map the wave plan

1. Read the target **Epic** in full (body, comments, hard invariants, baseline metrics, and `Done when` checklist).
2. Fetch all linked native sub-issues (falling back to `#NNN` links in `Done when` if native sub-issues are not attached):
   ```sh
   export GH_PAGER="" PAGER="cat"
   gh api "repos/<owner>/<repo>/issues/<epic>/sub_issues" --jq '.[] | {number, state, title}'
   ```
3. List the **open** sub-issues. If the epic doesn't settle their order, read them in full now. Skip already-closed sub-issues, but harvest any carry-over notes or measurement results from the epic's comments.
4. Read `AGENTS.md` for repo invariants, CI commands, and dev-server/port rules.
5. Build an ordered **wave plan** from each sub-issue's dependencies (`Depends on #<prev>`), touched files/symbols, and measurement/decision gates:
   - Default to **synchronous execution** (one sub-issue per wave, in epic order).
   - Treat every **measurement gate** or **open-question gate** as a hard barrier — downstream sub-issues cannot start until its results are verified and any fallback/scope updates are settled.
   - Group open sub-issues into a **parallel wave** only when every condition in Section 2 holds.
6. Verify local `main` is clean and up to date (`git status --short`, `git pull --ff-only` on `main`).
7. Give the user a brief kickoff summary (epic `#<epic>`, open sub-issues in order, planned serial/parallel waves, and any gates) and start dispatching.

## 2. Synchronous vs. parallel dispatch

- **Default: Synchronous (one fresh sub-agent at a time).** Dispatch the next ready sub-issue, get it merged to `main`, verify state, and forward its carry-over notes to the next sub-agent. Use the shared checkout.
- **Parallel wave (2+ fresh sub-agents concurrently):** Allowed **only** when **all** of the following are true:
  1. **No dependency edge** between the sub-issues (neither depends on the other's code, types, measurements, or decisions).
  2. **Disjoint files and shared surfaces** (no overlapping source files, shared barrel/index edits, `package.json`/lockfile changes, or shared config/schema edits that could conflict or invalidate each other's CI).
  3. **Workspace isolation:** Every concurrent sub-agent runs in its own isolated git worktree / branch checkout — never let two concurrent sub-agents edit the same working tree.
  4. **Resource partitioning:** Assign disjoint agent port ranges (per `AGENTS.md`, never touching port `8081`) when sub-agents run dev servers or web verification, and let only one sub-agent at a time use the Mac, its simulator, or a device (`device-checks`).
  5. **Serialized landing & epic updates:** Parallel sub-agents stop at finished changes (`coordinator` landing) or at a **green PR ready to merge** (`worker` landing), and never merge or edit the epic. Once the wave's PRs are green, the primary agent serializes landing them one at a time and updates the epic centrally so concurrent sub-agents never race on `gh issue edit` or merge against stale `main`.

## 3. Brief each fresh sub-agent

Spawn a **new** sub-agent for each sub-issue (never reuse a prior sub-issue's conversation for a new sub-issue). Give every sub-agent a self-contained brief containing:

1. **Inputs:** Read `#<sub-issue>` and `AGENTS.md` in full. With `worker` landing, read parent epic `#<epic>` too. Otherwise put the epic's invariants and traps for this sub-issue in the brief.
2. **Workflow:** Follow `.agents/skills/issue-ship/SKILL.md`:
   - **Coordinator landing:** Create the branch from current `main` first, then have the sub-agent run `issue-ship` in **implement-only** mode. In a parallel wave, each sub-agent does this in its own worktree.
   - **Worker landing, synchronous wave:** Execute `issue-ship` Steps 1–5 end-to-end (branch off `main` → implement → full local CI + runtime-matched verification → open PR with `Closes #<sub-issue>` and `Part of #<epic>` → wait for green CI → squash merge → delete branch & sync `main` → check off sub-issue and epic + post progress comment), **except** leave closing the epic to the primary agent and omit any copy-paste handoff prompt.
   - **Worker landing, parallel wave:** Execute `issue-ship` Steps 1–4.2 in its isolated worktree (implement → full local CI + runtime-matched verification → open PR → wait for green CI), then **stop before merging or editing the epic**.
3. **Carry-over notes:** Relevant deltas, renamed files/symbols, measurements, or gotchas from already-shipped sub-issues.
4. **Isolation & ports:** Required worktree/branch isolation and assigned agent ports (if parallel).
5. **Boundaries:** Stay strictly within `#<sub-issue>`'s scope; clean up any dev servers or headless browsers started during verification; do not spawn nested sub-agents unless explicitly instructed. If an invariant cannot be met, a measurement gate misses its bar, or the issue contradicts `HEAD`, **stop and report back** with evidence and options rather than working around it.
6. **Required return report:** With `coordinator` landing, the short report from `delegate-worker`, plus carry-over notes. With `worker` landing: PR URL, merge status/SHA (or branch head if parallel), before → after file/line deltas, verification summary/evidence, carry-over notes for downstream sub-issues, and any discovered follow-up issues.

## 4. Verify & adapt between waves

After each sub-agent (or parallel wave) finishes, verify before dispatching the next wave:

1. **Land & verify clean state:**
   - **Coordinator landing:** Review the diff as `delegate-worker` Step 2 describes. Then commit, push, open a PR with `Closes #<sub-issue>` and `Part of #<epic>`, what was verified and what wasn't, and squash merge on green CI. Then update the sub-issue and epic as `issue-ship` Step 5 describes. Land a parallel wave one PR at a time.
   - **Worker landing, parallel wave:** Merge the wave's green PRs one by one (`gh pr merge --squash --delete-branch`), syncing `main` after each merge. Before merging each subsequent PR in the wave, update its branch onto the new `main` (e.g. `gh pr update-branch` or resume its sub-agent to rebase in its worktree) and wait for green CI on the updated head; if conflicts or regressions appear, send the PR back to that sub-agent to fix. Then check off each sub-issue and update `#<epic>`'s `Done when` checklist and progress comment.
   - **All waves:** Confirm every shipped PR is merged (and linked if the harness provides a PR-linking tool), each shipped sub-issue is closed, `#<epic>`'s checklist and progress comment are up to date, local `main` is clean and fast-forwarded (`git status --short`, `git pull --ff-only`), and no stray background dev servers remain.
2. **Re-check the next sub-issue against `HEAD` and carry-over notes:**
   - **Still accurate:** Forward relevant carry-over notes into the next sub-agent brief and dispatch.
   - **Measurement gate or fallback triggered:** Update downstream sub-issue(s) to match the settled path before dispatching. If the outcome changes architecture or scope beyond what the epic pre-approved, pause and confirm with the user first.
   - **Discovered bug, follow-up, or missing prerequisite:** Follow `.agents/skills/issue-plan/SKILL.md` conventions (`.github/ISSUE_TEMPLATE/` headings, sentence-case titles, repo labels; link via tracker tool if available):
     - *Non-blocking follow-up* (unrelated bug, cleanup, `needs device` check): file standalone, mention it in the epic progress comment, and continue.
     - *Blocking prerequisite* or *oversized sub-issue split*: file and link to `#<epic>` via the native sub-issues API, update `#<epic>`'s `Done when` checklist and wave order, and dispatch in sequence (confirm with the user first if it adds material scope).

## 5. Failure handling & escalation

- **Mechanical failure** (lint/format miss, transient CI flake, minor rebase conflict): fix it yourself if it takes a line or two, otherwise message the same sub-agent.
- **Failed attempt:** follow the escalation steps in `delegate-worker`: same worker once more, then the escalation model, then the user.
- **Pause the epic and escalate to the user** when:
  - The escalation model has failed twice too.
  - A hard invariant in the epic cannot be preserved as written.
  - A measurement gate misses its pass bar with no pre-approved fallback.
  - A step needs the user's hands (a passcode, a sign-in, a cable). Finish everything else first, then ask once for all of it.
  - Scope or architecture must change materially from the approved epic.
- When escalating, report what has already shipped (with PR links), the exact blocker and evidence, and 2–3 concrete options (recommendation first). Never waive invariants, skip required CI checks, or force-merge.

## 6. Wrap up & close the epic

Once every sub-issue on `#<epic>` is closed:

1. If the epic ends with a device check, run it once on merged `main` for everything that shipped, using `device-checks` and the test kit. If a fix fails there, reopen its sub-issue with the evidence and send it through the same loop. The epic stays open until this passes or the user waives it.
2. Verify `gh api "repos/<owner>/<repo>/issues/<epic>/sub_issues"` shows zero open sub-issues, every `Done when` item on `#<epic>` is checked, and local `main` is clean and synced (`git pull --ff-only`).
3. Post the overall wrap-up comment on `#<epic>` (all merged PR links, cumulative file/line deltas, verification summary, and any filed follow-up or `needs device` issues) and close `#<epic>`.
4. Report concisely to the user:
   - Closed epic `#<epic>` link
   - Compact list/table of sub-issues → merged PRs → key deltas
   - Verification summary and any open follow-up or `needs device` issues.
