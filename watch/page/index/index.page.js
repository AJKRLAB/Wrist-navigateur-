import { BasePage } from '@zeppos/zml/base-page'
import { createWidget, widget, align, text_style, prop } from '@zos/ui'
import { setPageBrightTime } from '@zos/display'
import { replace } from '@zos/router'

const COLORS = {
  bg: 0x0b1220,
  card: 0x111c2e,
  border: 0x1e304a,
  cyan: 0x22d3ee,
  white: 0xf8fafc,
  muted: 0x94a3b8,
  green: 0x22c55e,
  orange: 0xf59e0b,
  red: 0xef4444,
}

Page(
  BasePage({
    name: 'index.page',
    state: {
      bridge: 'unknown',
      lastSync: '--',
    },

    build() {
      const W = 466
      createWidget(widget.FILL_RECT, {
        x: 0,
        y: 0,
        w: W,
        h: W,
        color: COLORS.bg,
      })

      // A quiet piece of identity behind the title.
      createWidget(widget.CIRCLE, {
        center_x: W / 2,
        center_y: 96,
        radius: 50,
        color: COLORS.border,
      })

      createWidget(widget.TEXT, {
        x: 40,
        y: 156,
        w: W - 80,
        h: 44,
        text: 'Wrist Navigator',
        text_size: 34,
        color: COLORS.white,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
        text_style: text_style.ELLIPSIS,
      })

      createWidget(widget.TEXT, {
        x: 40,
        y: 200,
        w: W - 80,
        h: 26,
        text: 'Phone-guided navigation',
        text_size: 19,
        color: COLORS.muted,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
        text_style: text_style.ELLIPSIS,
      })

      createWidget(widget.FILL_RECT, {
        x: 34,
        y: 238,
        w: W - 68,
        h: 88,
        radius: 20,
        color: COLORS.card,
      })

      createWidget(widget.CIRCLE, {
        center_x: 64,
        center_y: 266,
        radius: 7,
        color: COLORS.cyan,
      })

      this.statusText = createWidget(widget.TEXT, {
        x: 84,
        y: 252,
        w: W - 130,
        h: 30,
        text: 'Checking phone bridge...',
        text_size: 20,
        color: COLORS.orange,
        align_h: align.LEFT,
        align_v: align.CENTER_V,
        text_style: text_style.ELLIPSIS,
      })

      this.detailText = createWidget(widget.TEXT, {
        x: 84,
        y: 282,
        w: W - 130,
        h: 26,
        text: 'No sync yet',
        text_size: 16,
        color: COLORS.muted,
        align_h: align.LEFT,
        align_v: align.CENTER_V,
        text_style: text_style.ELLIPSIS,
      })

      createWidget(widget.BUTTON, {
        x: 34,
        y: 338,
        w: W - 68,
        h: 48,
        radius: 24,
        text: 'Test bridge',
        text_size: 19,
        color: COLORS.bg,
        normal_color: COLORS.cyan,
        press_color: 0x0ea5b7,
        click_func: () => this.testBridge(),
      })

      createWidget(widget.BUTTON, {
        x: 34,
        y: 398,
        w: 190,
        h: 44,
        radius: 22,
        text: 'Navigation',
        text_size: 16,
        color: COLORS.white,
        normal_color: COLORS.card,
        press_color: COLORS.border,
        click_func: () => replace({ url: 'page/nav/nav.page' }),
      })

      createWidget(widget.BUTTON, {
        x: 242,
        y: 398,
        w: 190,
        h: 44,
        radius: 22,
        text: 'Render test',
        text_size: 16,
        color: COLORS.white,
        normal_color: COLORS.card,
        press_color: COLORS.border,
        click_func: () => replace({ url: 'page/spike/spike.page' }),
      })

      // Keep the page alive long enough to run a bridge test on device.
      setPageBrightTime({ brightTime: 600000 })
      this.testBridge()
    },

    testBridge() {
      this.setBridge('connecting', 'Connecting to phone...', 'Loopback bridge test')
      this.request({ method: 'ping', params: { client: 'watch', v: 1 } }, { timeout: 5000 })
        .then((response) => {
          const body = typeof response === 'string' ? JSON.parse(response) : response
          if (!body || body.ok !== true) {
            throw new Error(body && body.error ? body.error : 'bridge returned an error')
          }
          this.setBridge(
            'online',
            'Phone bridge online',
            `v${body.version || '?'} · ${new Date().toLocaleTimeString()}`,
          )
        })
        .catch((error) => {
          const message = (error && error.message) || String(error)
          this.setBridge('offline', 'Phone bridge offline', message.slice(0, 48))
        })
    },

    setBridge(status, title, detail) {
      this.state.bridge = status
      const color =
        status === 'online' ? COLORS.green : status === 'offline' ? COLORS.red : COLORS.orange
      if (this.statusText) this.statusText.setProperty(prop.MORE, { color, text: title })
      if (this.detailText) this.detailText.setProperty(prop.MORE, { text: detail })
    },
  }),
)
