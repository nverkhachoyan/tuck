# Store listing

Store copy for the App Store and Google Play — plain, short, and without hype.
Every claim reflects current app behavior; update this file when features change.
Screenshots live in `docs/store-listing/screenshots/`.

## App Store

**Name** (30): Tuck: Photo Markup

**Subtitle** (30): Blur, redact, caption, crop

**Promotional text** (170, can change without a new version):

> Hide a name, caption a meme, or circle what matters, then save or share.
> Every edit happens on your device: no account, no uploads, no watermark.

**Keywords** (100, comma-separated, no spaces; words already in the name and
subtitle are indexed anyway, so they're left out):

```
pixelate,censor,hide,meme,screenshot,annotate,sticker,draw,arrow,face,text,mosaic,emoji,private
```

**Description** (4,000):

```
Tuck is for the last touch before you send a photo or screenshot. Open it, make the edit, and save or share. It takes seconds.

HIDE WHAT YOU'D RATHER NOT SHARE
Cover a name, an address, a face, or a license plate with a solid box, a blur, or pixelation. Tap Find, and Tuck points out the faces and text in the picture. You choose which ones to hide.

CAPTIONS AND MEMES
Type right on the photo, in fonts made for captions, with an outline or a box behind the words so they read on anything.

MARK UP SCREENSHOTS
Draw with a pen, a marker, or a neon brush, or add arrows, lines, boxes, and circles to point out what matters.

AND THE REST
• Crop to a square, a story, or any size, and rotate, flip, or straighten
• Adjust brightness, contrast, saturation, and warmth
• Cut out the subject of a photo
• Add emoji stickers, or keep your own
• Start from a blank canvas sized for a post or a story
• Undo anything, and come back to a project later

PRIVATE BY DESIGN
Every edit, including finding faces and text, happens on your iPhone or iPad. Your photos are never uploaded. There's no account, no ads, no subscription, and no watermark.

OPEN FROM ANYWHERE
Choose Tuck in the share sheet of Photos, or any app, to open a picture straight in the editor. When you're done, save it to Photos or share it on.

Tuck also runs in your browser at tuck.tools.
```

**URLs**

- Support URL: https://www.tuck.tools/support
- Marketing URL: https://www.tuck.tools
- Privacy Policy URL: https://www.tuck.tools/privacy

**Other fields**

- Primary category: Photo & Video. Secondary: Utilities.
- Price: Free. No in-app purchases.
- Copyright: `2026 Nver Khachoyan` (or the company, if the team is one).
- Age rating: answer "None" throughout; expect 4+.
- App Privacy: Data Not Collected.

**Notes for App Review**

```
Tuck needs no account or sign-in, and every feature works offline.

To try it: tap Open a photo, or Blank canvas for an empty one. In the editor, Redact > Find looks for faces and text to hide, using Apple's Vision framework on the device.

Tuck also adds itself to the share sheet: share an image from Photos and choose Tuck to open it in the editor.
```

## Google Play

**App name** (30): Tuck: Photo Markup

**Short description** (80):

```
Blur, caption, and mark up photos and screenshots. Private, on your device.
```

**Full description** (4,000):

```
Tuck is for the last touch before you send a photo or screenshot. Open it, make the edit, and save or share. It takes seconds.

HIDE WHAT YOU'D RATHER NOT SHARE
Cover a name, an address, a face, or a license plate with a solid box, a blur, or pixelation. Tap Find, and Tuck points out the faces and text in the picture. You choose which ones to hide.

CAPTIONS AND MEMES
Type right on the photo, in fonts made for captions, with an outline or a box behind the words so they read on anything.

MARK UP SCREENSHOTS
Draw with a pen, a marker, or a neon brush, or add arrows, lines, boxes, and circles to point out what matters.

AND THE REST
• Crop to a square, a story, or any size, and rotate, flip, or straighten
• Adjust brightness, contrast, saturation, and warmth
• Cut out the subject of a photo
• Add emoji stickers, or keep your own
• Start from a blank canvas sized for a post or a story
• Undo anything, and come back to a project later

PRIVATE BY DESIGN
Every edit happens on your phone, and your photos are never uploaded. There's no account, no ads, no subscription, and no watermark. Tuck never asks to see your photo library: you pick photos with Android's photo picker.

OPEN FROM ANYWHERE
Choose Tuck in any app's share menu to open a picture straight in the editor. When you're done, save it to your gallery or share it on.

Tuck also runs in your browser at tuck.tools.
```

**Store settings**

- Category: Photography. Tags: photo editor, privacy, memes.
- Contact email: support@tuck.tools. Website: https://www.tuck.tools.
- Privacy policy: https://www.tuck.tools/privacy

## Screenshots

`docs/store-listing/screenshots/` holds them at the sizes each store takes, as JPEGs
(both stores accept them). Each pairs a headline with the app in that state,
captured from Release builds on the simulators and the emulator:

1. Hide what you'd rather not share (Redact on a chat screenshot)
2. Tap Find, then pick what to hide (Find's text results, five picked)
3. Captions that read on anything (a caption selected, with its fonts)
4. Point out what matters (a circle, an arrow, and a note, in Draw)
5. Crop to the part that counts (the crop tool at Square)
6. Nothing leaves your device (home, with projects; not on iPad, whose wide
   home is mostly empty with four projects)

| Path | Size | For |
|---|---|---|
| `iphone-6.9/` | 1320 × 2868 | App Store, iPhone (Apple scales them for smaller iPhones) |
| `ipad-13/` | 2752 × 2064 | App Store, iPad landscape (scaled for smaller iPads) |
| `play-phone/` | 1080 × 1920 | Google Play, phone (status bar trimmed off) |
| `play-feature-graphic.jpg` | 1024 × 500 | Google Play, feature graphic |
| `play-icon.png` | 512 × 512 | Google Play, app icon |

The scenes use invented phone screens (a chat and a settings screen) and CC0
public-domain Unsplash photos (Peyto Lake by Mark Basarab, latte art by
Brigitte Tohm, and the chat avatar portrait by Allef Vinicius, via Wikimedia
Commons), so no personal details appear.

### Regenerating screenshots

Source templates and scripts live in `docs/store-listing/source/` (`out/` is gitignored).

1. **Generate scenes and seed projects:**
   ```sh
   docs/store-listing/source/compose.sh content
   node docs/store-listing/source/seed.mjs
   ```
   This writes six projects to `docs/store-listing/source/out/projects/`.
2. **Install a Release build** (`pnpm expo run:ios --configuration Release` or `pnpm expo run:android --variant release`; dev builds overlay the floating Tools button) and copy the seeded projects into app storage:
   - **iOS:** copy into `Documents/projects/` inside `xcrun simctl get_app_container <udid> com.nverk.tuck data`.
   - **Android:** release builds disallow `run-as`, so install debug first, copy into `files/projects/` via `adb shell run-as com.nverk.tuck`, then install release over it with `adb install -r` (same signing preserves data).
3. **Capture raw screens:** Set a clean iOS status bar (`xcrun simctl status_bar <udid> override --time 9:41 --batteryState discharging --batteryLevel 100`), open each scene, and save captures as `docs/store-listing/source/out/raw/<iphone|ipad|android>-<n>-<scene>.png` (filenames in `compose.sh`). Run Find on `"Chat"` and Crop on `"Morning coffee"`, then delete both before capturing Home.
4. **Compose store sets:**
   ```sh
   docs/store-listing/source/compose.sh docs/store-listing/screenshots/iphone-6.9 1320 2868 0.11 150 128 iphone
   docs/store-listing/source/compose.sh docs/store-listing/screenshots/ipad-13 2752 2064 0.025 56 76 ipad 0.86
   docs/store-listing/source/compose.sh docs/store-listing/screenshots/play-phone 1080 1920 0.06 110 104 android 0.84 63
   ```
   (The trailing `63` trims Android's status bar.)

Additional graphics rendered via headless Chrome:
- Play feature graphic (`1024 × 500`): `feature.html`
- Web OG image (`apps/tuck/public/og.jpg`, `1200 × 630`): `og.html`
- GitHub social preview (`screenshots/github-social-preview.png`, `1280 × 640`): `og.html`
