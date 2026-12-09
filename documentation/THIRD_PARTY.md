# Third-party software and data

Status: **Phase 1 inventory.** Licenses were checked against package metadata or
the upstream repository on 2026-12-09. This is an engineering inventory, not
legal advice; re-check before distributing a release.

## Shipped in the watch Mini Program

| Component | Version | License | Use |
|---|---|---|---|
| `@zeppos/zml` | 0.0.50 | Apache-2.0 | Side service / page messaging |
| `@zeppos/device-types` | 4.0.0 | ISC | Build-time device typing (dev dependency) |

## Shipped in the Android app

| Component | Version | License | Use |
|---|---|---|---|
| NanoHTTPD | 2.3.1 | BSD-3-Clause | Loopback bridge server |
| AndroidX / Jetpack Compose | via Compose BOM 2024.12.01 | Apache-2.0 | UI and lifecycle |
| Kotlin standard library | 2.0.21 | Apache-2.0 | Language/runtime |
| Android Gradle Plugin / Gradle | 8.7.3 / 8.9 | Apache-2.0 | Build only, not shipped |

## Planned for Phase 2 (not yet integrated)

| Component | License | Use |
|---|---|---|
| MapLibre Native Android | BSD-2-Clause | Interactive phone map |

## Development backend (not shipped)

| Component | License | Use |
|---|---|---|
| OSRM backend | BSD-2-Clause | Routing server |
| Photon | Apache-2.0 | Geocoding server |
| tileserver-gl | BSD-2-Clause | Vector/raster tile server |
| openstreetmap-tile-server | Apache-2.0 | Dev raster tile server |
| Nominatim | GPL-3.0 | **Public service only** — low-volume manual search; no code is linked or distributed |
| OpenStreetMap data | ODbL 1.0 | Map data; attribution required |
| Geofabrik extracts | ODbL 1.0 | Development extracts (Andorra) |

## Tooling (not shipped)

| Tool | License |
|---|---|
| Zeus CLI 1.10.3 (`@zeppos/zeus-cli`) | ISC |
| Node.js 22 | MIT-style |
| Temurin JDK 17 | GPLv2 + Classpath Exception |
| Android SDK 35 / build-tools | Android SDK terms |

## Attribution requirements

- Show **© OpenStreetMap contributors** wherever OSM-derived map data or tiles
  are displayed, on the phone and on the watch map.
- Do not bulk-download or prefetch from `tile.openstreetmap.org`.
- Nominatim is used only as a low-volume, user-triggered fallback with a valid
  User-Agent and attribution; it is not an autocomplete backend.

## Copyleft position

At Phase 1 no GPL/AGPL code is linked into the Android or watch app. BRouter
(GPL) is **not** adopted; going that route for offline routing would require an
explicit license decision before it is added. Nominatim's GPL code runs only as
a separate development service and is not distributed with the app.
