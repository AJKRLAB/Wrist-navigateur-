import test from 'node:test';
import assert from 'node:assert/strict';
import {
  haversine,
  bearing,
  cumulativeDistances,
  projectOnSegment,
  projectToRoute,
  progressAt,
  formatDistance,
  formatDuration,
  turnText,
  OffRouteDetector,
} from '../geo.mjs';

const close = (actual, expected, tolerance, label) => {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${label}: expected ${expected} ± ${tolerance}, got ${actual}`,
  );
};

// Straight 1000 m line east along the equator: 0.0089932 deg lon ≈ 1000 m
const line = [
  [0, 0],
  [0, 0.0044966],
  [0, 0.0089932],
];
const cum = cumulativeDistances(line);

test('haversine on a known line', () => {
  close(haversine(line[0], line[2]), 1000, 2, 'total');
  close(cum[1], 500, 2, 'midpoint');
  close(cum[2], 1000, 2, 'end');
});

test('bearing east', () => {
  close(bearing(line[0], line[2]), 90, 0.5, 'bearing');
});

test('projectOnSegment midpoint', () => {
  const p = projectOnSegment([0.0001, 0.0022483], line[0], line[1]);
  close(p.t, 0.5, 0.01, 't');
  close(p.distance, 11.1, 0.5, 'distance');
});

test('projectToRoute finds along-distance and cross-track', () => {
  const result = projectToRoute([0.0001, 0.006], line);
  close(result.distanceAlong, 667, 5, 'along');
  close(result.distanceFromRoute, 11.1, 0.5, 'cross');
  assert.equal(result.segmentIndex, 1);

  // A point exactly on the junction may snap to either adjacent segment.
  const junction = projectToRoute([0.0001, 0.0044966], line);
  close(junction.distanceAlong, 500, 5, 'junction along');
  assert.ok([0, 1].includes(junction.segmentIndex));
});

const route = {
  geometry: line,
  duration: 400,
  steps: [
    { index: 0, type: 'depart', modifier: 'none', instruction: 'Start', distance: 500, duration: 200, geometryIndex: 0 },
    { index: 1, type: 'turn', modifier: 'left', instruction: 'Turn left', distance: 500, duration: 200, geometryIndex: 1 },
    { index: 2, type: 'arrive', modifier: 'none', instruction: 'Arrive', distance: 0, duration: 0, geometryIndex: 2 },
  ],
};

test('progressAt picks the active step', () => {
  const p = progressAt(route, 250);
  assert.equal(p.stepIndex, 0);
  close(p.distanceToNext, 250, 5, 'to next');
  close(p.remainingDistance, 750, 5, 'remaining');
  close(p.remainingDuration, 300, 5, 'duration');

  const q = progressAt(route, 600);
  assert.equal(q.stepIndex, 1);
  close(q.distanceToNext, 400, 5, 'to arrive');
  assert.equal(q.step.type, 'turn');
});

test('progressAt clamps to the destination', () => {
  const p = progressAt(route, 5000);
  assert.equal(p.stepIndex, 2);
  assert.equal(p.remainingDistance, 0);
  assert.equal(p.distanceToNext, 0);
});

test('formatting and turn text', () => {
  assert.equal(formatDistance(120), '120 m');
  assert.equal(formatDistance(2400), '2.4 km');
  assert.equal(formatDuration(480), '8 min');
  assert.equal(formatDuration(3900), '1 h 05');
  assert.equal(turnText(route.steps[1]), 'Turn left');
  assert.equal(turnText(route.steps[2]), 'Arrive at destination');
});

test('OffRouteDetector requires consecutive good fixes', () => {
  const detector = new OffRouteDetector({ thresholdM: 40, consecutive: 3, maxAccuracy: 50 });
  assert.equal(detector.update({ distanceFromRoute: 100, accuracy: 10 }).offRoute, false);
  assert.equal(detector.update({ distanceFromRoute: 100, accuracy: 10 }).offRoute, false);
  assert.equal(detector.update({ distanceFromRoute: 20, accuracy: 10 }).offRoute, false, 'reset on route');
  assert.equal(detector.update({ distanceFromRoute: 100, accuracy: 10 }).offRoute, false);
  assert.equal(detector.update({ distanceFromRoute: 100, accuracy: 10 }).offRoute, false);
  assert.equal(detector.update({ distanceFromRoute: 100, accuracy: 10 }).offRoute, true);
  detector.onRoute();
  assert.equal(detector.offRoute, false);
});

test('OffRouteDetector ignores inaccurate fixes', () => {
  const detector = new OffRouteDetector({ thresholdM: 40, consecutive: 2 });
  detector.update({ distanceFromRoute: 100, accuracy: 90 });
  detector.update({ distanceFromRoute: 100, accuracy: 90 });
  detector.update({ distanceFromRoute: 100, accuracy: 90 });
  assert.equal(detector.offRoute, false);
});
