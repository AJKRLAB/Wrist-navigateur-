import { createWidget, widget, align, text_style } from '@zos/ui'
import { back } from '@zos/router'
import { setPageBrightTime } from '@zos/display'

const COLORS = {
  bg: 0x0b1220,
  card: 0x111c2e,
  border: 0x1e304a,
  cyan: 0x22d3ee,
  white: 0xf8fafc,
  muted: 0x94a3b8,
  orange: 0xf59e0b,
}

Page({
  name: 'nav.page',

  build() {
    const W = 466
    createWidget(widget.FILL_RECT, { x: 0, y: 0, w: W, h: W, color: COLORS.bg })

    createWidget(widget.TEXT, {
      x: 30,
      y: 36,
      w: W - 60,
      h: 30,
      text: 'NAVIGATION',
      text_size: 18,
      color: COLORS.muted,
      align_h: align.CENTER_H,
      align_v: align.CENTER_V,
      text_style: text_style.ELLIPSIS,
    })

    createWidget(widget.FILL_RECT, {
      x: 28,
      y: 92,
      w: W - 56,
      h: 190,
      radius: 22,
      color: COLORS.card,
    })

    createWidget(widget.TEXT, {
      x: 48,
      y: 116,
      w: W - 96,
      h: 28,
      text: 'NEXT TURN',
      text_size: 16,
      color: COLORS.muted,
      align_h: align.CENTER_H,
      align_v: align.CENTER_V,
      text_style: text_style.ELLIPSIS,
    })

    createWidget(widget.TEXT, {
      x: 48,
      y: 150,
      w: W - 96,
      h: 52,
      text: 'No route received',
      text_size: 30,
      color: COLORS.white,
      align_h: align.CENTER_H,
      align_v: align.CENTER_V,
      text_style: text_style.ELLIPSIS,
    })

    createWidget(widget.TEXT, {
      x: 48,
      y: 214,
      w: W - 96,
      h: 36,
      text: 'Start navigation on the phone',
      text_size: 18,
      color: COLORS.orange,
      align_h: align.CENTER_H,
      align_v: align.CENTER_V,
      text_style: text_style.WRAP,
    })

    createWidget(widget.BUTTON, {
      x: 28,
      y: 318,
      w: W - 56,
      h: 52,
      radius: 26,
      text: 'Back',
      text_size: 18,
      color: COLORS.bg,
      normal_color: COLORS.cyan,
      press_color: 0x0ea5b7,
      click_func: () => back(),
    })

    createWidget(widget.TEXT, {
      x: 28,
      y: 390,
      w: W - 56,
      h: 40,
      text: 'Route, turn and distance data arrive over the bridge.',
      text_size: 15,
      color: COLORS.muted,
      align_h: align.CENTER_H,
      align_v: align.CENTER_V,
      text_style: text_style.WRAP,
    })

    setPageBrightTime({ brightTime: 600000 })
  },
})
