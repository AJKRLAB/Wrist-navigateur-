# Backend dev stack

Small, self-hosted OSM stack for development. Default region: **Andorra**
(~1 MB extract, fast imports). It gives the app real routing, real geocoding,
and real map tiles without using public OSM services in bulk.

> Docker is **not installed** on the current development machine, so this stack
> is **NOT TESTED** yet. It is written from the official image documentation.

## What runs

| Service | Port | Purpose | Image |
|---|---|---|---|
| `osrm-foot` | 5001 | Walking routes | `osrm/osrm-backend:v5.25.0` |
| `osrm-bike` | 5002 | Cycling routes | same |
| `osrm-car` | 5003 | Driving routes | same |
| `photon` | 2322 | Autocomplete / geocoding | `rtuszik/photon-docker:2.5.0` (unofficial) |
| `tiles` | 8080 | Raster map tiles for MapLibre | `overv/openstreetmap-tile-server:2.3.0` |

All data stays on the machine. OSM data is © OpenStreetMap contributors and is
available under the ODbL 1.0; the app must show the attribution.

## 1. Prepare OSRM datasets

```powershell
cd backend
.\scripts\prepare-osrm.ps1
```

This downloads `andorra-latest.osm.pbf` from Geofabrik and runs
`osrm-extract` / `osrm-partition` / `osrm-customize` for foot, bike, and car.
Requires Docker Desktop and a few GB of free disk.

## 2. Start routing and geocoding

```powershell
docker compose up -d osrm-foot osrm-bike osrm-car photon
```

Photon downloads the Andorra index on first start; watch the logs:

```powershell
docker compose logs -f photon
```

Smoke tests:

```powershell
curl.exe "http://localhost:5001/route/v1/foot/1.5218,42.5078;1.5330,42.5100?overview=full&steps=true"
curl.exe "http://localhost:2322/api?q=Andorra%20la%20Vella&limit=3"
```

## 3. Build and start the tile server

The first import is a one-time step and needs internet:

```powershell
docker compose --profile tools run --rm tiles-import
docker compose up -d tiles
```

Tiles are then at:

```
http://localhost:8080/tile/{z}/{x}/{y}.png
```

`backend/styles/osm-raster.json` is a MapLibre style for this server. Replace
`localhost` with the address the phone can reach:

- Android emulator: `10.0.2.2`
- Physical phone on the same Wi-Fi: the PC's LAN IPv4 address (for example
  `192.168.1.20`), with the Windows firewall allowing ports 8080/5001-5003/2322.

`localhost` on the phone means the phone itself, not the PC.

## Why not use public services?

- `tile.openstreetmap.org` forbids bulk download/prefetch; offline maps and
  prefetching must use a self-hosted or explicitly authorized tile source.
- Public Nominatim allows only low-volume, user-triggered search (max 1 req/s,
  valid User-Agent, attribution) and is not an autocomplete backend.
- Public OSRM demo servers are not a production service. Self-host OSRM (or
  another engine) for real use.

The app therefore takes configurable base URLs and defaults to a local/dev
endpoint. No paid API is required.

## Stop and clean up

```powershell
docker compose down
```

To reclaim disk space, delete `backend/data/` and the `tiles-db` / `tiles-cache`
volumes (`docker volume rm wrist-nav-dev_tiles-db wrist-nav-dev_tiles-cache`).
