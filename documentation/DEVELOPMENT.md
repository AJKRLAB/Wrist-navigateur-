# Development Setup

Status: **Phase 1 (spikes)**. Commands here have been run on the owner's Windows 11
machine; anything that is not yet verified is marked **NOT TESTED**.

## Pinned toolchain

| Tool | Version used | Notes |
|---|---|---|
| Windows | 11 x64 | Paths below use PowerShell |
| Node.js | 22.23.2 | Node 18+ is enough for the protocol tests; Zeus needs 14+ |
| npm | 12.2.3 | |
| Zeus CLI | 1.10.3 | `@zeppos/zeus-cli`; the old VS Code extension is deprecated |
| Python | 3.12 + Pillow 12.3 | Only used to generate the icon, not required to build |
| JDK | Temurin 17.0.21.1+2 | Required by AGP 8.x |
| Gradle | 8.9 (wrapper) | `android/gradlew.bat` downloads it |
| Android Gradle Plugin | 8.7.3 | |
| Kotlin | 2.0.21 | Compose compiler is bundled with Kotlin 2.x |
| Android SDK | compileSdk 35, build-tools 35.0.0 | minSdk 26 |
| Docker | **not installed on the dev machine** | Backend stack is therefore **NOT TESTED** |

The JDK and Android SDK are installed outside the repository under
`%LOCALAPPDATA%\wristnav-tools\` so they are never committed. `.gitignore` also
excludes `.tools/`, `node_modules/`, `watch/dist/`, and `backend/data/`.

## 1. Protocol tests (no Android, no watch)

From the repository root:

```powershell
node --test shared/geo/test/geo.test.mjs shared/protocol/test/protocol.test.mjs
```

Expected: `17` tests pass. These cover the envelope, route chunks, stale-location
rules, snapping/progress, and the off-route detector.

## 2. Watch Mini Program

```powershell
cd watch
npm install
npx zeus build
```

If `zeus` is installed globally and not on `PATH`, use the full path or
`npx --no-install zeus build`. A successful build writes a `.zab` package to
`watch/dist/`.

### Install on the real watch

1. In the Zepp app: **Profile → Settings → About → tap the Zepp icon 7 times**
   until the developer-mode pop-up appears (official docs).
2. Start the simulator with the same resolution, or use a real device.
3. Run `npx zeus login` once, then `npx zeus preview`; choose the Active 2
   target and scan the QR code with the Zepp app's developer-mode **Scan**
   function.
4. The watch must be paired and Developer Mode must be enabled. The log screen
   in the Zepp app shows Device App and Side Service logs.

Verified so far: `zeus build` succeeds for the `active-2` target with base
device source `8913159`. `zeus preview` / installation on the watch is
**NOT TESTED** (no hardware session yet).

### Bridge spike loop

1. Install and open the Android app (below). Keep its screen open.
2. Make sure the phone and watch are connected to the same phone (the side
   service runs *inside the Zepp app on the phone*).
3. Open Wrist Navigator on the watch and tap **Test bridge**. It calls the
   side service, which fetches `http://127.0.0.1:8765/v1/ping` and returns the
   result over ZML.
4. Expected: green "Phone bridge online" with protocol version `1`.
   A red "offline" message is a real failure to investigate — do not fake it.

## 3. Android app

```powershell
$env:JAVA_HOME = "$env:LOCALAPPDATA\wristnav-tools\jdk\jdk-17.0.21.1+2"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\wristnav-tools\android-sdk"
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
cd android
.\gradlew.bat :app:testDebugUnitTest
.\gradlew.bat :app:assembleDebug
```

Verified on 2026-12-09: `9` JVM tests pass (`BridgeStateTest` 4,
`BridgeServerHttpTest` 5) and `assembleDebug` produces a valid APK (package
`dev.wristnav.app`, minSdk 26, targetSdk 35). The debug APK is written to
`android/app/build/outputs/apk/debug/app-debug.apk`; a copy for device testing
is kept at `artifacts/wrist-navigator-debug.apk` (git-ignored).

Because of a Windows file-lock issue in this workspace, the verified build was
run from a clean local clone (`%LOCALAPPDATA%\Temp\wristnav-verify`). The
commands are identical; the clone only avoided the locked `app/build`
directory.

If Gradle fails with `AccessDeniedException` under `app/build` (seen once on
this machine after killing a build mid-compile), a Windows handle is still open
on an intermediate directory. Close the IDE/Gradle/Kotlin daemons, delete
`android/app/build`, and rebuild; if the folder still cannot be removed, reboot
or build a clean clone. This is a local file-lock problem, not an app bug.

The Phase 1 app is the **bridge spike**, not the final product: it starts a
NanoHTTPD server on `127.0.0.1:8765` and shows the request count. The real
navigation UI starts in Phase 2.

## 4. Backend stack (optional, for real routing/geocoding)

Docker is **not installed** on the current machine, so this is **NOT TESTED**.
See `backend/README.md`; the short version:

```powershell
cd backend
docker compose up -d osrm-foot osrm-bike osrm-car photon
```

The stack uses a small Andorra extract. Tile data is **not** included; see the
backend README for the legal and size reasons.

## 5. Git

The repository had no commits, remote, or identity. The agent created a
**repository-local** identity for its own commits:

```text
Wrist Navigator Agent <agent@wristnavigator.local>
```

Change it to your own before publishing:

```powershell
git config --local user.name "Your Name"
git config --local user.email "you@example.com"
```

No remote is configured. Add one only when you are ready to push:

```powershell
git remote add origin https://github.com/AJKRLAB/Wrist-navigateur-.git
```

## Known local limitations

- No Docker → backend compose, OSRM, Photon, and tile server are unverified.
- No real-watch session yet → loopback fetch, ZML throughput, CANVAS frame
  time, storage quota, and battery drain are **NOT TESTED**.
- The Android app requires a manual install (`adb install`) because there is no
  emulator/device configured in this environment yet.
