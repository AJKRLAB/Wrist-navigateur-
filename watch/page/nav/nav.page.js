import { BasePage } from '@zeppos/zml/base-page'
import { createWidget, widget, align, text_style, prop } from '@zos/ui'
import { setPageBrightTime } from '@zos/display'
import { back } from '@zos/router'

const SIZE = 466
const COLORS = {
  bg: 0x0b1220,
  street: 0x24344d,
  streetMajor: 0x33506f,
  route: 0x22d3ee,
  routeCased: 0x0e7490,
  marker: 0xffffff,
  destination: 0xf59e0b,
  white: 0xf8fafc,
  muted: 0x94a3b8,
  card: 0x111c2e,
  cyan: 0x22d3ee,
  red: 0xef4444,
}

Page(BasePage({
  name: 'nav.page',

  build() {
    this.bundle = null
    this.zoom = 1.0   // pixels per degree (computed from bbox)
    this.cx = 0       // center lon
    this.cy = 0       // center lat
    this.following = true

    createWidget(widget.FILL_RECT, { x: 0, y: 0, w: SIZE, h: SIZE, color: COLORS.bg })

    this.canvas = createWidget(widget.CANVAS, { x: 0, y: 0, w: SIZE, h: SIZE })

    createWidget(widget.TEXT, {
      x: 22, y: 14, w: SIZE - 44, h: 26,
      text: 'NAVIGATION', text_size: 18, color: COLORS.muted,
      align_h: align.CENTER_H, align_v: align.CENTER_V,
      text_style: text_style.ELLIPSIS,
    })

    // Navigation panel.
    createWidget(widget.FILL_RECT, {
      x: 22, y: SIZE - 118, w: SIZE - 44, h: 104, radius: 20, color: COLORS.card,
    })

    this.nextText = createWidget(widget.TEXT, {
      x: 42, y: SIZE - 102, w: SIZE - 84, h: 28,
      text: 'Waiting for route…', text_size: 16, color: COLORS.muted,
      align_h: align.LEFT, align_v: align.CENTER_V, text_style: text_style.ELLIPSIS,
    })

    this.distText = createWidget(widget.TEXT, {
      x: 42, y: SIZE - 72, w: SIZE - 84, h: 36,
      text: '–', text_size: 32, color: COLORS.white,
      align_h: align.LEFT, align_v: align.CENTER_V, text_style: text_style.ELLIPSIS,
    })

    this.remText = createWidget(widget.TEXT, {
      x: SIZE - 150, y: SIZE - 98, w: 120, h: 40,
      text: '–', text_size: 20, color: COLORS.cyan,
      align_h: align.RIGHT, align_v: align.CENTER_V, text_style: text_style.ELLIPSIS,
    })

    createWidget(widget.BUTTON, {
      x: 22, y: SIZE - 50, w: 110, h: 38, radius: 19,
      text: 'Back', text_size: 16, color: COLORS.bg,
      normal_color: COLORS.white, press_color: 0xd7dde8,
      click_func: () => back(),
    })

    createWidget(widget.BUTTON, {
      x: 144, y: SIZE - 50, w: 110, h: 38, radius: 19,
      text: 'Follow: on', text_size: 14, color: COLORS.bg,
      normal_color: COLORS.cyan, press_color: 0x0ea5b7,
      click_func: () => { this.following = !this.following; this.redraw() },
    })

    createWidget(widget.BUTTON, {
      x: 334, y: SIZE - 50, w: 110, h: 38, radius: 19,
      text: 'Refresh', text_size: 14, color: COLORS.bg,
      normal_color: COLORS.cyan, press_color: 0x0ea5b7,
      click_func: () => this.fetchBundle(),
    })

    setPageBrightTime({ brightTime: 600000 })

    this.fetchBundle()
    this.timer = setInterval(() => this.redraw(), 200)
  },

  onDestroy() {
    if (this.timer) { clearInterval(this.timer); this.timer = null }
  },

  fetchBundle() {
    this.request({ method: 'bundle', params: {} }, { timeout: 8000 })
      .then((response) => {
        const body = typeof response === 'string' ? JSON.parse(response) : response
        if (body && body.ok && body.bundle) {
          this.bundle = body.bundle
          this.applyView()
          this.updatePanel()
          this.redraw()
        } else {
          throw new Error(body && body.error ? body.error : 'bundle error')
        }
      })
      .catch((error) => {
        if (this.nextText) this.nextText.setProperty(prop.MORE, {
          text: 'Bundle fetch failed', color: COLORS.red
        })
      })
  },

  applyView() {
    const b = this.bundle
    let bbox = b && Array.isArray(b.bbox) ? b.bbox : null
    // Fallback: derive bbox from route geometry + live location.
    if (!bbox && b) {
      let minLat = 90, minLon = 180, maxLat = -90, maxLon = -180
      const add = (lat, lon) => {
        if (lat < minLat) minLat = lat
        if (lat > maxLat) maxLat = lat
        if (lon < minLon) minLon = lon
        if (lon > maxLon) maxLon = lon
      }
      if (b.route && Array.isArray(b.route.geometry)) {
        for (const p of b.route.geometry) add(p[0], p[1])
      }
      if (b.location && b.location.lat != null) add(b.location.lat, b.location.lon)
      if (minLat <= maxLat) bbox = [minLat, minLon, maxLat, maxLon]
    }
    if (bbox) {
      const [minLat, minLon, maxLat, maxLon] = bbox
      this.cx = (minLon + maxLon) / 2
      this.cy = (minLat + maxLat) / 2
      const spanLon = maxLon - minLon || 0.001
      const spanLat = maxLat - minLat || 0.001
      const zLon = (SIZE - 40) / spanLon
      const zLat = (SIZE - 140) / spanLat // leave room for the nav panel
      this.zoom = Math.min(zLon, zLat)
    } else {
      this.cx = -7.99; this.cy = 31.63; this.zoom = 60000
    }
  },

  // [lat,lon] -> screen px
  sp(lat, lon) {
    const sx = SIZE / 2 + (lon - this.cx) * this.zoom
    const sy = SIZE / 2 - (lat - this.cy) * this.zoom
    return { x: sx, y: sy }
  },

  redraw() {
    if (!this.canvas) return
    const b = this.bundle

    // When following, re-center on the live location.
    if (this.following && b && b.location && b.location.lat != null) {
      this.cx = b.location.lon
      this.cy = b.location.lat
    }

    this.canvas.clear({ x: 0, y: 0, w: SIZE, h: SIZE })
    this.canvas.drawRect({ x1: 0, y1: 0, x2: SIZE, y2: SIZE, color: COLORS.bg })

    // Streets.
    if (b && Array.isArray(b.streets)) {
      for (const street of b.streets) {
        const pts = street.points
        const major = !!street.major
        this.canvas.setPaint({ color: major ? COLORS.streetMajor : COLORS.street, line_width: major ? 4 : 2 })
        for (let i = 0; i < pts.length - 1; i += 1) {
          const a = this.sp(pts[i][0], pts[i][1])
          const c = this.sp(pts[i + 1][0], pts[i + 1][1])
          this.canvas.drawLine({ x1: a.x, y1: a.y, x2: c.x, y2: c.y })
        }
      }
    }

    // Route line.
    if (b && b.route && Array.isArray(b.route.geometry)) {
      const geom = b.route.geometry
      this.canvas.setPaint({ color: COLORS.routeCased, line_width: 10 })
      for (let i = 0; i < geom.length - 1; i += 1) {
        const a = this.sp(geom[i][0], geom[i][1])
        const c = this.sp(geom[i + 1][0], geom[i + 1][1])
        this.canvas.drawLine({ x1: a.x, y1: a.y, x2: c.x, y2: c.y })
      }
      this.canvas.setPaint({ color: COLORS.route, line_width: 5 })
      for (let i = 0; i < geom.length - 1; i += 1) {
        const a = this.sp(geom[i][0], geom[i][1])
        const c = this.sp(geom[i + 1][0], geom[i + 1][1])
        this.canvas.drawLine({ x1: a.x, y1: a.y, x2: c.x, y2: c.y })
      }
      // Destination marker.
      const d = geom[geom.length - 1]
      const dp = this.sp(d[0], d[1])
      this.canvas.drawCircle({ center_x: dp.x, center_y: dp.y, radius: 10, color: COLORS.destination })
    }

    // Live location marker + heading arrow.
    if (b && b.location && b.location.lat != null) {
      const lp = this.sp(b.location.lat, b.location.lon)
      this.canvas.drawCircle({ center_x: lp.x, center_y: lp.y, radius: 12, color: COLORS.marker })
      this.canvas.drawCircle({ center_x: lp.x, center_y: lp.y, radius: 7, color: COLORS.route })
      this.canvas.setPaint({ color: COLORS.white, line_width: 3 })
      this.canvas.drawLine({ x1: lp.x, y1: lp.y - 18, x2: lp.x, y2: lp.y + 6 })
    }

    this.updatePanel()
  },

  updatePanel() {
    const b = this.bundle
    if (!b) return
    const nav = b.nav || {}
    const step = nav.nextStep || {}
    const instruction = step.instruction || 'Waiting…'
    const distToNext = nav.distanceToNext != null
      ? (nav.distanceToNext >= 1000 ? `${(nav.distanceToNext / 1000).toFixed(1)} km` : `${Math.round(nav.distanceToNext)} m`)
      : '–'
    const remaining = nav.remainingDistance != null
      ? (nav.remainingDistance >= 1000 ? `${(nav.remainingDistance / 1000).toFixed(1)} km` : `${Math.round(nav.remainingDistance)} m`)
      : '–'

    if (this.nextText) this.nextText.setProperty(prop.MORE, { text: instruction, color: COLORS.white })
    if (this.distText) this.distText.setProperty(prop.MORE, { text: distToNext })
    if (this.remText) this.remText.setProperty(prop.MORE, {
      text: `Remaining\n${remaining}`, color: COLORS.cyan,
    })
  },
}))
