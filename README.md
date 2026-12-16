<img src="./apps/tuck/assets/icon-squircle.svg" alt="" width="96" height="96">

# Tuck

**The last touch for photos and screenshots.** Private, on your device. No account. Try it at [tuck.tools](https://www.tuck.tools).

A local-first Expo photo editor for quick edits: captions, memes, blurring or redacting sensitive details, cropping, and cutting out subjects.

## Quick start

`apps/tuck/` includes local native modules (`modules/`), so native runs use a development build rather than Expo Go. Install dependencies, then build and launch (native builds generate gitignored `ios/` and `android/` folders and start Metro):

```sh
pnpm install
pnpm ios        # iOS simulator dev build
pnpm android    # Android emulator dev build
pnpm web        # web dev server
```

Once a native build is installed, `pnpm start` serves JS updates to it.

## Documentation

New to the codebase? Read [docs/start-here.md](./docs/start-here.md) for entry points, dev/check commands, and a full reading map.

- Architecture & layout: [docs/architecture.md](./docs/architecture.md)
- Native builds, devices, testing, releases: [docs/development.md](./docs/development.md)
- Interactive codebase lessons: [apps/docs/README.md](./apps/docs/README.md)
- Design system: [DESIGN.md](./DESIGN.md)
- Contributing: [CONTRIBUTING.md](./CONTRIBUTING.md)

## License

[MIT](./LICENSE). Bundled stickers (`apps/tuck/assets/stickers/`) and fonts keep their own licenses, listed on the app's Licenses page.
