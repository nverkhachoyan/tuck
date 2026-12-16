# Text, Select & Layout Chrome

## Sub-features

- Text tool (`T`): in-place Skia `TextDraft` + hidden `TextKeyboardInput`, typing, formatting, commit (`Escape` or `Done`)
- Select tool (`V`, default on wide): click selection, drag transform, marquee selection, wide `PropertiesPanel` (`X`, `Y`, `Width`, `Height`, `Rotation`, `Layer opacity`), and Layers panel
- Phone (< 1024 pt) vs Wide (≥ 1024 pt) layout chrome (`ToolsDock`, `SelectionBar`, `ContextBar`, `WideEditorHeader`)

## How to get to it (user POV)

Open a project, press `T` (or click `Text`), click the canvas to place/edit text, type text, commit it, then switch to Select (`V`) and drag the layer or inspect `PropertiesPanel` / `Layers`.

## Driving it with verify-web

```sh
# Add and commit a text layer
node scripts/verify-web.mjs type --key t
node scripts/verify-web.mjs drag --canvas-from 0.5,0.5 --canvas-to 0.5,0.5 --steps 1 --wait 400
node scripts/verify-web.mjs type --text "Hello Tuck" --wait 300
node scripts/verify-web.mjs screenshot --out "$EVIDENCE/text-draft.png"
node scripts/verify-web.mjs type --key Escape --wait 300

# Verify layer exists in UI and canvas pixels changed
node scripts/verify-web.mjs snapshot
node scripts/verify-web.mjs canvas-read --out "$EVIDENCE/text-committed.png"
```

Phone layout check:
```sh
node scripts/verify-web.mjs start --session phone --url http://127.0.0.1:8082 --width 390 --height 844 --mobile --wait-text "Open a photo"
node scripts/verify-web.mjs click --label "New canvas" --session phone
node scripts/verify-web.mjs click --label "Square, 1080 by 1080" --session phone --wait 1000
node scripts/verify-web.mjs screenshot --session phone --out "$EVIDENCE/phone-editor.png"
node scripts/verify-web.mjs cleanup --session phone
```

Observable pass criteria:
- Text renders visibly on the Skia canvas both in draft and after commit
- Wide snapshot shows `X`/`Y`/`Width`/`Height` properties when selected; phone snapshot shows `Tools` dock button
- `doctor` reports `errors: []`

## Gotchas

- `Popover` captures `Escape` first; when a popover is open, one `Escape` closes the popover and a second closes/commits the tool.
- Headless iOS simulators attach a hardware keyboard; software keyboard layout and Android dictation/IME behavior still require a real device or Android emulator check.
