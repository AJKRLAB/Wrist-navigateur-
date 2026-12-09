/**
 * Wrist Navigator — map bundle builder (pure functions, no network/UI).
 *
 * Turns raw OSM / OSRM output plus the current phone location into the compact
 * "bundle" the watch renders: real street polylines around the user, the route,
 * the destination, the live location and the navigation panel numbers.
 *
 * Coordinates are [lat, lon] in degrees (WGS-84) everywhere in the bundle.
 * OSRM GeoJSON is [lon, lat] and is converted at the boundary.
 *
 * The Android app mirrors these algorithms in Kotlin (Geo.kt / BundleBuilder.kt);
 * this module is the reference implementation exercised by the tests and by the
 * Node bridge simulator.
 */

import {
  cumulativeDistances,
  projectToRoute,
  progressAt,
} from '../geo/geo.mjs';

export const BUNDLE_VERSION = 1;

// Highway classes we actually draw. Ordered roughly by visual importance.
const ROAD_CLASSES = new Set([
  'motorway', 'trunk', 'primary', 'secondary', 'tertiary',
  'unclassified', 'residential', 'living_street', 'pedestrian',
  'footway', 'path', 'service', 'track',
]);

// --- Polyline helpers -------------------------------------------------------

/** Perpendicular distance (degrees^2 -> we compare squared; scaled later). */
function pointSegmentDistanceMeters(p, a, b) {
  // Local equirectangular around p; good enough for a few hundred metres.
  const mPerDegLat = 111320;
  const mPerDegLon = 111320 * Math.cos((p[0] * Math.PI) / 180);
  const ax = (a[1] - p[1]) * mPerDegLon;
  const ay = (a[0] - p[0]) * mPerDegLat;
  const bx = (b[1] - p[1]) * mPerDegLon;
  const by = (b[0] - p[0]) * mPerDegLat;
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq === 0 ? 0 : -(ax * dx + ay * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const px = ax + t * dx;
  const py = ay + t * dy;
  return Math.hypot(px, py);
}

/**
 * Douglas–Peucker simplification for a [lat,lon] polyline.
 * toleranceM is in metres. Always keeps first and last point.
 */
export function simplifyPolyline(points, toleranceM = 6) {
  if (!Array.isArray(points) || points.length <= 2) return points ? points.slice() : [];
  const keep = new Array(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop();
    let maxDist = -1;
    let index = -1;
    for (let i = start + 1; i < end; i += 1) {
      const d = pointSegmentDistanceMeters(points[i], points[start], points[end]);
      if (d > maxDist) {
        maxDist = d;
        index = i;
      }
    }
    if (index !== -1 && maxDist > toleranceM) {
      keep[index] = true;
      stack.push([start, index], [index, end]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** Uniformly decimate a polyline to at most maxPoints, keeping the ends. */
export function decimatePolyline(points, maxPoints = 200) {
  if (!Array.isArray(points) || points.length <= maxPoints) return points.slice();
  const out = [];
  const step = (points.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i += 1) {
    out.push(points[Math.round(i * step)]);
  }
  return out;
}

// --- OSM XML parsing --------------------------------------------------------

/** Decode the handful of XML entities OSM uses in tags/values. */
function decodeXml(text) {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

/**
 * Parse an OSM API 0.6 "map" XML document into { nodes, ways }.
 * nodes: Map<id, [lat,lon]>
 * ways:  [{ id, tags: {k:v}, refs: [ids] }]
 * A regex parser is sufficient: the OSM cgimap output is machine-generated and
 * consistent, and this runs off the UI thread on the phone / in tests.
 */
export function parseOsmXml(xml) {
  const nodes = new Map();
  const ways = [];

  const nodeRe = /<node\b[^>]*\bid="(-?\d+)"[^>]*\blat="(-?\d+\.?\d*)"[^>]*\blon="(-?\d+\.?\d*)"[^>]*>/g;
  let m;
  while ((m = nodeRe.exec(xml)) !== null) {
    nodes.set(m[1], [parseFloat(m[2]), parseFloat(m[3])]);
  }

  const wayRe = /<way\b[^>]*\bid="(-?\d+)"[^>]*>([\s\S]*?)<\/way>/g;
  while ((m = wayRe.exec(xml)) !== null) {
    const id = m[1];
    const inner = m[2];
    const refs = [];
    const refRe = /<nd\b[^>]*\bref="(-?\d+)"\s*\/?>/g;
    let r;
    while ((r = refRe.exec(inner)) !== null) refs.push(r[1]);
    const tags = {};
    const tagRe = /<tag\b[^>]*\bk="([^"]*)"[^>]*\bv="([^"]*)"/g;
    let t;
    while ((t = tagRe.exec(inner)) !== null) tags[decodeXml(t[1])] = decodeXml(t[2]);
    ways.push({ id, tags, refs });
  }
  return { nodes, ways };
}

/** Extract drawable street polylines ([lat,lon] arrays) within a bounding box. */
export function extractStreets(osm, { toleranceM = 6, maxPointsPerWay = 60, bbox = null } = {}) {
  const { nodes, ways } = osm;
  const streets = [];
  for (const way of ways) {
    const highway = way.tags.highway;
    if (!highway || !ROAD_CLASSES.has(highway)) continue;
    const points = [];
    for (const ref of way.refs) {
      const latlon = nodes.get(ref);
      if (!latlon) continue;
      if (bbox) {
        const [lat, lon] = latlon;
        if (lat < bbox[0] || lat > bbox[2] || lon < bbox[1] || lon > bbox[3]) continue;
      }
      points.push(latlon);
    }
    if (points.length < 2) continue;
    const simplified = decimatePolyline(simplifyPolyline(points, toleranceM), maxPointsPerWay);
    if (simplified.length < 2) continue;
    streets.push({ major: isMajor(highway), points: simplified });
  }
  return streets;
}

function isMajor(highway) {
  return ['motorway', 'trunk', 'primary', 'secondary', 'tertiary'].includes(highway);
}

/**
 * Cap the number of street polylines for watch rendering. Keeps every major road
 * inside the cap, then fills with the segments nearest to `center` [lat,lon].
 * Rendering ~300-450 segments is the measured-safe canvas budget.
 */
export function capStreets(streets, center, maxStreets = 420) {
  if (streets.length <= maxStreets) return streets;
  const dist = (pts) => {
    // distance from center to the polyline's first point (metres, approx)
    const p = pts[0];
    const dLat = (p[0] - center[0]) * 111320;
    const dLon = (p[1] - center[1]) * 111320 * Math.cos((center[0] * Math.PI) / 180);
    return Math.hypot(dLat, dLon);
  };
  const ranked = streets
    .map((s) => ({ s, major: s.major ? 0 : 1, d: dist(s.points) }))
    .sort((a, b) => a.major - b.major || a.d - b.d);
  return ranked.slice(0, maxStreets).map((x) => x.s);
}

// --- OSRM route conversion --------------------------------------------------

/**
 * Convert an OSRM route (route object from /route/v1) into a protocol route.
 * OSRM geometry is [lon,lat]; protocol geometry is [lat,lon].
 */
export function routeFromOsrm(osrmRoute, { destination, profile = 'foot', maxPoints = 240 } = {}) {
  const coords = osrmRoute.geometry.coordinates.map(([lon, lat]) => [lat, lon]);
  const geometry = decimatePolyline(coords, maxPoints);
  const cumulative = cumulativeDistances(geometry);

  const rawSteps = (osrmRoute.legs && osrmRoute.legs[0] && osrmRoute.legs[0].steps) || [];
  const steps = rawSteps.map((step, index) => {
    const loc = step.maneuver && step.maneuver.location
      ? [step.maneuver.location[1], step.maneuver.location[0]]
      : geometry[0];
    return {
      index,
      type: mapOsrmType(step.maneuver && step.maneuver.type),
      modifier: mapOsrmModifier(step.maneuver && step.maneuver.modifier),
      instruction: instructionFor(step),
      distance: Math.max(0, Math.round(step.distance || 0)),
      duration: Math.max(0, Math.round(step.duration || 0)),
      geometryIndex: nearestVertexIndex(geometry, loc),
      location: loc,
    };
  });

  return {
    routeId: `route_${Date.now().toString(36)}`,
    profile,
    destination: {
      name: (destination && destination.name) || 'Destination',
      address: (destination && destination.address) || '',
      lat: destination && destination.lat != null ? destination.lat : geometry[geometry.length - 1][0],
      lon: destination && destination.lon != null ? destination.lon : geometry[geometry.length - 1][1],
    },
    distance: Math.max(0, Math.round(osrmRoute.distance || 0)),
    duration: Math.max(0, Math.round(osrmRoute.duration || 0)),
    geometry,
    steps: steps.length ? steps : [
      {
        index: 0, type: 'arrive', modifier: 'none',
        instruction: 'Arrive at destination',
        distance: Math.max(0, Math.round(osrmRoute.distance || 0)),
        duration: Math.max(0, Math.round(osrmRoute.duration || 0)),
        geometryIndex: Math.max(0, geometry.length - 1),
        location: geometry[geometry.length - 1],
      },
    ],
    createdAt: Date.now(),
    cumulative,
  };
}

function nearestVertexIndex(geometry, [lat, lon]) {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < geometry.length; i += 1) {
    const dLat = geometry[i][0] - lat;
    const dLon = geometry[i][1] - lon;
    const d = dLat * dLat + dLon * dLon;
    if (d < bestD) (bestD = d), (best = i);
  }
  return best;
}

function mapOsrmType(type) {
  const map = {
    depart: 'depart', arrive: 'arrive', turn: 'turn', merge: 'merge',
    'on ramp': 'merge', 'off ramp': 'fork', fork: 'fork', 'end of road': 'end_of_road',
    continue: 'continue', roundabout: 'roundabout', rotary: 'roundabout',
    'roundabout turn': 'roundabout', 'new name': 'continue', 'use lane': 'continue',
  };
  return map[type] || 'continue';
}

function mapOsrmModifier(modifier) {
  const map = {
    left: 'left', 'slight left': 'slight_left', 'sharp left': 'sharp_left',
    right: 'right', 'slight right': 'slight_right', 'sharp right': 'sharp_right',
    straight: 'straight', uturn: 'uturn', 'uturn left': 'uturn', 'uturn right': 'uturn',
  };
  return map[modifier] || 'none';
}

function instructionFor(step) {
  const m = step.maneuver || {};
  const type = mapOsrmType(m.type);
  const modifier = m.modifier || '';
  const road = step.name ? ` onto ${step.name}` : '';
  if (type === 'depart') return step.name ? `Start on ${step.name}` : 'Start';
  if (type === 'arrive') return 'Arrive at destination';
  if (type === 'roundabout') return `Take the roundabout${road}`;
  const verb = {
    left: 'Turn left', 'slight left': 'Slight left', 'sharp left': 'Sharp left',
    right: 'Turn right', 'slight right': 'Slight right', 'sharp right': 'Sharp right',
    straight: 'Continue straight', uturn: 'Make a U-turn',
  }[modifier];
  return `${verb || 'Continue'}${road}`;
}

// --- Navigation panel --------------------------------------------------------

/**
 * Compute the live navigation panel from the route + current location.
 * Returns null when there is no usable route.
 */
export function computeNav(route, location, { state = 'navigating' } = {}) {
  if (!route || !location || !Array.isArray(route.geometry) || route.geometry.length < 2) {
    return null;
  }
  const cumulative = route.cumulative || cumulativeDistances(route.geometry);
  const projection = projectToRoute([location.lat, location.lon], route.geometry, cumulative);
  const progress = progressAt({ ...route, geometry: route.geometry }, projection.distanceAlong);
  const total = cumulative[cumulative.length - 1];
  const remainingDuration = total > 0 ? (route.duration * progress.remainingDistance) / total : 0;
  return {
    state,
    stepIndex: progress.stepIndex,
    nextStep: progress.step,
    distanceToNext: Math.round(progress.distanceToNext),
    remainingDistance: Math.round(progress.remainingDistance),
    remainingDuration: Math.round(remainingDuration),
    etaEpochMs: Date.now() + Math.round(remainingDuration * 1000),
    offRoute: projection.distanceFromRoute > 40,
    distanceFromRoute: Math.round(projection.distanceFromRoute),
    location,
  };
}

// --- Bundle assembly ---------------------------------------------------------

/**
 * Build the full watch bundle. Streets may be an array of {major, points} or
 * [ [lat,lon], ... ] polylines (both accepted).
 */
export function buildBundle({ route, streets = [], location, nav = null, bbox = null }) {
  const normalizedStreets = streets.map((s) =>
    Array.isArray(s) ? { major: false, points: s } : { major: !!s.major, points: s.points },
  );
  return {
    v: BUNDLE_VERSION,
    type: 'bundle',
    ts: Date.now(),
    route,
    streets: normalizedStreets,
    location,
    nav: nav || (route && location ? computeNav(route, location) : null),
    bbox: bbox || bboxForRoute(route, location),
  };
}

/** Smallest bbox [minLat,minLon,maxLat,maxLon] covering route + location. */
export function bboxForRoute(route, location) {
  let minLat = 90, minLon = 180, maxLat = -90, maxLon = -180;
  const add = (lat, lon) => {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
  };
  if (route && Array.isArray(route.geometry)) for (const [la, lo] of route.geometry) add(la, lo);
  if (location) add(location.lat, location.lon);
  if (minLat > maxLat) return null;
  return [minLat, minLon, maxLat, maxLon];
}
