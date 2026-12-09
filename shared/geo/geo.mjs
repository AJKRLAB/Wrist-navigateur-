/**
 * Geo helpers for Wrist Navigator. Pure functions, no platform APIs.
 * Coordinates are [lat, lon] in degrees (WGS-84).
 */

export const EARTH_RADIUS_M = 6371008.8;

const toRad = (deg) => (deg * Math.PI) / 180;
const toDeg = (rad) => (rad * 180) / Math.PI;

export function haversine(a, b) {
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function bearing(a, b) {
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const dLon = toRad(b[1] - a[1]);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

export function normalizeHeading(deg) {
  if (!Number.isFinite(deg)) return 0;
  return ((deg % 360) + 360) % 360;
}

/** Cumulative distance in metres at each vertex. */
export function cumulativeDistances(points) {
  if (!Array.isArray(points) || points.length === 0) return [];
  const out = new Array(points.length).fill(0);
  for (let i = 1; i < points.length; i += 1) {
    out[i] = out[i - 1] + haversine(points[i - 1], points[i]);
  }
  return out;
}

/** Metres per degree at a latitude (approximation, fine for navigation deltas). */
function metresPerDegree(lat) {
  const mPerDegLat = 111132.92 - 559.82 * Math.cos(2 * toRad(lat)) + 1.175 * Math.cos(4 * toRad(lat));
  const mPerDegLon = 111412.84 * Math.cos(toRad(lat)) - 93.5 * Math.cos(3 * toRad(lat));
  return { lat: mPerDegLat, lon: mPerDegLon };
}

/**
 * Project point onto segment a-b in a local metric plane.
 * Returns { point, t, distance } where t is 0..1 along the segment and
 * distance is the distance from the point to the segment in metres.
 */
export function projectOnSegment(point, a, b) {
  const scale = metresPerDegree(point[0]);
  const ax = (a[1] - point[1]) * scale.lon;
  const ay = (a[0] - point[0]) * scale.lat;
  const bx = (b[1] - point[1]) * scale.lon;
  const by = (b[0] - point[0]) * scale.lat;
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq === 0 ? 0 : -(ax * dx + ay * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const px = ax + t * dx;
  const py = ay + t * dy;
  return {
    t,
    distance: Math.hypot(px, py),
    point: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])],
  };
}

/**
 * Project a location onto a route polyline.
 * Returns { distanceAlong, distanceFromRoute, segmentIndex, snapped }.
 * distanceAlong uses the provided cumulative array (metres at each vertex).
 */
export function projectToRoute(location, geometry, cumulative = cumulativeDistances(geometry)) {
  if (!location || !Array.isArray(geometry) || geometry.length < 2) {
    return { distanceAlong: 0, distanceFromRoute: Infinity, segmentIndex: 0, snapped: location };
  }
  let best = { distance: Infinity, segmentIndex: 0, t: 0, point: location };
  for (let i = 0; i < geometry.length - 1; i += 1) {
    const projection = projectOnSegment(location, geometry[i], geometry[i + 1]);
    if (projection.distance < best.distance) {
      best = { ...projection, segmentIndex: i };
    }
  }
  const segmentLength = cumulative[best.segmentIndex + 1] - cumulative[best.segmentIndex];
  return {
    distanceAlong: cumulative[best.segmentIndex] + best.t * segmentLength,
    distanceFromRoute: best.distance,
    segmentIndex: best.segmentIndex,
    snapped: best.point,
  };
}

/** Distance along the route (metres) at the start of each step. */
export function stepDistances(route, cumulative = cumulativeDistances(route.geometry)) {
  return route.steps.map((step) => {
    const index = Math.max(0, Math.min(cumulative.length - 1, step.geometryIndex));
    return cumulative[index];
  });
}

/**
 * The active step is the last maneuver at or before distanceAlong.
 * Returns { step, index, distanceToNext, remainingDistance, remainingDuration }.
 */
export function progressAt(route, distanceAlong) {
  const cumulative = cumulativeDistances(route.geometry);
  const total = cumulative[cumulative.length - 1];
  const clamped = Math.max(0, Math.min(total, distanceAlong));
  const starts = stepDistances(route, cumulative);
  let index = 0;
  for (let i = 0; i < starts.length; i += 1) {
    if (starts[i] <= clamped + 0.5) index = i;
    else break;
  }
  const nextStart = index + 1 < starts.length ? starts[index + 1] : total;
  const remainingDistance = Math.max(0, total - clamped);
  const remainingDuration =
    total > 0 ? (route.duration * remainingDistance) / total : 0;
  return {
    step: route.steps[index],
    stepIndex: index,
    distanceToNext: Math.max(0, nextStart - clamped),
    remainingDistance,
    remainingDuration,
  };
}

/** Format metres as "120 m" / "1.2 km" (metric only for now). */
export function formatDistance(metres) {
  if (!Number.isFinite(metres) || metres < 0) return '--';
  if (metres < 1000) return `${Math.round(metres / 10) * 10} m`;
  return `${(metres / 1000).toFixed(metres < 10000 ? 1 : 0)} km`;
}

/** Format seconds as "8 min" / "1 h 05". */
export function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '--';
  const totalMinutes = Math.max(1, Math.round(seconds / 60));
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours} h ${String(minutes).padStart(2, '0')}`;
}

export function turnText(step) {
  if (!step) return '';
  const type = step.type || 'unknown';
  const modifier = step.modifier || 'none';
  if (type === 'arrive') return 'Arrive at destination';
  if (type === 'depart') return 'Start';
  if (type === 'roundabout') return 'Take the roundabout';
  if (type === 'off_route') return 'Off route';
  const map = {
    left: 'Turn left',
    slight_left: 'Slight left',
    sharp_left: 'Sharp left',
    right: 'Turn right',
    slight_right: 'Slight right',
    sharp_right: 'Sharp right',
    straight: 'Continue straight',
    uturn: 'Make a U-turn',
    none: 'Continue',
  };
  if (map[modifier]) return map[modifier];
  if (type === 'continue') return 'Continue straight';
  return 'Continue';
}

/**
 * Off-route state machine: requires N consecutive fixes beyond the threshold,
 * with accuracy considered, to avoid GPS-drift reroutes.
 */
export class OffRouteDetector {
  constructor({ thresholdM = 40, consecutive = 3, minAccuracy = 30, maxAccuracy = 50 } = {}) {
    this.thresholdM = thresholdM;
    this.consecutive = consecutive;
    this.minAccuracy = minAccuracy;
    this.maxAccuracy = maxAccuracy;
    this.hits = 0;
    this.offRoute = false;
  }

  update({ distanceFromRoute, accuracy, now = Date.now() }) {
    if (!Number.isFinite(distanceFromRoute) || !Number.isFinite(accuracy)) {
      return this.snapshot(now);
    }
    const usable = accuracy <= this.maxAccuracy;
    const overThreshold = distanceFromRoute > this.thresholdM;
    // A poor fix must never trigger a reroute.
    this.hits = usable && overThreshold ? this.hits + 1 : 0;
    if (this.hits >= this.consecutive) this.offRoute = true;
    return this.snapshot(now);
  }

  reset() {
    this.hits = 0;
    this.offRoute = false;
  }

  onRoute() {
    if (this.offRoute) this.reset();
  }

  snapshot(now) {
    return { offRoute: this.offRoute, hits: this.hits, ts: now };
  }
}
