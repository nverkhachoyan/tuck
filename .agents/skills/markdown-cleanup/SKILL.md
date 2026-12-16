---
name: markdown-cleanup
description: Clean up project Markdown documentation — delete obsolete or speculative docs, trim bloat and walls of text, deduplicate across files, verify claims against the codebase, and fix stale or broken links. Use whenever the user asks to clean, trim, prune, audit, or rewrite markdown docs, READMEs, docs/, or AGENTS.md, mentions "markdown cleanup", "doc pass", or "trim the docs", or invokes /markdown-cleanup.
disable-model-invocation: true
---

# Markdown Cleanup

An aggressive, opinionated pass over project Markdown files. Delete docs that don't earn their keep, rewrite walls of prose into scannable references, eliminate cross-file duplication, and verify claims and links against the actual codebase.

## Scope

- **Include:** root docs (`README.md`, `CONTRIBUTING.md`, `AGENTS.md`, `DESIGN.md`, etc.), `docs/**`, and package/app `README.md` files.
- **Exclude by default:** `node_modules/`, build outputs (`dist/`, `.expo/`, generated native dirs), and `.agents/skills/` (reusable skill definitions) unless the user asks to audit them too.
- **No code changes** beyond fixing a broken doc pointer in a comment if a referenced doc or heading is deleted/renamed.

## Core Principles

1. **Code is the source of truth.** Cut prose that narrates code or rots on every refactor: exhaustive helper/constant inventories, screen-by-screen UI walkthroughs, exact pixel math, historical test logs, and PR numbers.
2. **One owner per fact.** State each rule, command, or architecture invariant once in its owning doc; link briefly from everywhere else instead of repeating paragraphs that drift into contradiction.
3. **Present-tense reference, not a diary.** Rewrite dated research memos ("Done in Sept 2026", "Recommendation:") into concise present-tense docs of how the system actually works today.
4. **Scannable beats narrative.** Use tables, short bullets, and fenced code blocks. Break up any paragraph longer than 4 lines; treat 200+ word bullets as automatic rewrite targets.
5. **Keep `AGENTS.md` lean.** It loads into every agent turn. Keep only crisp, high-signal rules, conventions, and footguns; push multi-step runbooks and upgrade checklists into `docs/development.md`.

## Phase 1: Inventory & Fact-Check

Before proposing or editing anything:

1. **List all target `.md` files with line and byte counts** (`wc -l -c`) to spot bloated files and dense lines.
2. **Read every file in scope.**
3. **Map cross-references** across the entire repo (including source comments, scripts, and configs) so deleting or renaming a file/heading never leaves dangling pointers.
4. **Verify claims against HEAD:**
   - Check CI workflows (`.github/workflows/`) vs documented check commands.
   - Check lint/test enforcement vs what docs claim is enforced.
   - Flag mechanically enforceable prose rules (candidates to encode as types or tests in `src/__tests__/invariants.test.ts` via the `correct` skill so the prose can be deleted).
   - Check relative links and image `src` paths exist on disk.
   - Check token/config docs against their real source files (e.g. `theme.ts`).
   - Flag leaked personal machine names, personal AVD/device names, or hardcoded agent-specific tool names.

## Phase 2: Plan First (for Multi-File Passes)

For repo-wide or directory-wide passes, present a concise plan and wait for agreement before deleting or rewriting (skip straight to editing only for a single-file pass or when the user says to just do it):

- Group every file into **Delete**, **Heavily Trim & Rewrite**, and **Fix & Lightly Trim** with before → target sizes and specific reasons.
- List stale claims, contradictions, broken links, and private/tool-specific leaks discovered.
- When deleting plan/backlog/research/checklist docs that still contain worthwhile open items, propose what to preserve (skipping duplicates of existing open issues and vague wishlist words) and confirm where the user wants them (GitHub issues vs a single external markdown list).

## Phase 3: Cleanup Rubric

### Delete whole files when they are:
- **Task trackers / follow-up plans** superseded by an issue tracker (delete empty parent folders too).
- **Speculative research for unbuilt features** — extract key technical findings into an issue or backlog note, then delete the doc.
- **Mostly-completed one-time checklists** — move any repeatable steps (e.g. release commands) into `docs/development.md`, extract remaining open chores, and delete.
- **Over-constraining meta docs** (e.g. rigid product/persona specs) that box in agents without helping ship code.

### Cut inside surviving files:
- **Walls of text** → tables, tight bullets, subheadings, code blocks.
- **Chronological anecdotes & old benchmarks** ("Measured Nov 2 at `a8e04d5`", "50 rectangles ran at 60 fps", "Xcode 27.1 broke Expo 57").
- **Rejected-alternative essays & link dumps** — keep at most a 1-line guardrail where it prevents someone from re-introducing a known trap (e.g. "ML Kit has no arm64 iOS simulator slice").
- **Obsolete gotchas** for deleted UI, removed components, or replaced libraries.
- **Cross-file repetition** — keep the full version in the owning doc and a 1-line pointer elsewhere.
- **Personal or harness-specific clutter** — private hostnames, custom AVD names, and agent-specific tool names (`preview_start`, `run_in_background`, etc.).

### Keep and sharpen:
- **Architecture & boundaries:** system mental model, module map, import rules, and step-by-step extension checklists.
- **Hard-won footguns & gotchas:** Symptom / Cause / Fix / Rule blocks and genuinely reusable debugging recipes.
- **Operational runbooks:** exact commands for builds, release verification, profiling, and patch upgrade checks.
- **Design tokens & durable rules:** palette/type scales, core visual rules, Do's and Don'ts.
- **Referenced headings:** keep headings cited by inline source comments intact (or update the comment in the same pass).

## Phase 4: Verify & Report

After editing:

1. **Zero dangling references:** grep tracked files for deleted filenames, moved headings, and removed machine/tool names.
2. **Zero broken relative links:** verify every markdown link and image `src` in surviving `.md` files resolves on disk.
3. **Run project checks** (formatter/linter, tests, docs build if applicable) to confirm nothing broke.
4. **Report concisely:**
   - Total before → after file count and byte size (% reduction).
   - Deleted files (and where any extracted backlog items were saved).
   - Per-file table of before → after sizes and key changes.
   - Verification results.
