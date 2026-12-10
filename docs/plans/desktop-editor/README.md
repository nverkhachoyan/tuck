# Plan: the desktop editor

Builds [the desktop editor direction](../../brainstorming/desktop-editor/direction.md): the wide editor (1024 points and up) docked, with a tool always armed, a properties panel, rulers, and the gray mat in light and dark. Written December 10, 2026, at `833a3ca`. The direction had no `current-model.md`; this plan read the code at that commit.

## Decided while planning

Asked:

1. **Scope.** The new palette replaces today's everywhere: phones, Home, Export, and the editor. The docked layout goes on every wide window, web and iPad alike, with iPad keeping touch-sized controls. Phones keep their dock and trays. Proposed wording for the direction's opening: "What every window 1024 points and up becomes, on web and iPad. Phones keep their layout and take the new palette."
2. **Properties are editable, and layers gain opacity.** X, Y, W, H, rotation, and Opacity take typed values. Opacity is a new optional field on every layer (step 08). Proposed wording: "Properties on top (the selection's X, Y, W, H, rotation, and opacity, each editable)".
3. **Find and Adjust open in the right panel**, in Properties' place, with Layers under them. Adjust shows its four adjustments as sliders, and a sideways drag on the photo still turns the one last chosen. Proposed wording, under the right panel: "While Find or Adjust is open, its choices and results take Properties' place."
4. **PRODUCT.md's audience** is reworded in step 01, to the direction's "Who".

Chosen by the plan, each open to change:

5. **Redactions take no opacity.** A half-faded redaction shows what it hides; Properties leaves the field out for them, and the saved-file check rejects one.
6. **Remove BG stays in Cut's flyout.** The mockup gave it a tile of its own, but the phone's dock shares the toolbar's order and has room for twelve. The palette's groups are a new list beside `BUILT_IN_TOOLBAR`, which the phone ignores.
7. **Select at rest draws a box from empty canvas at any zoom**, as Select does today. A mouse pans with the wheel or trackpad, or by holding Space and dragging (new); touch pans with two fingers off the selection, as it does now.
8. **The grid and rulers step with the zoom**, by 1, 2, 5, 10…, so lines stay at least 8 points apart. The direction's 100 and 50 hold at the zoom the mockup shows.
9. **100% is one document pixel per point** (a CSS pixel on web).
10. **Rulers and the grid show by default** and turn off together from the Tuck menu (⇧R), a remembered preference.
11. **Icons stay the app's own** (MaterialCommunityIcons and Ionicons), not the mockup's Lucide.
12. **The palette and the right panel sit beside the canvas, not over it**: the wide editor's body becomes a row (palette, stage, panel). The right panel always shows on a wide window, so the 960-point height rule and the wide Layers toggle go.
13. **The document's size in the panel is a readout.** Crop changes it.

## Steps

| Step | Size | Needs | After it ships |
| --- | --- | --- | --- |
| [01 Palette and numerals](01-palette-and-numerals.md) | S | | The gray mat's colors everywhere, in light and dark; narrow numerals for readouts |
| [02 Options bar and Select at rest](02-options-bar-and-select-at-rest.md) | M | | A row of options under the header; Select armed whenever nothing else is; the name always in the header |
| [03 Grouped palette](03-grouped-palette.md) | S | 02 | Icons in groups with key letters, docked to the left edge |
| [04 Docked right panel](04-docked-right-panel.md) | M | 03 | Layers and the document's size always on the right; the body a row |
| [05 Header](05-header.md) | S | 02 | The Tuck mark and menu, the name editable in place |
| [06 Find and Adjust in the panel](06-find-adjust-in-panel.md) | M | 04 | No more cards over the mat; the photo holds still as either opens |
| [07 Properties](07-properties.md) | M | 04 | X, Y, W, H, and rotation, read and typed |
| [08 Layer opacity](08-layer-opacity.md) | M | 07 | An Opacity field for every layer but redactions, saved with the project |
| [09 Zoom pill](09-zoom-pill.md) | S | 04 | −, the zoom, +, 100%, Fit |
| [10 Rulers and grid](10-rulers-and-grid.md) | M | 04, 09 | The measured mat, after a frame-rate gate |
| [11 The mat's details](11-mat-details.md) | S | 03, 04, 10 | The swipe, rings, outline halo, redaction fills, quiet layer rows |
| [12 DESIGN.md](12-design-md.md) | S | all | The design system rewritten from what shipped |

01 and 02 can go in either order. After 04: 05, 06, 07, and 09 in any order; 08 after 07; 10 after 09.

## Order

The direction lists no order. Two things set this one:

- **The options bar before Select at rest can't be split.** With Select always open, today's header would always show its bar, and `EditorHeader` hides the project's name whenever a bar shows (`titled = wide && !bar`). So 02 moves the bar to its own row and arms Select together.
- **The panel before what goes in it.** Find and Adjust (06), Properties (07), and the zoom pill and rulers (09, 10) all measure from the docked frame 04 makes. Building them on today's floating inspector would be done twice.

## Open questions

- **Archivo Narrow's cost.** Which weights, and how many kilobytes on web: settled in 01 before it ships. Pass bar: under 60 KB of font added to the web build.
- **What the Tuck menu holds.** 05 starts from All projects, New project, Rulers (⇧R), Theme, Keyboard shortcuts, and Settings, settled before it ships.
- **How each layer type fades without breaking the straight-onto-canvas rule.** Settled before 08 starts (its "Settle first").
- **Whether rulers and the grid keep the frame rate.** 10's gate, before it ships.
- **The 45° and 60° guides.** Kept if they read as the mat's and not as noise over a busy photo, checked in 10 by hand. Dropping them changes the direction, so it needs your OK.
- **Dark's minor grid line**, which the mockup left out: 01 picks `rgba(237, 238, 235, 0.04)` and 10 checks it.

## Compatibility

- **Saved projects.** Only 08 touches the format: an optional `opacity` on `LayerBase`, absent meaning 1, as `resizable` is. No version bump: older files open unchanged, and 08's tests prove it. A build from before 08 that opens a newer file draws faded layers at full strength, and drops the field when it saves. The web app is always the newest build, and native projects stay on their device.
- **Renaming.** 05 writes the `name` field projects already have, through the open project rather than the library.
- **Preferences.** 10 adds `rulers` with a parser beside it. The `theme` preference is unchanged; 01 changes only the colors it picks.
- **The editor's API.** `EditorHost` gains `rename` in 05, optional so a host without it shows the name read-only.

## Overlap with the follow-ups

`docs/plans/follow-ups-plan.md` §3's layer-row item asks for the Layers toggle to stay reachable on wide windows under 960 points tall; 04 makes the panel always show. §1's iPad checks gain the new layout. Proposed, not made:

```diff
-* **Layer row polish**, from the same brainstorm: a Duplicate action in `LayerRow` (it's only in the selection bar and ⌘D now), and the Layers toggle staying reachable on wide windows under 960 points tall while a tool is open.
+* **Layer row polish**, from the same brainstorm: a Duplicate action in `LayerRow` (it's only in the selection bar and ⌘D now).
```

```diff
-* **iPad specifics.** The context bar's chips and popovers by touch, Dynamic Type at larger sizes, and 1133 and 1180-point windows, on the iPad mini too.
+* **iPad specifics.** The options bar's chips and popovers by touch, the docked palette and right panel, Properties' fields with the on-screen keyboard, Dynamic Type at larger sizes, and 1133 and 1180-point windows, on the iPad mini too.
```

## Every step

From AGENTS.md: `pnpm check`, `pnpm knip`, and `pnpm typecheck` after any change; `pnpm test` when a step touches the document or layer files, store slices, or other pure modules; `pnpm build:web` after `.web` files, entry files, assets, or untyped imports. Each step updates `docs/architecture.md`'s "Editor Layouts" and the DESIGN.md sections it changes, and AGENTS.md if it learns something.

By hand, unless a step says otherwise: the web editor at 1024 × 700, 1280 × 800, 1440 × 900, and 1920 × 1080, in light and dark (the `web` configuration in `.claude/launch.json`, never port 8081); the iPad Pro 13-inch and iPad mini simulators in landscape and portrait; and a phone at 390 points wide, which should look the same as before except for its colors. Frame rates are measured on the static export (`web-export`), never the dev server.
