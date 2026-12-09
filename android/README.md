# Android app (Kotlin)

> Phase 1 spike. This is the **loopback bridge server** and a status screen,
> not the final navigation UI.

## What it does

- Starts NanoHTTPD on `127.0.0.1:8765` when the activity opens.
- Serves the protocol endpoints from `documentation/COMMUNICATION_PROTOCOL.md`:
  - `GET /v1/ping`
  - `GET /v1/state?since=<seq>`
  - `GET /v1/route/<routeId>`
- Shows request count, last path, and server state. The server stops when the
  activity is destroyed.

The server is bound to loopback only. There is no authentication in the spike;
Phase 2 (`P2-08`) adds a per-install token before the app ships.

## Build and test

Requires JDK 17 and Android SDK 35. See `../documentation/DEVELOPMENT.md`.

```powershell
$env:JAVA_HOME = "$env:LOCALAPPDATA\wristnav-tools\jdk\jdk-17.0.21.1+2"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\wristnav-tools\android-sdk"
cd android
.\gradlew.bat :app:testDebugUnitTest
.\gradlew.bat :app:assembleDebug
```

Tests (verified 2026-12-09: 9 tests pass):

- `BridgeStateTest` — state/bookkeeping (4 tests).
- `BridgeServerHttpTest` — starts the real NanoHTTPD server on an ephemeral
  loopback port and hits every endpoint with `HttpURLConnection` (5 tests,
  including a malformed `since` cursor).

The verified debug APK is available at `../artifacts/wrist-navigator-debug.apk`
(git-ignored); package `dev.wristnav.app`, minSdk 26, targetSdk 35.

Manual check with the app running:

```powershell
curl.exe http://127.0.0.1:8765/v1/ping
curl.exe "http://127.0.0.1:8765/v1/state?since=0"
```

Install on a phone:

```powershell
adb install -r app\build\outputs\apk\debug\app-debug.apk
```

If `adb` is not on `PATH`, use
`%LOCALAPPDATA%\wristnav-tools\android-sdk\platform-tools\adb.exe`.

## Layout

```
app/src/main/java/dev/wristnav/app/
  MainActivity.kt          Compose status screen
  bridge/BridgeState.kt    Thread-safe in-memory protocol state
  bridge/BridgeServer.kt   NanoHTTPD routes
app/src/test/java/...      JVM unit + HTTP integration tests
```

The real modules (`data`, `domain`, `maps`, `routing`, `offline`,
`communication`) are introduced in Phase 2 after the bridge and canvas spikes
pass. Building the full navigation UI before the bridge is proven would be
wasted work.
