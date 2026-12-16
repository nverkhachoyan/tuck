# Tuck Verification Feature Map

Use the guide matching the surface you changed. Each file documents user-facing entry points, exact `scripts/verify-web.mjs` recipes, and known gotchas.

| Feature | Guide | Primary proof |
|---|---|---|
| Home, blank canvases, photo import & persistence | [home-and-import.md](./home-and-import.md) | Project route opens, `canvas` non-zero, project persists across reload |
| Pen, Eraser, strokes & CanvasKit memory | [pen-and-eraser.md](./pen-and-eraser.md) | `canvas-read` pixel delta on stroke/erase + `memory --canvaskit` |
| Text drafting, Select transforms & layout chrome | [text-and-select.md](./text-and-select.md) | Typed text rendered on canvas, transform/properties sync, wide & phone screenshots |
| Redact, Find, Cut & Fill (on-device models) | [cut-fill-redact.md](./cut-fill-redact.md) | Redacted/masked pixels in `canvas-read` + `memory --webgl` / zero errors |
| Export & production static web build | [export-and-static-web.md](./export-and-static-web.md) | Export preview PNG data URL, format/size toggles, `build:web` + `--serve-export` clean load |

When a feature's UI labels, shortcuts, or routes change, update its file here in the same PR so future verifications do not drift.
