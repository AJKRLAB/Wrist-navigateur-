import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  PROTOCOL_VERSION,
  makeMessage,
  encodeMessage,
  parseMessage,
  validateMessage,
  validateRoute,
  chunkRoute,
  reassembleRoute,
  isStaleLocation,
  shouldShowAsLive,
} from '../js/protocol.mjs';

const route = JSON.parse(
  await readFile(new URL('../examples/route.sample.json', import.meta.url), 'utf8'),
);

test('makeMessage produces a valid envelope', () => {
  const msg = makeMessage('hello', { client: 'watch' }, { seq: 1 });
  assert.equal(msg.v, PROTOCOL_VERSION);
  assert.equal(msg.type, 'hello');
  assert.equal(msg.seq, 1);
  assert.deepEqual(validateMessage(msg), { ok: true, errors: [] });
});

test('encode + parse round-trip', () => {
  const msg = makeMessage('nav_state', { state: 'navigating', seq: 3 });
  const parsed = parseMessage(encodeMessage(msg));
  assert.equal(parsed.ok, true, parsed.errors?.join('; '));
  assert.equal(parsed.message.type, 'nav_state');
  assert.equal(parsed.message.payload.state, 'navigating');
});

test('unknown message type is rejected', () => {
  const msg = makeMessage('heartbeat', {});
  msg.type = 'teleport';
  const result = validateMessage(msg);
  assert.equal(result.ok, false);
  assert.match(result.errors.join(' '), /unknown type/);
});

test('bad route geometry is rejected', () => {
  const bad = structuredClone(route);
  bad.geometry[1] = [123, 2.355];
  const errors = validateRoute(bad);
  assert.ok(errors.some((e) => e.includes('geometry[1]')));
});

test('route chunks reassemble after shuffle', () => {
  const chunks = chunkRoute(route, 300);
  assert.ok(chunks.length > 1);
  const shuffled = [...chunks].reverse();
  const restored = reassembleRoute(shuffled);
  assert.deepEqual(restored, route);
});

test('multi-byte names survive byte-level chunking', () => {
  const unicodeRoute = structuredClone(route);
  unicodeRoute.destination.name = 'Café — 日本 — Ünïcode';
  unicodeRoute.steps[0].instruction = 'Continuez tout droit, puis à gauche';
  const chunks = chunkRoute(unicodeRoute, 17);
  assert.ok(chunks.length > 3);
  assert.deepEqual(reassembleRoute(chunks), unicodeRoute);
});

test('missing chunk is detected', () => {
  const chunks = chunkRoute(route, 300);
  assert.throws(() => reassembleRoute(chunks.slice(1)), /missing chunks/);
});

test('stale and inaccurate locations are not live', () => {
  const now = 1_000_000;
  const fresh = { lat: 48.85, lon: 2.35, accuracy: 10, ts: now - 1000, source: 'phone' };
  const stale = { ...fresh, ts: now - 9000 };
  const inaccurate = { ...fresh, accuracy: 90 };
  assert.equal(isStaleLocation(fresh, now), false);
  assert.equal(isStaleLocation(stale, now), true);
  assert.equal(shouldShowAsLive(fresh, now), true);
  assert.equal(shouldShowAsLive(stale, now), false);
  assert.equal(shouldShowAsLive(inaccurate, now), false);
});
