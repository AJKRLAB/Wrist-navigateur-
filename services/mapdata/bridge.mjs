/**
 * Wrist Navigator — phone-side bridge (reference implementation).
 *
 * This is the *same* HTTP protocol the Android app exposes on 127.0.0.1:8765, so
 * the watch side service and the watch UI can be developed and proven without a
 * physical phone in the loop. It runs the identical real-data pipeline
 * (Nominatim → OSRM → OSM streets) and assembles the same bundle the Kotlin app
 * assembles.
 *
 * Endpoints
 *   GET  /v1/ping            liveness + protocol version
 *   GET  /v1/bundle          { ok, bundle } — everything the watch renders
 *   GET  /v1/state?since=<n> { seq, messages:[nav_state...] } — live panel deltas
 *   POST /v1/destination     { query? , lat?, lon? , profile? } -> calculates route
 *   POST /v1/location        { lat, lon, accuracy?, ts?, source? } -> sets live fix
 *
 * Dependency injection (integrations, mapbuild) keeps unit tests offline.
 */

import http from 'node:http';
import * as realIntegrations from './integrations.mjs';
import * as realMapbuild from '../../shared/map/mapbuild.mjs';

const PROTOCOL_VERSION = 1;

export function createBridge({ integrations = realIntegrations, mapbuild = realMapbuild } = {}) {
  const state = {
    route: null,
    streets: [],
    location: null,
    destination: null,
    profile: 'foot',
    navSeq: 0,
    navJson: { state: 'idle', seq: 0 },
    lastError: null,
    streetCenter: null,
  };

  /** Download real streets around a point (the watch follow view). */
  async function fetchStreets(lat, lon) {
    const view = integrations.localBbox(lat, lon, 0.004);
    const xml = await integrations.streetData(view);
    const osm = mapbuild.parseOsmXml(xml);
    state.streets = mapbuild.capStreets(
      mapbuild.extractStreets(osm, { toleranceM: 5, bbox: view }),
      [lat, lon],
      420,
    );
    state.streetCenter = { lat, lon };
    return view;
  }

  /** Refetch the street window only when the user has moved far enough. */
  async function maybeRefreshStreets(maxMoveM = 200) {
    if (!state.route || !state.location) return;
    const c = state.streetCenter;
    if (c) {
      const dLat = (state.location.lat - c.lat) * 111320;
      const dLon = (state.location.lon - c.lon) * 111320 * Math.cos((c.lat * Math.PI) / 180);
      if (Math.hypot(dLat, dLon) < maxMoveM) return;
    }
    try {
      await fetchStreets(state.location.lat, state.location.lon);
    } catch (e) {
      state.lastError = String(e && e.message ? e.message : e);
    }
  }

  function setLocation(loc) {
    state.location = {
      lat: loc.lat,
      lon: loc.lon,
      accuracy: loc.accuracy != null ? loc.accuracy : 12,
      ts: loc.ts != null ? loc.ts : Date.now(),
      source: loc.source || 'phone',
    };
    refreshNav();
  }

  function refreshNav() {
    if (!state.route || !state.location) return;
    const nav = mapbuild.computeNav(state.route, state.location);
    state.navSeq += 1;
    state.navJson = {
      state: nav && nav.remainingDistance <= 15 ? 'arrived' : 'navigating',
      seq: state.navSeq,
      routeId: state.route.routeId,
      stepIndex: nav.stepIndex,
      nextStep: nav.nextStep,
      distanceToNext: nav.distanceToNext,
      remainingDistance: nav.remainingDistance,
      remainingDuration: nav.remainingDuration,
      etaEpochMs: nav.etaEpochMs,
      offRoute: nav.offRoute,
      location: state.location,
    };
  }

  function buildBundle() {
    return mapbuild.buildBundle({
      route: state.route,
      streets: state.streets,
      location: state.location,
    });
  }

  /**
   * Resolve a destination (query or coordinate), calculate a real route from the
   * current location, then download real street geometry around it.
   */
  async function setDestination({ query, lat, lon, profile } = {}) {
    if (profile) state.profile = profile;
    if (!state.location) {
      // Default start: Marrakech medina (caller normally sets a real GPS fix first).
      state.location = { lat: 31.6295, lon: -7.9811, accuracy: 10, ts: Date.now(), source: 'phone' };
    }
    let dest = null;
    if (lat != null && lon != null) {
      dest = { name: query || `${lat.toFixed(4)}, ${lon.toFixed(4)}`, address: query || '', lat, lon };
    } else if (query) {
      const results = await integrations.geocode(query, { limit: 1 });
      if (!results.length) throw new Error(`no geocoding result for "${query}"`);
      dest = results[0];
    } else {
      throw new Error('a query or lat/lon is required');
    }

    state.destination = dest;
    const osrmRoute = await integrations.route(
      [state.location.lat, state.location.lon],
      [dest.lat, dest.lon],
      { profile: state.profile },
    );
    const route = mapbuild.routeFromOsrm(osrmRoute, {
      destination: dest,
      profile: state.profile,
    });
    state.route = route;

    // Real streets around the current location as the watch map backdrop.
    const view = await fetchStreets(state.location.lat, state.location.lon);

    refreshNav();
    state.lastError = null;
    return { route: state.route, streetCount: state.streets.length, view };
  }

  function handle(req, res) {
    const url = new URL(req.url, `http://127.0.0.1`);
    const send = (status, obj) => {
      const body = JSON.stringify(obj);
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-WN-Protocol': String(PROTOCOL_VERSION),
      });
      res.end(body);
    };
    const readBody = () =>
      new Promise((resolve) => {
        let data = '';
        req.on('data', (c) => (data += c));
        req.on('end', () => {
          try { resolve(data ? JSON.parse(data) : {}); } catch { resolve({}); }
        });
      });

    (async () => {
      try {
        if (req.method === 'GET' && url.pathname === '/v1/ping') {
          return send(200, { ok: true, version: PROTOCOL_VERSION, service: 'wrist-navigator-bridgesim', time: Date.now() });
        }
        if (req.method === 'GET' && url.pathname === '/v1/bundle') {
          return send(200, { ok: true, bundle: buildBundle() });
        }
        if (req.method === 'GET' && url.pathname === '/v1/state') {
          const since = parseInt(url.searchParams.get('since') || '0', 10) || 0;
          const messages = [];
          if (state.navSeq > since) {
            messages.push({
              v: PROTOCOL_VERSION, type: 'nav_state',
              id: `state_${state.navSeq}_${Date.now()}`, ts: Date.now(),
              seq: state.navSeq, payload: state.navJson,
            });
          }
          return send(200, { seq: state.navSeq, messages });
        }
        if (req.method === 'POST' && url.pathname === '/v1/location') {
          const body = await readBody();
          if (body.lat == null || body.lon == null) return send(400, { ok: false, error: 'bad_request', message: 'lat and lon required' });
          setLocation(body);
          await maybeRefreshStreets();
          return send(200, { ok: true, nav: state.navJson });
        }
        if (req.method === 'POST' && url.pathname === '/v1/destination') {
          const body = await readBody();
          const result = await setDestination(body);
          return send(200, { ok: true, routeId: result.route.routeId, distance: result.route.distance, duration: result.route.duration, streetCount: result.streetCount });
        }
        return send(404, { ok: false, error: 'not_found', message: 'unknown endpoint' });
      } catch (err) {
        state.lastError = String(err && err.message ? err.message : err);
        return send(502, { ok: false, error: 'upstream', message: state.lastError });
      }
    })();
  }

  const server = http.createServer(handle);

  return {
    server,
    state,
    setLocation,
    setDestination,
    buildBundle,
    listen(port = 8765, host = '127.0.0.1') {
      return new Promise((resolve) => server.listen(port, host, () => resolve(server.address().port)));
    },
    close() {
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
}
