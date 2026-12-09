import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  simplifyPolyline,
  decimatePolyline,
  parseOsmXml,
  extractStreets,
  routeFromOsrm,
  computeNav,
  buildBundle,
  bboxForRoute,
} from '../mapbuild.mjs';

import * as fixtures from '../../../services/mapdata/fixtures.mjs';

test('simplifyPolyline keeps ends and drops collinear midpoints', () => {
  const line = [[0, 0], [0, 0.0001], [0, 0.0002], [0, 0.0003]];
  const out = simplifyPolyline(line, 1);
  assert.deepEqual(out[0], [0, 0]);
  assert.deepEqual(out[out.length - 1], [0, 0.0003]);
  assert.ok(out.length < line.length, 'should drop the near-collinear points');
});

test('decimatePolyline caps point count and keeps ends', () => {
  const line = Array.from({ length: 500 }, (_, i) => [48 + i * 1e-4, 2 + i * 1e-4]);
  const out = decimatePolyline(line, 50);
  assert.equal(out.length, 50);
  assert.deepEqual(out[0], line[0]);
  assert.deepEqual(out[out.length - 1], line[line.length - 1]);
});

test('parseOsmXml reads nodes and ways', () => {
  const osm = parseOsmXml(fixtures.OSM_XML);
  assert.ok(osm.nodes.size >= 36, `nodes=${osm.nodes.size}`);
  assert.ok(osm.ways.length >= 10, `ways=${osm.ways.length}`);
  const first = osm.ways[0];
  assert.ok(first.refs.length >= 2);
  assert.ok(first.tags.highway);
});

test('extractStreets keeps only drawable highways, with major flags', () => {
  const osm = parseOsmXml(fixtures.OSM_XML);
  const streets = extractStreets(osm);
  assert.ok(streets.length >= 10);
  assert.ok(streets.some((s) => s.major), 'should mark at least one major road');
  for (const s of streets) assert.ok(Array.isArray(s.points) && s.points.length >= 2);
});

test('routeFromOsrm converts lon/lat to lat/lon and builds steps', () => {
  const route = routeFromOsrm(fixtures.OSRM_ROUTE, { destination: fixtures.DESTINATION, profile: 'foot' });
  assert.equal(route.profile, 'foot');
  assert.equal(route.geometry[0][0], 48.8566); // lat first
  assert.equal(route.geometry[0][1], 2.3522); // lon second
  assert.equal(route.steps.length, 3);
  assert.equal(route.steps[1].modifier, 'left');
  assert.match(route.steps[1].instruction, /left/i);
  assert.equal(route.steps[2].type, 'arrive');
});

test('computeNav reports a next step and decreases remaining distance', () => {
  const route = routeFromOsrm(fixtures.OSRM_ROUTE, { destination: fixtures.DESTINATION });
  const nearStart = computeNav(route, { lat: 48.8566, lon: 2.3522, accuracy: 8, ts: Date.now(), source: 'phone' });
  const nearEnd = computeNav(route, { lat: 48.8606, lon: 2.3610, accuracy: 8, ts: Date.now(), source: 'phone' });
  assert.ok(nearStart.remainingDistance > nearEnd.remainingDistance);
  assert.ok(nearStart.nextStep && typeof nearStart.nextStep.instruction === 'string');
  assert.ok(nearStart.remainingDuration >= 0);
  assert.equal(nearEnd.remainingDistance <= 30, true);
});

test('buildBundle has route, streets, location and a nav panel', () => {
  const route = routeFromOsrm(fixtures.OSRM_ROUTE, { destination: fixtures.DESTINATION });
  const osm = parseOsmXml(fixtures.OSM_XML);
  const streets = extractStreets(osm);
  const location = { lat: 48.8566, lon: 2.3522, accuracy: 9, ts: Date.now(), source: 'phone' };
  const bundle = buildBundle({ route, streets, location });
  assert.equal(bundle.type, 'bundle');
  assert.equal(bundle.v, 1);
  assert.ok(bundle.route);
  assert.ok(bundle.streets.length >= 10);
  assert.ok(bundle.nav);
  assert.ok(Array.isArray(bundle.bbox) && bundle.bbox.length === 4);
});

test('bundle exposes exactly the fields the watch page reads', () => {
  const route = routeFromOsrm(fixtures.OSRM_ROUTE, { destination: fixtures.DESTINATION })
  const streets = extractStreets(parseOsmXml(fixtures.OSM_XML))
  const location = { lat: 48.8566, lon: 2.3522, accuracy: 9, ts: Date.now(), source: 'phone' }
  const bundle = buildBundle({ route, streets, location })

  // watch/page/nav/nav.page.js reads these:
  assert.ok(bundle.bbox && bundle.bbox.length === 4)
  assert.ok(Array.isArray(bundle.route.geometry))
  assert.ok(bundle.streets.every((s) => Array.isArray(s.points) && typeof s.major === 'boolean'))
  assert.equal(typeof bundle.location.lat, 'number')
  assert.equal(typeof bundle.location.lon, 'number')
  assert.equal(typeof bundle.nav.nextStep.instruction, 'string')
  assert.equal(typeof bundle.nav.distanceToNext, 'number')
  assert.equal(typeof bundle.nav.remainingDistance, 'number')
})

test('bboxForRoute covers the whole geometry', () => {
  const route = routeFromOsrm(fixtures.OSRM_ROUTE, { destination: fixtures.DESTINATION });
  const bbox = bboxForRoute(route, null);
  for (const [lat, lon] of route.geometry) {
    assert.ok(lat >= bbox[0] && lat <= bbox[2]);
    assert.ok(lon >= bbox[1] && lon <= bbox[3]);
  }
});
