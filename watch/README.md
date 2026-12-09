# Watch app (Zepp OS)

Zepp OS Mini Program for the **Amazfit Active 2** (API_LEVEL 4.2), built with
the Zeus CLI and ZML.

> Phase 1 spike. It can display a bridge status, navigate to a placeholder
> navigation page, and run a canvas render benchmark. It does **not** yet show a
> real route — that is Phase 3.

## Build

```powershell
cd watch
npm install
npx zeus build
```

The build package is written to `watch/dist/*.zab`. `npx zeus preview` requires
a Zepp developer account; the watch must be paired and Developer Mode enabled
(Zepp app → Profile → Settings → About → tap the Zepp icon 7 times).

## Pages

| Page | Purpose |
|---|---|
| `page/index/index.page.js` | Status, bridge ping, links to the other pages |
| `page/nav/nav.page.js` | Navigation shell; explicitly says no route is received |
| `page/spike/spike.page.js` | CANVAS benchmark: 300 synthetic street segments + route, 10 Hz redraw |

The render page reports measured fps and draw time on the watch. Those numbers
are only valid on the real device; an emulator result is not proof.

## Bridge test

The side service (`app-side/index.js`) fetches the Android app:

```
GET http://127.0.0.1:8765/v1/ping
```

It returns the result to the watch over ZML. The Android app must be open with
its Phase 1 bridge screen visible. A red "Phone bridge offline" is a real
failure; check the Zepp app's developer log screen for the side service error.

## Configuration and limits

- `app.json` targets `active-2` with base device source `8913159`. The Premium
  variant's source may be missing from Zeus tooling; re-check with the current
  CLI before release.
- `appId: 1030001` is a local placeholder. Replace it with the app ID assigned
  in the Zepp developer console before publishing.
- Permissions declared: `device:os.geolocation`, `device:os.local_storage`.
  The spike does not start GPS yet; the permission is reserved for Phase 3.
- The page calls `setPageBrightTime` for 10 minutes. Navigation needs the
  screen on because the system exits the Mini Program ~10 s after screen-off.
- `@zeppos/zml` is pinned to `^0.0.50`; check the API notes in
  `node_modules/@zeppos/zml/docs/api.md` when upgrading.
