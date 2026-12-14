<img src="./apps/tuck/assets/icon-squircle.svg" alt="" width="96" height="96">

# Tuck

**The last touch for photos and screenshots.** Private, on your device. No account. Try it at [tuck.tools](https://www.tuck.tools).

A local-first Expo photo editor for quick edits: captions, memes, blurring or redacting sensitive details, cropping, and cutting out subjects.

- Design system: [DESIGN.md](./DESIGN.md)
- Architecture: [docs/architecture.md](./docs/architecture.md)
- Building, running, and testing: [docs/development.md](./docs/development.md)
- Contributing: [CONTRIBUTING.md](./CONTRIBUTING.md)

## Getting started

The app (`apps/tuck/`) includes local native modules (`modules/`), so it runs in a development build rather than Expo Go. Install dependencies, then build and launch on an iOS simulator or Android emulator (this generates the gitignored `ios/` and `android/` folders and starts Metro):

```sh
pnpm install
pnpm ios
pnpm android
```

Once a build is installed, `pnpm start` serves JS updates to it and `pnpm web` runs the web app.

## Project layout

Imports flow downward; see [docs/architecture.md](./docs/architecture.md) for boundary rules (`src/__tests__/imports.test.ts` enforces the critical ones).

```text
apps/
  tuck/                   Expo app
    src/
      app/                routes only (Expo Router)
      screens/            home, create, export, info, and editor route
      session/            active project session lifecycle and autosave
      editor/             self-contained editor (document/, layers/, render/, canvas/, tools/)
      photos/             picking and importing photos
      projects/           local project storage
      site/               web pages and metadata
      ui/                 shared controls and theme
      platform/           OS ports (preferences, haptics, files, Skia loader)
    modules/
      image-analysis/     on-device face, text, subject, and object detection
      share-target/       native share extension / activity
      process-memory/     iOS process memory footprint for the Dev HUD
  docs/                   "Inside Tuck" interactive codebase lessons (Vite)
packages/
  skia-text-input/        in-place text editing on a Skia canvas
```

New to the codebase? The interactive lessons in [apps/docs](./apps/docs/README.md) run the real document model and Skia renderer from the bottom up.

## Checks

CI (`.github/workflows/checks.yml`) runs these on every push and pull request:

```sh
pnpm check                                # Biome format and lint (pnpm format to fix)
pnpm knip                                 # dead code and unused dependencies
pnpm typecheck                            # TypeScript across app and workspace packages
pnpm --dir packages/skia-text-input build # package build
pnpm --dir apps/docs build                # interactive docs build
pnpm test                                 # Node unit tests across src/, modules/, packages/
pnpm build:web                            # static web export, service worker, and CSP check
```

## License

[MIT](./LICENSE). Bundled stickers (`apps/tuck/assets/stickers/`) and fonts keep their own licenses, listed on the app's Licenses page.
