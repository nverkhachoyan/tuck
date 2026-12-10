# 01 Palette and numerals

## Settle first

- Archivo Narrow's weights: 600 for ruler numerals, 500 for field values, unless the web build adds more than 60 KB of font; then 600 alone.

## What the person sees

Every screen in the gray mat's colors, light or dark as today's setting picks: warm off-white chrome, a gray table under the canvas, and the yellow `#FFD21F` for chosen things. Readouts that already use tabular figures (Adjust's value, Export's sizes, Select's count) use Archivo Narrow. Nothing moves.

## The edits

- `PRODUCT.md` line 13: the sentence ends "People reach for it mid-conversation: they're at home with apps and keyboard shortcuts, but won't set anything up or read about it first, and the common edit should take seconds."
- `src/ui/theme.ts`:
  - `day` and `night` take the direction's values. Existing keys keep their names: `background` is chrome, `surface` is chrome or `field` as each use reads, `border` is seam, `textPrimary`, `textSecondary`, and `textTertiary` are ink, ink-2, and ink-3, `canvasWell` is the mat, `highlight` is armed (`#FFD21F` in both), `selection` and `danger` as given. Go through each key's uses before mapping it: `surface` backs both floating sheets and fields.
  - New keys the later steps read: `chrome2`, `field`, `ruler`, `rulerInk`, `grid`, `gridMinor` (dark: `rgba(237, 238, 235, 0.04)`), and `rowSelected`.
  - `highlightSoft` and `highlightBorder` follow the new yellow; check `checkerDark` and `checkerLight` against the new mat, so a transparent canvas still reads as one.
  - `typography.numeral` (13, weight 500, Archivo Narrow, tabular) and `typography.numeralSmall` (10, weight 600) for rulers.
- `src/app/+html.tsx`: the inline palette (the background painted before the app loads) takes the new chrome colors. Its script's hash changes, so `vercel.json`'s `script-src` does too (`pnpm build:web` fails until it does).
- Archivo Narrow: add `@expo-google-fonts/archivo-narrow` (`pnpm expo install`, then `pnpm format`), and load its weights where the UI's fonts load without Skia, so Home and Export get it as well as the editor. Today `editor/render/fonts.ts` loads Anton for Skia and `_layout.tsx` preloads it; numerals are React Native text, so they go through `expo-font` in `ui/` rather than the editor's font registry. A system font stands in until it loads.
- `app.json`: the splash and Android background colors, and the web manifest's `theme_color`, if they name today's palette.

## Tests

None: no pure module changes.

## Docs

- DESIGN.md: "Colors" (both palettes, the token names) and "Typography" (the numerals). The rest waits for 12.
- `docs/interactive`: check its build, since lessons quote `ui/theme.ts`'s colors through the canvas they render.

## Checks

All five: the font is a new asset and `+html.tsx` is an entry.

## By hand

Every screen in light and dark: Home (empty and with prints), Create, the editor on a phone and wide, Export's sheet, Settings and the info pages, alerts, toasts, and the 404 page. Look for text that lost contrast on the gray, a yellow that turned green-gray over the mat, and the checkerboard on a transparent canvas. The iPhone simulator for the dock's trays. Measure the web build's font bytes against the 60 KB bar.

## Size

S.
