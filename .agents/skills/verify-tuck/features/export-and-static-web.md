# Export & Static Web Build

## Sub-features

- Export modal (`/projects/[id]/export`): offscreen sRGB render, preview image (`Preview of the exported image`), `Size` and `Format` (`JPEG`/`PNG`) segmented controls, `Save`/`Copy` actions, `Escape` / `Close export` dismissal
- Production static web export (`pnpm build:web`): Metro web bundling, `+not-found.html` → `404.html`, `dist/sw.js` generation, `check-csp.mjs` inline hash verification, and Vercel clean-URL rewrites (`/projects/:id`, `/projects/:id/export`)

## How to get to it (user POV)

From an open project, click `Export` in the editor header (or open `/projects/<id>/export`), wait for the offscreen preview to finish rendering, switch format/size options, and close with `Escape` or `Close`.

## Driving it with verify-web

```sh
# 1. Build and serve the static production export
pnpm build:web
node scripts/verify-web.mjs start --serve-export --wait-text "Open a photo"

# 2. Create a canvas, draw a mark, and open Export
node scripts/verify-web.mjs click --label "Square canvas, 1080 by 1080" --wait 1000
node scripts/verify-web.mjs type --key d
node scripts/verify-web.mjs drag --canvas-from 0.3,0.3 --canvas-to 0.7,0.7 --steps 12
node scripts/verify-web.mjs click --text "Export" --wait 1200

# 3. Verify export preview rendered and no offscreen WebGL context leaked
node scripts/verify-web.mjs screenshot --out "$EVIDENCE/export-modal.png"
node scripts/verify-web.mjs eval --expr '(() => { const img = document.querySelector("[aria-label=\"Preview of the exported image\"] img, img[alt=\"Preview of the exported image\"]"); return img ? { complete: img.complete, w: img.naturalWidth, h: img.naturalHeight, prefix: img.src.slice(0, 30) } : null; })()'
node scripts/verify-web.mjs doctor
node scripts/verify-web.mjs memory --webgl
```

Observable pass criteria:
- Export preview renders a non-zero `data:image/png;base64,…` (or `data:image/jpeg`) image
- Switching `PNG` / `JPEG` or `Size` updates without console errors
- `doctor` shows `errors: []`, and `memory --webgl` shows offscreen contexts clean up after returning to Home

## Gotchas

- Never reuse a port that previously served `dist/` for a Metro dev server without clearing its service worker and browser caches (`scripts/verify-web.mjs` uses a fresh temp profile per session to prevent this).
- `ExportPreview` renders a React Native `<Image>` backed by a PNG data URL (`drawOffscreen`), not a live `<Canvas>`; inspect the `<img>` `naturalWidth`/`naturalHeight` and screenshot rather than `canvas-read`.
