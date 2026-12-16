# Home & Photo Import

## Sub-features

- Blank canvas presets (`Square` 1080×1080, `Portrait` 1080×1350, `Story` 1080×1920, `Landscape` 1920×1080) and `Custom size…`
- Photo import via `Open a photo` (`expo-image-picker` file input)
- Project list, search/sort (`Search projects`, `Sort by …`), and reload persistence in IndexedDB

## How to get to it (user POV)

Open `/` (Home). On wide viewports (≥ 768 pt), `StartPanel` is docked on the left with `Open a photo`, `Paste`, and blank canvas presets. On phone viewports (< 768 pt), an empty Home shows `Open a photo`, `Paste`, and `New canvas` directly; once at least one project exists, tap the floating `New project` (`+`) button to open `StartSheet`.

## Driving it with verify-web

Blank canvas (wide):
```sh
node scripts/verify-web.mjs snapshot
node scripts/verify-web.mjs click --label "Square canvas, 1080 by 1080" --wait 1000
node scripts/verify-web.mjs doctor
```

Photo import (wide):
```sh
node scripts/verify-web.mjs inject-file \
  --file docs/store-listing/source/content/scene.jpg \
  --trigger-text "Open a photo" --wait 1500
node scripts/verify-web.mjs doctor
node scripts/verify-web.mjs canvas-read --sample 0.5,0.5 --out "$EVIDENCE/imported.png"
```

Observable pass criteria:
- URL moves to `/projects/<id>`
- `doctor` reports `"ok": true`, `"errors": []`, and non-zero `canvas`
- For photo import, `canvas-read` shows non-zero `pixelsDifferingFromTopLeft`
- Reloading (`navigate --url <same project url>`) reopens the saved project cleanly

## Gotchas

- Never use a synthetic `click()` on `expo-image-picker`'s hidden `<input>` without stopping `cancel` propagation (double `removeChild`); always use `inject-file`.
- On phone viewports (< 768 pt), an empty Home shows `Open a photo` and `New canvas` directly; once projects exist, click `--label "New project"` first to open `StartSheet`.
