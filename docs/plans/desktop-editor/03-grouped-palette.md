# 03 Grouped palette

## Settle first

Nothing.

## What the person sees

On a wide window the tools are a narrow strip flush with the left edge, under the options bar: icons only, each with its key letter in a corner, in five groups split by hairlines (Select, Crop · Pen, Shape, Text, Eraser · Redact, Find · Cut, Adjust · Sticker, Add photo). Hovering names each with its shortcut. Pen, Shape, Cut, and Eraser keep the ◢ that opens their flyout. A phone's dock shows the tools in the same new order, in its two rows.

## The edits

- `src/editor/tools/builtInSpecs.ts`: `BUILT_IN_TOOLBAR` takes the new order (`select`, `crop`, `pen`, `shape`, `text`, `eraser`, `redact`, `find`, `cut`, `adjust`, `sticker`, `photo`). A new `BUILT_IN_TOOL_GROUPS` lists each group's first tool (`select`, `pen`, `redact`, `cut`, `sticker`). `Editor` takes it as an optional `toolGroups` prop beside `toolbar`, so a host with its own toolbar can leave groups out.
- `src/editor/chrome/ToolsPanel.tsx`, its `vertical` form: icon-only tiles (32 points, 40 by touch) with the key letter in `typography.numeralSmall` in a corner, a hairline before each group's first tool, the tooltip from `useTooltip` carrying the label and shortcut, and the label still read to a screen reader. The phone's horizontal form is unchanged.
- `src/editor/chrome/EditorRail.tsx`: no floating `Surface` card: a strip in `chrome` with a seam on its right, from under the options bar to the window's bottom, scrolling only when the window is shorter than its tools. `RAIL_WIDTH` (`useEditorLayout.ts`) becomes 48 (56 by touch). Until 04 makes the body a row, `RAIL_INSET` drops its `PANEL_GAP`s, so the canvas starts at the strip's edge.
- `src/editor/chrome/editorChrome.ts`, `shortcutGroups`: the list of shortcuts follows the new order.

## Tests

- `src/editor/chrome/__tests__/editorChrome.test.ts`: `toolbarEntries` in the new order; a test that every group's first tool is in the toolbar.

## Docs

- DESIGN.md, "Tools" and "Layout": the rail's sizes and groups.
- `docs/architecture.md`: "Add a tool" says to place it in `BUILT_IN_TOOLBAR` and, for a new group, in `BUILT_IN_TOOL_GROUPS`.

## Checks

`check`, `knip`, `typecheck`, `test`.

## By hand

Web at 1024 × 700, where the strip must fit all twelve tools or scroll; tooltips beside each tile, not over the next; the flyouts open beside the strip. Stickers' popover still anchors to its tile. Keyboard focus moves down the strip in order. The phone's dock at 390 points: six over six in the new order, and five over four on a blank canvas.

## Size

S.
