# Pen, Eraser & Strokes

## Sub-features

- Pen (`D`) freehand strokes, stroke width/opacity restyling, mark grouping, and undo/redo
- Eraser (`X`) and stroke eraser across drawings
- Alt+drag brush sizing on web (`LiveBrushSize`)
- CanvasKit path/outline disposal on web (no WASM handle leaks)

## How to get to it (user POV)

Open any project, arm Pen (`D` or click `Pen` on the rail/dock), draw across the canvas, switch to Eraser (`X`) to erase across the stroke, or hold `Alt` and drag horizontally to resize the brush.

## Driving it with verify-web

```sh
# 1. Baseline pixel read before drawing
node scripts/verify-web.mjs canvas-read --sample 0.5,0.5

# 2. Arm Pen and draw diagonally through the center
node scripts/verify-web.mjs type --key d
node scripts/verify-web.mjs drag --canvas-from 0.25,0.25 --canvas-to 0.75,0.75 --steps 16
node scripts/verify-web.mjs canvas-read --sample 0.5,0.5 --out "$EVIDENCE/pen-stroke.png"

# 3. Erase through the center and confirm pixels revert
node scripts/verify-web.mjs type --key x
node scripts/verify-web.mjs drag --canvas-from 0.25,0.75 --canvas-to 0.75,0.25 --steps 16
node scripts/verify-web.mjs canvas-read --sample 0.5,0.5 --out "$EVIDENCE/after-erase.png"

# 4. Optional CanvasKit handle check (if started with --track-canvaskit)
node scripts/verify-web.mjs memory --canvaskit
```

Observable pass criteria:
- Center sample RGBA changes after Pen drag (`pixelsDifferingFromTopLeft > 0`)
- Center sample RGBA reverts after Eraser drag across the center
- `doctor` reports `errors: []`; repeated strokes do not cause unbounded growth in `memory --canvaskit`

## Gotchas

- Single-click or 1-step drags can be treated as taps instead of strokes; keep `--steps >= 10` on `drag`.
- If testing highlighters (`multiply` blend) or opacity changes, verify against a non-white canvas or imported photo so blend/alpha differences are visible in `canvas-read`.
