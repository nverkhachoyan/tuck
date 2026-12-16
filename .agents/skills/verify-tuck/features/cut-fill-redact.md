# Redact, Find, Cut & Fill

## Sub-features

- Redact (`R`): box and brush redactions (blur/pixelate backdrop filters on Skia Web)
- Find (`F`): on-device face/text detection on photos
- Cut (`B`) & Remove BG (`G`): subject/object masking and Apply actions (copy, keep, remove, fill, redact, add to stickers)
- Fill (`J`): brush inpainting on opaque photos via shared ONNX WebGPU/WASM worker

## How to get to it (user POV)

Import a real photo first (Find, Cut, Remove BG, and Fill require an image layer; Fill requires an opaque photo). Arm Redact (`R`), Find (`F`), Cut (`B`), or Fill (`J`) from the rail/dock or shortcut.

## Driving it with verify-web

```sh
# Import a real photo first
node scripts/verify-web.mjs inject-file \
  --file docs/store-listing/source/content/scene.jpg \
  --trigger-text "Open a photo" --wait 1500

# Redact box across photo center and verify pixels change
node scripts/verify-web.mjs canvas-read --sample 0.5,0.5
node scripts/verify-web.mjs type --key r
node scripts/verify-web.mjs drag --canvas-from 0.35,0.35 --canvas-to 0.65,0.65 --steps 12 --wait 500
node scripts/verify-web.mjs canvas-read --sample 0.5,0.5 --out "$EVIDENCE/redacted.png"

# Check GPU / WebGL offscreen contexts after heavy operations
node scripts/verify-web.mjs memory --webgl
```

Observable pass criteria:
- Redact changes pixels inside the drawn region without throwing CanvasKit filter errors (`doctor` shows `errors: []`)
- For Cut/Fill/Find on web, detection/inpainting completes without unhandled worker errors and `memory --webgl` shows offscreen WebGL contexts do not accumulate unboundedly

## Gotchas

- Headless Chrome uses SwiftShader when no GPU is exposed, so WebGPU/ONNX inference can be slower than desktop Chrome; increase `--wait` when exercising Cut/Fill/Find.
- Safari WebKit WASM/WebGPU memory behavior (e.g. Asyncify vs JSPI worker footprint) cannot be proven in Chrome alone—trace with `footprint -p <pid>` on Safari per [docs/GOTCHAS.md](../../../../docs/GOTCHAS.md).
- On-device detection assets on web are copied during `pnpm install` (`apps/tuck/scripts/copy-web-assets.mjs`); if models 404, re-run `pnpm install`.
