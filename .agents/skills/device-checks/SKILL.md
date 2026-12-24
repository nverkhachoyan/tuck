---
name: device-checks
description: >-
  Runs and taps through Tuck on the iOS simulator, an iPad or iPhone, or an
  Android phone from a Linux machine, with a Mac over SSH only for what needs
  Xcode. Covers which machine does what, loading the app from Linux Metro,
  native builds, taps, screenshots, and cleanup. Use when a change has to be
  verified on iOS or Android, or when a native build is needed.
---

# Device Checks

Linux does the work: edits, git, tests, web, Metro, and all of Android, with the phone on its own USB. The Mac only builds with Xcode and reaches the simulator and the iPad. Drive it over SSH, not with an agent of its own, except where the table says so.

**First, read `~/.config/tuck/machines.md`.** It holds the SSH host, device IDs, tool paths, and signing team that this file calls `$MAC`, `$UDID`, `$SERIAL`, and `$AD` (the `agent-device` command). If it's missing, ask the user and write it. The repo is public, so never copy names, IDs, or local paths from it into commits, issues, or PRs.

## Pick the surface

| To check | Use | From Linux? |
| --- | --- | --- |
| Layout, gestures, worklets, canvas on iOS | Simulator | Yes, over SSH |
| Anything on Android | Android phone | Yes, directly |
| iPad: does it load, what does it look like | iPad | Yes, over SSH |
| iPad: taps, or a new native build | iPad | No. Code signing fails over SSH (`errSecInternalComponent`), so use a delegate on the Mac |
| Cut on iOS, and other GPU-only models | iPad or iPhone | No, as above. The simulator can't run them ([on-device-detection.md](../../../docs/on-device-detection.md)); Heal does work there |

Never report a simulator result as a device result.

## Rules for the Mac

- **One clone, no worktrees or second copies.** If its working tree is dirty, stop and find out whose change it is.
- **One heavy job at a time.** Check `uptime` first and wait if the load average is above the core count.
- Run no Metro there, and leave port 8081 alone on both machines.
- Close what you open. The simulator takes memory the user needs.

## Load the app

A JavaScript change needs no build and nothing copied to the Mac. From the checkout under test, on an agent port:

```sh
REACT_NATIVE_PACKAGER_HOSTNAME=$(hostname) pnpm start --port 8082
```

Use the hostname, not an IP: iOS blocks plain HTTP to `100.x` addresses. With `URL='exp+tuck://expo-development-client/?url=http%3A%2F%2F<linux-host>%3A8082'`:

- **Simulator:** `ssh $MAC "xcrun simctl openurl $UDID '$URL'"`. A fresh install first asks "Open in Tuck?", which needs a tap.
- **iPad:** `ssh $MAC "xcrun devicectl device process launch --device $UDID --terminate-existing --payload-url '$URL' com.nverk.tuck"`.
- **Android:** the phone reaches Metro over USB:
  ```sh
  adb -s $SERIAL reverse tcp:8082 tcp:8082
  adb -s $SERIAL shell "am start -a android.intent.action.VIEW -d 'exp+tuck://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8082' com.nverk.tuck"
  ```

Metro logs `iOS Bundled` or `Android Bundled` once the app has connected. Wait for that before judging a blank screen, and for real content (`$AD wait 'label=…' 30000`) before tapping or judging a screenshot. A dev build on an older phone can take 20 seconds to draw a long project list, and longer waits look like lost taps.

## Tap

`agent-device` runs where the device is attached: on the Mac for iOS, on Linux for Android. Pass the same flags to every command, with your own state directory so you never touch another session's daemon:

```sh
--platform ios --udid $UDID --session <task> --state-dir /tmp/<task>-agent-device      # simulator
--platform android --serial $SERIAL --session <task> --state-dir /tmp/<task>-agent-device
```

1. **Simulator only:** run `$AD prepare ios-runner --timeout 70000` before anything else. It takes about 10 seconds. Without it, the first tap can hang for good.
2. `$AD open com.nverk.tuck`, then `$AD snapshot -i` for the labels on screen.
3. `$AD press 'label=Templates' --settle` prints what changed. `+0 -0` means nothing changed yet: wait for what you expected before you tap again. Take labels from the snapshot, not from memory. `$AD help gestures` covers drags.

To see the middle of a drag, take screenshots while a slow one runs (`xcrun simctl io $UDID screenshot`, `adb exec-out screencap -p`, `xcrun devicectl device capture screenshot`), or record it. Judge an edit by the exported file or the saved project too, not only the screen.

## Build

Only when `modules/`, `patches/`, `app.json`, or a native dependency changed.

**Android**, on Linux, with `JAVA_HOME` and `ANDROID_HOME` from the machine file. Run the first line when `apps/tuck/android/` is missing or `app.json` or a config plugin changed:

```sh
pnpm expo prebuild --platform android --clean
(cd apps/tuck/android && ./gradlew assembleDebug -PreactNativeArchitectures=arm64-v8a)
adb -s $SERIAL install -r apps/tuck/android/app/build/outputs/apk/debug/app-debug.apk
```

**iOS simulator**, on the Mac:

```sh
TUCK_MAC=$MAC RCT_METRO_PORT=8082 pnpm ios:remote --device $UDID
```

It sends the working tree, uncommitted files included, to the Mac's clone as a commit on no branch, builds there, and opens the app. It refuses if the clone is dirty. After an `app.json` or config plugin change, the Mac's `ios/` also has to be regenerated: [development.md](../../../docs/development.md#remote-ios-builds-from-linux).

The app first shows "Failed to load app from …:8081", then loads from your port a few seconds later.

Put the clone back afterwards with `git switch main`.

## Delegate to the Mac

For iPad taps and signed builds, start one T3 delegate on the Mac (`delegate_task` with its `environmentId` and `projectId`, shared checkout). A delegate there runs in the desktop session, where signing works. Tell it:

- the clone rules above, and that Metro is already running on Linux at `http://<linux-host>:<port>`
- the exact device, steps, and what broken and fixed look like
- to report screenshot paths and what it saw, and to fix nothing

The first iPad tap makes the iPad ask for its passcode, and the prompt closes after about two minutes. Ask the user to be there before you start.

## When it fails

- **Every simulator tap times out:** the test runner is frozen (`ps` state `Ts`, "failed to bless service hub" in its log) and won't recover. Run `daemon stop --state-dir <yours>`, then `prepare ios-runner`. The cause isn't known, but every freeze so far came from skipping `prepare`.
- **A script piped to `ssh … bash -s` stops halfway:** one of its commands read the rest from stdin. Add `</dev/null` to it.
- **`command not found` over SSH:** a plain SSH command has a short `PATH`. Use `ssh $MAC "zsh -lc '…'"`.
- **`Unable to connect to development server` on the phone:** `adb reverse` is gone, which happens when the cable is unplugged. Set it again.
- **The phone shows as `unauthorized`:** the user has to accept "Allow USB debugging" on it.

## Clean up

1. `$AD close`, then `$AD daemon stop --state-dir <yours>`.
2. Look for a leftover `xcodebuild test-without-building` with PPID 1 that you started, and stop it by PID. Until then it boots the simulator again.
3. Shut the simulator down, remove the `adb reverse`, stop Metro by PID, and run `./gradlew --stop` after an Android build.
4. Check that the Mac's clone is clean and on the branch you found it on.

Report what you checked on which surface, what you saw, and what you couldn't check. File what's left as a `needs device` issue.
