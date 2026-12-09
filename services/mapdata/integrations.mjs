/**
 * Real data-source clients for the Wrist Navigator bundle pipeline.
 *
 * - Geocoding: Nominatim (public OSM geocoder; low-volume, user-triggered).
 * - Routing:   OSRM (public demo server; foot/bike/car profiles).
 * - Streets:   OSM main API 0.6 map endpoint (small bbox around the route).
 *
 * These are the free, open services the MVP uses. Each client sets a descriptive
 * User-Agent (required by Nominatim/OSM policy) and a timeout, and returns plain
 * data (no protocol knowledge). Import is side-effect free so tests can inject
 * fixtures instead.
 */

const DEFAULT_UA = 'WristNavigator/0.1 (dev MVP; contact: dev@wristnavigator.local)';

// Morocco-only for this MVP: geocoding is restricted to the country and
// destinations outside these bounds are rejected.
export const MOROCCO_BBOX = { minLat: 27.0, maxLat: 36.0, minLon: -13.5, maxLon: -0.9 };

export function inMorocco(lat, lon) {
  return lat >= MOROCCO_BBOX.minLat && lat <= MOROCCO_BBOX.maxLat &&
    lon >= MOROCCO_BBOX.minLon && lon <= MOROCCO_BBOX.maxLon;
}

export class HttpError extends Error {
  constructor(url, status, body) {
    super(`HTTP ${status} for ${url}`);
    this.url = url;
    this.status = status;
    this.body = body;
  }
}

async function fetchText(url, { method = 'GET', headers = {}, body, timeoutMs = 15000, ua = DEFAULT_UA } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method,
      headers: { 'User-Agent': ua, Accept: '*/*', ...headers },
      body,
      signal: controller.signal,
    });
    const text = await res.text();
    if (!res.ok) throw new HttpError(url, res.status, text.slice(0, 300));
    return text;
  } finally {
    clearTimeout(timer);
  }
}

/** Geocode a free-text query, restricted to Morocco. Returns [{name, address, lat, lon}]. */
export async function geocode(query, { limit = 5, language = 'en', ua = DEFAULT_UA } = {}) {
  const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=jsonv2&limit=${limit}&addressdetails=1&countrycodes=ma&accept-language=${language}`;
  const json = JSON.parse(await fetchText(url, { headers: { Accept: 'application/json' }, ua }));
  return json
    .map((item) => ({
      name: (item.display_name || '').split(',')[0] || item.display_name,
      address: item.display_name || '',
      lat: parseFloat(item.lat),
      lon: parseFloat(item.lon),
    }))
    .filter((r) => inMorocco(r.lat, r.lon));
}

/** Reverse geocode a coordinate to a short place name (best effort, Morocco). */
export async function reverseGeocode(lat, lon, { ua = DEFAULT_UA } = {}) {
  const url = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=jsonv2&countrycodes=ma`;
  const json = JSON.parse(await fetchText(url, { headers: { Accept: 'application/json' }, ua }));
  const a = json.address || {};
  return a.road || a.suburb || a.neighbourhood || a.city || json.display_name || 'Current location';
}

/** Get an OSRM route between two [lat,lon] points. Returns the OSRM route object. */
export async function route(origin, destination, { profile = 'foot', ua = DEFAULT_UA, base = 'https://router.project-osrm.org' } = {}) {
  const coords = `${origin[1]},${origin[0]};${destination[1]},${destination[0]}`;
  const url = `${base}/route/v1/${profile}/${coords}?overview=full&geometries=geojson&steps=true&alternatives=false`;
  const json = JSON.parse(await fetchText(url, { headers: { Accept: 'application/json' }, ua }));
  if (json.code !== 'Ok' || !json.routes || !json.routes.length) {
    throw new Error(`OSRM returned ${json.code || 'no route'}`);
  }
  return json.routes[0];
}

/**
 * Download real street geometry for a bbox [minLat,minLon,maxLat,maxLon] from
 * the OSM main API. Returns the raw XML string. Keep the bbox small (< 0.25 deg^2)
 * to respect the OSM API usage policy.
 */
export async function streetData(bbox, { ua = DEFAULT_UA } = {}) {
  const [minLat, minLon, maxLat, maxLon] = bbox;
  const url = `https://api.openstreetmap.org/api/0.6/map?bbox=${minLon},${minLat},${maxLon},${maxLat}`;
  return fetchText(url, { headers: { Accept: 'application/xml' }, timeoutMs: 25000, ua });
}

/**
 * A small bbox centred on a point, ~spanDeg degrees each side. This is the
 * watch "follow view": a window of real streets around the current location.
 * Keep it small — the OSM map API rejects dense areas above 50k nodes.
 */
export function localBbox(lat, lon, spanDeg = 0.004) {
  return [lat - spanDeg, lon - spanDeg, lat + spanDeg, lon + spanDeg];
}

/** Expand a route/track into a padded bbox, capped to a max span (OSM API limit). */
export function viewBbox(points, { pad = 0.0025, maxSpan = 0.03 } = {}) {
  let minLat = 90, minLon = 180, maxLat = -90, maxLon = -180;
  for (const [lat, lon] of points) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
  }
  // Keep the centre fixed and clamp span for compliance.
  const cLat = (minLat + maxLat) / 2;
  const cLon = (minLon + maxLon) / 2;
  const halfLat = Math.min((maxLat - minLat) / 2 + pad, maxSpan / 2);
  const halfLon = Math.min((maxLon - minLon) / 2 + pad, maxSpan / 2);
  return [cLat - halfLat, cLon - halfLon, cLat + halfLat, cLon + halfLon];
}
