import { BaseSideService } from '@zeppos/zml/base-side'

// Spike endpoint. The Android app binds this port on 127.0.0.1 only.
// If loopback fetch is blocked by the Zepp app, this becomes a configurable
// HTTPS relay instead (see documentation/TECHNICAL_FEASIBILITY.md §4.1).
const BRIDGE_BASE_URL = 'http://127.0.0.1:8765'
const REQUEST_TIMEOUT_MS = 5000

function withTimeout(promise, ms, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timeout after ${ms}ms`)), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

async function getJson(path) {
  const response = await withTimeout(
    fetch({
      url: `${BRIDGE_BASE_URL}${path}`,
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'X-WN-Client': 'zepp-side-service',
      },
    }),
    REQUEST_TIMEOUT_MS,
    path,
  )
  const body = typeof response.body === 'string' ? JSON.parse(response.body) : response.body
  return { status: response.status, body }
}

AppSideService(
  BaseSideService({
    onInit() {
      this.log('side service onInit, bridge=%s', BRIDGE_BASE_URL)
    },

    onRun() {
      this.log('side service onRun')
    },

    onRequest(request, reply) {
      const method = request && request.method
      const params = (request && request.params) || {}
      this.log('onRequest %s', method)

      if (method === 'ping') {
        getJson('/v1/ping')
          .then(({ status, body }) => {
            if (status !== 200) throw new Error(`HTTP ${status}`)
            reply(null, { ok: true, version: body.version, serverTime: body.time, echo: params })
          })
          .catch((error) => {
            reply(null, { ok: false, error: String(error && error.message ? error.message : error) })
          })
        return
      }

      if (method === 'state') {
        const since = Number.isInteger(params.since) ? params.since : 0
        getJson(`/v1/state?since=${since}`)
          .then(({ status, body }) => {
            if (status !== 200) throw new Error(`HTTP ${status}`)
            reply(null, { ok: true, state: body })
          })
          .catch((error) => {
            reply(null, { ok: false, error: String(error && error.message ? error.message : error) })
          })
        return
      }

      if (method === 'route') {
        const routeId = params.routeId
        if (!routeId) {
          reply(null, { ok: false, error: 'routeId is required' })
          return
        }
        getJson(`/v1/route/${encodeURIComponent(routeId)}`)
          .then(({ status, body }) => {
            if (status !== 200) throw new Error(`HTTP ${status}`)
            reply(null, { ok: true, route: body.route })
          })
          .catch((error) => {
            reply(null, { ok: false, error: String(error && error.message ? error.message : error) })
          })
        return
      }

      if (method === 'bundle') {
        getJson('/v1/bundle')
          .then(({ status, body }) => {
            if (status !== 200) throw new Error(`HTTP ${status}`)
            reply(null, { ok: true, bundle: body.bundle })
          })
          .catch((error) => {
            reply(null, { ok: false, error: String(error && error.message ? error.message : error) })
          })
        return
      }

      reply(null, { ok: false, error: `unknown method: ${method}` })
    },

    onCall(data) {
      this.log('onCall %j', data)
      // The watch announces readiness; push the current state once as a spike.
      if (data && data.method === 'watch_ready' && typeof this.call === 'function') {
        getJson('/v1/state?since=0')
          .then(({ body }) => this.call({ method: 'state', params: body }))
          .catch((error) => this.log('push state failed: %s', String(error)))
      }
    },

    onDestroy() {
      this.log('side service onDestroy')
    },
  }),
)
