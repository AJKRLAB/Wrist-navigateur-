import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createBridge } from '../bridge.mjs';
import * as realMapbuild from '../../../shared/map/mapbuild.mjs';
import * as fixtures from '../fixtures.mjs';

function fixtureIntegrations() {
  return {
    async geocode() { return [fixtures.DESTINATION]; },
    async route() { return fixtures.OSRM_ROUTE; },
    async streetData() { return fixtures.OSM_XML; },
    viewBbox: () => [48.85, 2.34, 48.87, 2.37],
    localBbox: () => [48.85, 2.34, 48.87, 2.37],
    async reverseGeocode() { return 'Test Place'; },
  };
}

async function withBridge(fn) {
  const bridge = createBridge({ integrations: fixtureIntegrations(), mapbuild: realMapbuild });
  const port = await bridge.listen(0);
  try {
    await fn({ bridge, base: `http://127.0.0.1:${port}` });
  } finally {
    await bridge.close();
  }
}

test('ping returns protocol version', async () => {
  await withBridge(async ({ base }) => {
    const r = await fetch(`${base}/v1/ping`);
    const j = await r.json();
    assert.equal(r.status, 200);
    assert.equal(j.ok, true);
    assert.equal(j.version, 1);
  });
});

test('destination + location produce a renderable bundle', async () => {
  await withBridge(async ({ base }) => {
    let r = await fetch(`${base}/v1/location`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fixtures.START),
    });
    assert.equal(r.status, 200);

    r = await fetch(`${base}/v1/destination`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'Café de la Paix' }),
    });
    const dj = await r.json();
    assert.equal(dj.ok, true);
    assert.ok(dj.routeId);

    r = await fetch(`${base}/v1/bundle`);
    const { bundle } = await r.json();
    assert.equal(bundle.type, 'bundle');
    assert.ok(bundle.route.geometry.length >= 2);
    assert.ok(bundle.streets.length >= 10);
    assert.ok(bundle.nav && typeof bundle.nav.remainingDistance === 'number');
  });
});

test('state cursor returns the live nav message once', async () => {
  await withBridge(async ({ base }) => {
    await fetch(`${base}/v1/location`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fixtures.START),
    });
    await fetch(`${base}/v1/destination`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lat: fixtures.DESTINATION.lat, lon: fixtures.DESTINATION.lon }),
    });

    const first = await (await fetch(`${base}/v1/state?since=0`)).json();
    assert.ok(first.seq >= 1);
    assert.ok(first.messages.length >= 1);
    assert.equal(first.messages[0].type, 'nav_state');

    const second = await (await fetch(`${base}/v1/state?since=${first.seq}`)).json();
    assert.equal(second.messages.length, 0);
  });
});

test('missing location fields are a structured 400', async () => {
  await withBridge(async ({ base }) => {
    const r = await fetch(`${base}/v1/location`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lat: 48 }),
    });
    assert.equal(r.status, 400);
    const j = await r.json();
    assert.equal(j.error, 'bad_request');
  });
});

test('unknown endpoint is a structured 404', async () => {
  await withBridge(async ({ base }) => {
    const r = await fetch(`${base}/v1/nope`);
    assert.equal(r.status, 404);
    assert.equal((await r.json()).error, 'not_found');
  });
});
