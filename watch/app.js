import { BaseApp } from '@zeppos/zml/base-app'

App(
  BaseApp({
    globalData: {
      // Spike endpoint: the Android app hosts this on the phone loopback.
      bridgeBaseUrl: 'http://127.0.0.1:8765',
    },
    onCreate() {
      this.log('Wrist Navigator app created')
    },
    onDestroy() {
      this.log('Wrist Navigator app destroyed')
    },
  }),
)
