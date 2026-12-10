# 05 Header

## Settle first

- The menu's items. Start from: All projects, New project, Rulers (⇧R, wired in 10), Theme (System, Light, Dark; changing it reloads, as Settings does), Keyboard shortcuts, and Settings.

## What the person sees

On a wide window the header reads, from the left: the Tuck mark with a ▾ that opens the menu, the project's name, and "Saved" (or "Not saved") beside it; then Undo, Redo, Keyboard shortcuts, and Export. Clicking the name turns it into a field; Enter or a click away renames the project, Escape keeps the old name. A phone's header is unchanged, with its back chevron.

## The edits

- **Renaming the open project.** `src/projects/openProjects.ts`: `renameOpenProject(id, text)` sets the open project's `name` (through `projectName`, as `renameProject` does, so a blank name goes back to the date) and queues a save; `projectLibrary`'s `renameProject` still refuses an open one. `src/projects/projectService.ts` and `src/session/projectSession.ts` pass it through; `title` already reads `openProjectName`.
- `src/editor/editorHost.ts`: `rename?: (name: string) => void`. `src/screens/editor/EditorScreen.tsx` sets it when `projectId` isn't null, so an unsaved session shows its name read-only.
- `src/editor/chrome/EditorHeader.tsx`: on a wide window, its own row rather than `ScreenHeader`: the mark (`ui/` already draws the wordmark's swipe), a `Popover` menu below it, `NameField` (`ui/controls/NameField.tsx`, which Home's cards and group rows share) when `host.rename` is set, and the saved state in `textSecondary`. Back goes to the menu's All projects, and `onBack`'s Escape and browser-Back behavior stays.
- The menu's New project goes where Home's New does (Create), through a new optional `host.newProject`; Settings through `host.openSettings`. Both optional, so a host without them leaves the items out.
- `src/editor/chrome/HeaderActions.tsx`: the 14-point gap and Export's margin follow the mockup; Export stays `primary`.

## Tests

- `src/projects/__tests__/openProjects.test.ts` (or the file that tests open projects today): renaming an open project saves the name with its next write, keeps `updatedAt`, and a blank name clears it.
- `src/session/__tests__/projectSession.test.ts`: `title` returns the new name after a rename.

## Docs

- `docs/architecture.md`: the host's `rename`, `newProject`, and `openSettings`; `openProjects.ts`'s list of what it does.
- DESIGN.md, "Layout": the header.

## Checks

All five: `projects/` and `session/` are tested in Node.

## By hand

Web: rename, reload, and the name holds; rename to blank and it goes back to the date; Home shows the new name. The menu by keyboard (Tab, arrows, Escape returns focus to the mark). Rename while autosave is failing (block IndexedDB writes): the banner still shows. The iPad simulator with the on-screen keyboard. Two tabs on one project: the second can't open it, as today.

## Size

S.
