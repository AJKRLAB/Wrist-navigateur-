import { createWidget, widget, align, text_style, prop } from '@zos/ui'
import { setPageBrightTime } from '@zos/display'
import { back } from '@zos/router'

const SIZE = 466
const WORLD = 1000
const FRAME_INTERVAL_MS = 100
const STREET_COUNT = 300

const COLORS = {
  bg: 0x0b1220,
  block: 0x0f1a2b,
  street: 0x24344d,
  streetMajor: 0x33506f,
  route: 0x22d3ee,
  routeCased: 0x0e7490,
  marker: 0xffffff,
  destination: 0xf59e0b,
  white: 0xf8fafc,
  muted: 0x94a3b8,
  card: 0x111c2e,
  green: 0x22c55e,
  red: 0xef4444,
}

/** Deterministic PRNG so every run renders the same synthetic city. */
function makeRandom(seed) {
  let value = seed >>> 0
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0
    return value / 4294967296
  }
}

const random = makeRandom(0x51a7e)
const streets = []
const blocks = []

function generateCity() {
  // Blocks give the eye a reference so street rendering is not a line soup.
  for (let i = 0; i < 26; i += 1) {
    const x = random() * WORLD
    const y = random() * WORLD
    const w = 30 + random() * 90
    const h = 30 + random() * 90
    blocks.push({ x, y, w, h })
  }

  // 300 segments: a mix of long avenues and short side streets. This is a
  // synthetic workload for the canvas spike, not real OSM data.
  for (let i = 0; i < STREET_COUNT; i += 1) {
    const horizontal = random() > 0.5
    const x = random() * WORLD
    const y = random() * WORLD
    const length = 40 + random() * (horizontal ? 220 : 160)
    const jitter = (random() - 0.5) * 14
    streets.push({
      x1: x,
      y1: y,
      x2: horizontal ? x + length : x + jitter,
      y2: horizontal ? y + jitter : y + length,
      major: i % 11 === 0,
    })
  }
}

generateCity()

const route = [
  { x: 120, y: 840 },
  { x: 240, y: 760 },
  { x: 300, y: 620 },
  { x: 460, y: 560 },
  { x: 520, y: 410 },
  { x: 660, y: 340 },
  { x: 760, y: 190 },
  { x: 880, y: 120 },
]

function project(x, y, offsetX, offsetY, zoom) {
  return {
    x: SIZE / 2 + (x - WORLD / 2) * zoom + offsetX,
    y: SIZE / 2 + (y - WORLD / 2) * zoom + offsetY,
  }
}

Page({
  name: 'spike.page',

  build() {
    this.canvas = createWidget(widget.CANVAS, { x: 0, y: 0, w: SIZE, h: SIZE })
    this.canvas.setPaint({ color: COLORS.street, line_width: 2 })

    this.statsText = createWidget(widget.TEXT, {
      x: 22,
      y: 18,
      w: SIZE - 44,
      h: 76,
      text: 'Measuring canvas…',
      text_size: 17,
      color: COLORS.white,
      align_h: align.LEFT,
      align_v: align.TOP,
      text_style: text_style.WRAP,
    })

    createWidget(widget.BUTTON, {
      x: 22,
      y: SIZE - 62,
      w: 108,
      h: 40,
      radius: 20,
      text: 'Back',
      text_size: 16,
      color: COLORS.bg,
      normal_color: COLORS.white,
      press_color: 0xd7dde8,
      click_func: () => back(),
    })

    createWidget(widget.TEXT, {
      x: 142,
      y: SIZE - 54,
      w: SIZE - 164,
      h: 26,
      text: 'Synthetic map · canvas spike',
      text_size: 14,
      color: COLORS.muted,
      align_h: align.RIGHT,
      align_v: align.CENTER_V,
      text_style: text_style.ELLIPSIS,
    })

    setPageBrightTime({ brightTime: 600000 })

    this.frames = 0
    this.drawTotalMs = 0
    this.maxDrawMs = 0
    this.startedAt = Date.now()
    this.reportAt = this.startedAt
    this.tick = 0

    this.drawFrame()
    this.timer = setInterval(() => this.drawFrame(), FRAME_INTERVAL_MS)
  },

  onDestroy() {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  },

  drawFrame() {
    if (!this.canvas) return
    const started = Date.now()
    this.tick += 1

    const phase = this.tick / 18
    const offsetX = Math.sin(phase) * 12
    const offsetY = Math.cos(phase * 0.8) * 10
    const zoom = 0.44

    this.canvas.clear({ x: 0, y: 0, w: SIZE, h: SIZE })
    this.canvas.drawRect({
      x1: 0,
      y1: 0,
      x2: SIZE,
      y2: SIZE,
      color: COLORS.bg,
    })

    this.canvas.setPaint({ color: COLORS.block, line_width: 1 })
    for (const block of blocks) {
      const a = project(block.x, block.y, offsetX, offsetY, zoom)
      this.canvas.drawRect({
        x1: a.x,
        y1: a.y,
        x2: a.x + block.w * zoom,
        y2: a.y + block.h * zoom,
        color: COLORS.block,
      })
    }

    this.canvas.setPaint({ color: COLORS.street, line_width: 2 })
    for (const street of streets) {
      if (street.major) continue
      const a = project(street.x1, street.y1, offsetX, offsetY, zoom)
      const b = project(street.x2, street.y2, offsetX, offsetY, zoom)
      this.canvas.drawLine({ x1: a.x, y1: a.y, x2: b.x, y2: b.y })
    }

    this.canvas.setPaint({ color: COLORS.streetMajor, line_width: 5 })
    for (const street of streets) {
      if (!street.major) continue
      const a = project(street.x1, street.y1, offsetX, offsetY, zoom)
      const b = project(street.x2, street.y2, offsetX, offsetY, zoom)
      this.canvas.drawLine({ x1: a.x, y1: a.y, x2: b.x, y2: b.y })
    }

    // Route casing then core, like a navigation polyline.
    this.canvas.setPaint({ color: COLORS.routeCased, line_width: 14 })
    this.drawRoute(offsetX, offsetY, zoom)
    this.canvas.setPaint({ color: COLORS.route, line_width: 7 })
    this.drawRoute(offsetX, offsetY, zoom)

    const destination = project(route[route.length - 1].x, route[route.length - 1].y, offsetX, offsetY, zoom)
    this.canvas.drawCircle({
      center_x: destination.x,
      center_y: destination.y,
      radius: 9,
      color: COLORS.destination,
    })

    // Marker moves along the route so every frame includes position work.
    const progress = (this.tick % 120) / 120
    const marker = this.pointOnRoute(progress)
    const p = project(marker.x, marker.y, offsetX, offsetY, zoom)
    this.canvas.drawCircle({ center_x: p.x, center_y: p.y, radius: 12, color: COLORS.white })
    this.canvas.drawCircle({ center_x: p.x, center_y: p.y, radius: 7, color: COLORS.routeCased })

    const elapsed = Date.now() - started
    this.frames += 1
    this.drawTotalMs += elapsed
    if (elapsed > this.maxDrawMs) this.maxDrawMs = elapsed

    const now = Date.now()
    if (now - this.reportAt >= 1000) {
      const seconds = (now - this.startedAt) / 1000
      const fps = this.frames / seconds
      const average = this.drawTotalMs / this.frames
      if (this.statsText) {
        this.statsText.setProperty(prop.MORE, {
          text:
            `${fps.toFixed(1)} fps · avg draw ${average.toFixed(1)} ms\n` +
            `max draw ${this.maxDrawMs} ms · ${streets.length} streets\n` +
            `route ${route.length} points · screen 466×466`,
        })
      }
    }
  },

  drawRoute(offsetX, offsetY, zoom) {
    for (let i = 0; i < route.length - 1; i += 1) {
      const a = project(route[i].x, route[i].y, offsetX, offsetY, zoom)
      const b = project(route[i + 1].x, route[i + 1].y, offsetX, offsetY, zoom)
      this.canvas.drawLine({ x1: a.x, y1: a.y, x2: b.x, y2: b.y })
    }
  },

  pointOnRoute(progress) {
    const segments = route.length - 1
    const scaled = Math.max(0, Math.min(0.9999, progress)) * segments
    const index = Math.floor(scaled)
    const t = scaled - index
    const a = route[index]
    const b = route[index + 1]
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
  },
})
