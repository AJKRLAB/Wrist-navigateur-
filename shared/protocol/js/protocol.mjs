/**
 * Wrist Navigator protocol v1 — framework-neutral helpers.
 * Works in Node (tests), Zepp OS side service (ZML / Buffer), and Android via mirror.
 * No network, no storage, no UI.
 */

export const PROTOCOL_VERSION = 1;

export const MESSAGE_TYPES = Object.freeze([
  'hello', 'hello_ack', 'watch_ready', 'heartbeat', 'ack',
  'route_push', 'route_chunk', 'route_commit',
  'location', 'nav_state', 'off_route',
  'reroute_request', 'reroute_result', 'error',
]);

export const NAV_STATES = Object.freeze([
  'idle', 'waiting_for_phone', 'connecting', 'route_received', 'ready',
  'navigating', 'recalculating', 'off_route', 'gps_unavailable',
  'connection_lost', 'arrived', 'stopped', 'error',
]);

let counter = 0;

export function nowMs() {
  return Date.now();
}

export function newId(prefix = 'm') {
  counter = (counter + 1) % 0xffff;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${nowMs().toString(36)}_${counter.toString(36)}_${rand}`;
}

export function makeMessage(type, payload = {}, opts = {}) {
  if (!MESSAGE_TYPES.includes(type)) {
    throw new Error(`unknown message type: ${type}`);
  }
  if (!isPlainObject(payload)) {
    throw new Error('payload must be an object');
  }
  const msg = {
    v: PROTOCOL_VERSION,
    type,
    id: opts.id || newId(),
    ts: opts.ts ?? nowMs(),
    seq: opts.seq ?? 0,
    payload,
  };
  if (opts.replyTo) msg.replyTo = opts.replyTo;
  return msg;
}

export function encodeMessage(msg) {
  const result = validateMessage(msg);
  if (!result.ok) {
    throw new Error(`invalid message: ${result.errors.join('; ')}`);
  }
  return JSON.stringify(msg);
}

export function parseMessage(text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return { ok: false, errors: [`not JSON: ${error.message}`] };
  }
  const result = validateMessage(value);
  return result.ok ? { ...result, message: value } : result;
}

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function isLat(value) {
  return isFiniteNumber(value) && value >= -90 && value <= 90;
}

function isLon(value) {
  return isFiniteNumber(value) && value >= -180 && value <= 180;
}

function inRange(value, min, max) {
  return isFiniteNumber(value) && value >= min && value <= max;
}

function validLatLon(pair) {
  return Array.isArray(pair) && pair.length === 2 && isLat(pair[0]) && isLon(pair[1]);
}

export function validateEnvelope(msg) {
  const errors = [];
  if (!isPlainObject(msg)) return ['message must be an object'];
  if (msg.v !== PROTOCOL_VERSION) errors.push(`v must be ${PROTOCOL_VERSION}`);
  if (!MESSAGE_TYPES.includes(msg.type)) errors.push(`unknown type: ${msg.type}`);
  if (typeof msg.id !== 'string' || msg.id.length < 8 || msg.id.length > 64) {
    errors.push('id must be a string of 8..64 chars');
  }
  if (!Number.isInteger(msg.ts) || msg.ts < 0) errors.push('ts must be a non-negative integer');
  if (msg.seq !== undefined && (!Number.isInteger(msg.seq) || msg.seq < 0)) {
    errors.push('seq must be a non-negative integer');
  }
  if (msg.replyTo !== undefined && (typeof msg.replyTo !== 'string' || msg.replyTo.length < 8)) {
    errors.push('replyTo must be a string of at least 8 chars');
  }
  if (!isPlainObject(msg.payload)) errors.push('payload must be an object');
  return errors;
}

export function validateDestination(dest) {
  const errors = [];
  if (!isPlainObject(dest)) return ['destination must be an object'];
  if (typeof dest.name !== 'string' || dest.name.length === 0 || dest.name.length > 120) {
    errors.push('destination.name must be 1..120 chars');
  }
  if (!isLat(dest.lat)) errors.push('destination.lat invalid');
  if (!isLon(dest.lon)) errors.push('destination.lon invalid');
  if (dest.address !== undefined && (typeof dest.address !== 'string' || dest.address.length > 240)) {
    errors.push('destination.address too long');
  }
  return errors;
}

export function validateStep(step) {
  const errors = [];
  if (!isPlainObject(step)) return ['step must be an object'];
  if (!Number.isInteger(step.index) || step.index < 0) errors.push('step.index invalid');
  if (typeof step.type !== 'string') errors.push('step.type missing');
  if (typeof step.instruction !== 'string' || step.instruction.length > 160) {
    errors.push('step.instruction invalid');
  }
  if (!isFiniteNumber(step.distance) || step.distance < 0) errors.push('step.distance invalid');
  if (!isFiniteNumber(step.duration) || step.duration < 0) errors.push('step.duration invalid');
  if (!Number.isInteger(step.geometryIndex) || step.geometryIndex < 0) {
    errors.push('step.geometryIndex invalid');
  }
  if (step.location !== undefined && !validLatLon(step.location)) errors.push('step.location invalid');
  return errors;
}

export function validateRoute(route) {
  const errors = [];
  if (!isPlainObject(route)) return ['route must be an object'];
  if (typeof route.routeId !== 'string' || route.routeId.length < 4) errors.push('routeId invalid');
  if (!['foot', 'bike', 'car'].includes(route.profile)) errors.push('profile invalid');
  errors.push(...validateDestination(route.destination));
  if (!isFiniteNumber(route.distance) || route.distance < 0) errors.push('distance invalid');
  if (!isFiniteNumber(route.duration) || route.duration < 0) errors.push('duration invalid');
  if (!Array.isArray(route.geometry) || route.geometry.length < 2) {
    errors.push('geometry must have at least 2 points');
  } else {
    for (let i = 0; i < route.geometry.length; i += 1) {
      if (!validLatLon(route.geometry[i])) {
        errors.push(`geometry[${i}] invalid`);
        break;
      }
    }
  }
  if (!Array.isArray(route.steps) || route.steps.length < 1) {
    errors.push('steps must not be empty');
  } else {
    for (const step of route.steps) errors.push(...validateStep(step));
  }
  if (!Number.isInteger(route.createdAt) || route.createdAt < 0) errors.push('createdAt invalid');
  return errors;
}

export function validateLocation(loc) {
  const errors = [];
  if (!isPlainObject(loc)) return ['location must be an object'];
  if (!isLat(loc.lat)) errors.push('lat invalid');
  if (!isLon(loc.lon)) errors.push('lon invalid');
  if (!isFiniteNumber(loc.accuracy) || loc.accuracy < 0) errors.push('accuracy invalid');
  if (!Number.isInteger(loc.ts) || loc.ts < 0) errors.push('ts invalid');
  if (!['phone', 'watch'].includes(loc.source)) errors.push('source invalid');
  if (loc.heading !== undefined && !inRange(loc.heading, 0, 360)) errors.push('heading invalid');
  if (loc.speed !== undefined && (!isFiniteNumber(loc.speed) || loc.speed < 0)) errors.push('speed invalid');
  return errors;
}

export function validateNavState(state) {
  const errors = [];
  if (!isPlainObject(state)) return ['nav state must be an object'];
  if (!NAV_STATES.includes(state.state)) errors.push(`state invalid: ${state.state}`);
  if (!Number.isInteger(state.seq) || state.seq < 0) errors.push('seq invalid');
  if (state.nextStep !== undefined) errors.push(...validateStep(state.nextStep));
  if (state.location !== undefined) errors.push(...validateLocation(state.location));
  for (const field of ['distanceToNext', 'remainingDistance', 'remainingDuration']) {
    if (state[field] !== undefined && (!isFiniteNumber(state[field]) || state[field] < 0)) {
      errors.push(`${field} invalid`);
    }
  }
  return errors;
}

export function validateChunk(chunk) {
  const errors = [];
  if (!isPlainObject(chunk)) return ['chunk must be an object'];
  if (typeof chunk.transferId !== 'string' || chunk.transferId.length < 4) errors.push('transferId invalid');
  if (typeof chunk.routeId !== 'string' || chunk.routeId.length < 4) errors.push('routeId invalid');
  if (!Number.isInteger(chunk.index) || chunk.index < 0) errors.push('index invalid');
  if (!Number.isInteger(chunk.total) || chunk.total < 1) errors.push('total invalid');
  if (chunk.index >= chunk.total) errors.push('index must be < total');
  if (typeof chunk.data !== 'string' || chunk.data.length === 0) errors.push('data invalid');
  return errors;
}

export function validateError(payload) {
  const errors = [];
  if (!isPlainObject(payload)) return ['error payload must be an object'];
  if (typeof payload.code !== 'string') errors.push('code invalid');
  if (typeof payload.message !== 'string' || payload.message.length > 240) errors.push('message invalid');
  if (payload.retryable !== undefined && typeof payload.retryable !== 'boolean') {
    errors.push('retryable invalid');
  }
  return errors;
}

export function validateMessage(msg) {
  const errors = validateEnvelope(msg);
  if (errors.length || !isPlainObject(msg)) return { ok: false, errors };
  const { type, payload } = msg;
  if (type === 'route_push' || type === 'route_commit') {
    errors.push(...validateRoute(payload));
  } else if (type === 'route_chunk') {
    errors.push(...validateChunk(payload));
  } else if (type === 'location') {
    errors.push(...validateLocation(payload));
  } else if (type === 'nav_state') {
    errors.push(...validateNavState(payload));
  } else if (type === 'error') {
    errors.push(...validateError(payload));
  }
  return { ok: errors.length === 0, errors };
}

// --- Base64 helpers (Node, browser, Zepp OS Buffer polyfill) ---

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function bytesToBase64(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += B64[b0 >> 2];
    out += B64[((b0 & 3) << 4) | (b1 >> 4)];
    out += i + 1 < bytes.length ? B64[((b1 & 15) << 2) | (b2 >> 6)] : '=';
    out += i + 2 < bytes.length ? B64[b2 & 63] : '=';
  }
  return out;
}

export function base64ToBytes(text) {
  const clean = String(text).replace(/[^A-Za-z0-9+/=]/g, '');
  const bytes = [];
  let buffer = 0;
  let bits = 0;
  for (const ch of clean) {
    if (ch === '=') break;
    const value = B64.indexOf(ch);
    if (value < 0) throw new Error('invalid base64');
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
  }
  return new Uint8Array(bytes);
}

function utf8Encode(text) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text);
  // Fallback for older runtimes
  const encoded = unescape(encodeURIComponent(text));
  const bytes = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i += 1) bytes[i] = encoded.charCodeAt(i);
  return bytes;
}

function utf8Decode(bytes) {
  if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(bytes);
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return decodeURIComponent(escape(text));
}

export function chunkRoute(route, maxChunkBytes = 1800) {
  const errors = validateRoute(route);
  if (errors.length) throw new Error(`invalid route: ${errors.join('; ')}`);
  // Split UTF-8 bytes, never UTF-16 code units: a naive string slice can cut a
  // multi-byte character in half and corrupt names with accents or CJK text.
  const bytes = utf8Encode(JSON.stringify(route));
  const total = Math.max(1, Math.ceil(bytes.length / maxChunkBytes));
  const transferId = newId('t');
  const chunks = [];
  for (let index = 0; index < total; index += 1) {
    const slice = bytes.subarray(index * maxChunkBytes, (index + 1) * maxChunkBytes);
    chunks.push(
      makeMessage('route_chunk', {
        transferId,
        routeId: route.routeId,
        index,
        total,
        data: bytesToBase64(slice),
      }),
    );
  }
  return chunks;
}

export function reassembleRoute(chunks) {
  if (!Array.isArray(chunks) || chunks.length === 0) throw new Error('no chunks');
  const sorted = [...chunks].sort((a, b) => a.payload.index - b.payload.index);
  const { transferId, total, routeId } = sorted[0].payload;
  if (sorted.length !== total) throw new Error(`missing chunks: ${sorted.length}/${total}`);
  const parts = [];
  let byteLength = 0;
  for (let i = 0; i < total; i += 1) {
    const chunk = sorted[i];
    if (chunk.type !== 'route_chunk') throw new Error('not a route_chunk');
    if (chunk.payload.transferId !== transferId) throw new Error('transferId mismatch');
    if (chunk.payload.routeId !== routeId) throw new Error('routeId mismatch');
    if (chunk.payload.index !== i) throw new Error('chunk order mismatch');
    const part = base64ToBytes(chunk.payload.data);
    parts.push(part);
    byteLength += part.length;
  }
  const bytes = new Uint8Array(byteLength);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  const route = JSON.parse(utf8Decode(bytes));
  const errors = validateRoute(route);
  if (errors.length) throw new Error(`invalid route: ${errors.join('; ')}`);
  return route;
}

export function isStaleLocation(loc, now = nowMs(), maxAgeMs = 5000) {
  return !loc || !Number.isInteger(loc.ts) || now - loc.ts > maxAgeMs || now - loc.ts < -1000;
}

export function shouldShowAsLive(loc, now = nowMs(), maxAgeMs = 5000, maxAccuracy = 50) {
  return !!loc && !isStaleLocation(loc, now, maxAgeMs) && loc.accuracy <= maxAccuracy;
}
