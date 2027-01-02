// @mptk-inputs:bba3cb6ada1b
// 请勿手改：由 scripts/gen-kit-config.mjs 从 kit.config.mjs 生成（runtime 层默认表）。
// 改皮肤请改 kit.config.mjs 或消费方自己的差异文件，然后重新构建。

export type KitConfigGradient = { type: 'linear'; direction: 'horizontal' | 'vertical'; stops: readonly { offset: number; color: string }[] }
export type KitConfigPullBackground = string | KitConfigGradient | { light: string | KitConfigGradient; dark: string | KitConfigGradient }
export type KitConfigThemedColor = string | { light: string; dark: string }

export interface KitConfigDefaults {
  schemaVersion: number
  runtime: {
    controlSizeDefault: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
    toast: { duration: number; enableStacking: boolean; visibleToasts: number; exitDuration: number; stackGap: number; edgeInset: number; bottomOffset: number; estimatedHeight: number }
    buttonColor: {
      strategy: string
      minTextContrast: number
      minNonTextContrast: number
      light: { softContainerTone: number; onSoftContainerTone: number; borderTone: number }
      dark: { softContainerTone: number; onSoftContainerTone: number; borderTone: number }
      inkOnBrightAccent: string
    }
    dialog: {
      confirmText: string
      cancelText: string
      confirm: { type: 'default' | 'primary' | 'success' | 'warning' | 'danger'; variant: 'solid' | 'soft' | 'outline' | 'ghost' }
      cancel: { type: 'default' | 'primary' | 'success' | 'warning' | 'danger'; variant: 'solid' | 'soft' | 'outline' | 'ghost' }
    }
    request: {
      timeout: number
      headers: Record<string, string>
    }
    router: {
      warn: boolean
    }
    storage: {
      prefix: string
    }
    http: {
      loading: boolean
      dedupe: boolean
    }
    loading: {
      defaultUi: boolean
      variant: 'ring' | 'blocks'
      color: string
      showDelay: number
      hideDelay: number
      bottomOffset: number
    }
    kitPage: {
      scroll: boolean
      lowerThreshold: number
      showScrollbar: boolean
      safeAreaBottom: boolean
      bounces: boolean
      pullDownRefresh: {
        style: 'base' | 'native-black' | 'native-white'
        threshold: number
        maxDistance: number
        maxOverscroll: number | null
        backgroundHeight: number | null
        safeTop: 'auto' | 'status-bar' | 'none' | number
        damping: number
        offsetY: number
        haptic: boolean
        background: KitConfigPullBackground | null
        backdropBackground: KitConfigPullBackground | null
        waveColor: KitConfigThemedColor | null
        wave: { visible: boolean; height: number }
        ring: { size: number; thickness: number; color: string; startOffset: number | null; spinDuration: number }
        transition: { settleMs: number; retractMs: number }
      }
      secondFloor: {
        threshold: number | null
        closeThreshold: number
        scrollEnabled: boolean
        pinned: boolean
        hideNavBar: boolean
        haptic: boolean
        damping: number
        panelRadius: number | string
        panelCornerBackground: KitConfigThemedColor | null
        background: KitConfigPullBackground | null
        backdropBackground: KitConfigPullBackground | null
        waveColor: KitConfigThemedColor | null
        indicatorOffsetY: number
        indicatorColor: KitConfigThemedColor | null
        indicatorActiveColor: KitConfigThemedColor | null
        indicatorStartOffset: number | null
        indicatorFadeRange: number
        switchRange: number
        closeButton: { iconSize: number; bottom: number | string | null; text: string | null } | boolean | null
        preview: { start: number | string; hintEnd: number | string; minOpacity: number; hintOpacity: number; maxOpacity: number; minScale: number; maxScale: number; guideOpacity: number }
        transition: { durationMs: number; easing: string; waveFlattenMs: number }
        guide: { delayMs: number; offset: number | string; duration: number; stopOnOpen: boolean }
      }
    }
  }
  window: { light: Record<string, string>; dark: Record<string, string> }
}

export const DEFAULT_KIT_CONFIG: KitConfigDefaults = {
    "schemaVersion": 4,
    "runtime": {
      "controlSizeDefault": "sm",
      "toast": {
        "duration": 4000,
        "enableStacking": false,
        "visibleToasts": 3,
        "exitDuration": 300,
        "stackGap": 8,
        "edgeInset": 16,
        "bottomOffset": 0,
        "estimatedHeight": 70,
      },
      "buttonColor": {
        "strategy": "tonal",
        "minTextContrast": 4.5,
        "minNonTextContrast": 3,
        "inkOnBrightAccent": "#1f2328",
        "light": {
          "softContainerTone": 94,
          "onSoftContainerTone": 10,
          "borderTone": 55,
        },
        "dark": {
          "softContainerTone": 30,
          "onSoftContainerTone": 90,
          "borderTone": 70,
        },
      },
      "dialog": {
        "confirmText": "确定",
        "cancelText": "取消",
        "confirm": {
          "type": "primary",
          "variant": "solid",
        },
        "cancel": {
          "type": "default",
          "variant": "soft",
        },
      },
      "request": {
        "timeout": 10000,
        "headers": {

        },
      },
      "router": {
        "warn": false,
      },
      "storage": {
        "prefix": "mptk:",
      },
      "http": {
        "loading": false,
        "dedupe": true,
      },
      "loading": {
        "defaultUi": false,
        "variant": "ring",
        "color": "#767d87",
        "showDelay": 120,
        "hideDelay": 120,
        "bottomOffset": 0,
      },
      "kitPage": {
        "scroll": false,
        "lowerThreshold": 50,
        "showScrollbar": false,
        "safeAreaBottom": true,
        "bounces": false,
        "pullDownRefresh": {
          "style": "base",
          "threshold": 76,
          "maxDistance": 152,
          "maxOverscroll": null,
          "backgroundHeight": null,
          "safeTop": "auto",
          "damping": 1,
          "offsetY": 0,
          "haptic": true,
          "backdropBackground": null,
          "background": null,
          "waveColor": null,
          "wave": {
            "visible": true,
            "height": 118,
          },
          "ring": {
            "size": 28,
            "thickness": 2.6,
            "color": "var(--mptk-business)",
            "startOffset": null,
            "spinDuration": 750,
          },
          "transition": {
            "settleMs": 240,
            "retractMs": 380,
          },
        },
        "secondFloor": {
          "threshold": null,
          "closeThreshold": 80,
          "scrollEnabled": true,
          "pinned": true,
          "hideNavBar": false,
          "haptic": false,
          "damping": 1,
          "panelRadius": "var(--mptk-radius-lg)",
          "panelCornerBackground": null,
          "background": null,
          "backdropBackground": null,
          "waveColor": null,
          "indicatorOffsetY": 26,
          "indicatorColor": null,
          "indicatorActiveColor": null,
          "indicatorStartOffset": null,
          "indicatorFadeRange": 40,
          "switchRange": 0,
          "closeButton": {
            "iconSize": 28,
            "bottom": null,
            "text": null,
          },
          "preview": {
            "start": "4%",
            "hintEnd": "22%",
            "minOpacity": 0,
            "hintOpacity": 0.09,
            "maxOpacity": 1,
            "minScale": 1,
            "maxScale": 1,
            "guideOpacity": 0.6,
          },
          "transition": {
            "durationMs": 320,
            "easing": "cubic-bezier(0.22, 0.61, 0.36, 1)",
            "waveFlattenMs": 340,
          },
          "guide": {
            "delayMs": 300,
            "offset": "33%",
            "duration": 2000,
            "stopOnOpen": true,
          },
        },
      },
    },
    "window": {
      "light": {
        "bgColor": "#f2f3f5",
        "bgTxtStyle": "light",
        "navBgColor": "#fff",
        "navTxtStyle": "black",
      },
      "dark": {
        "bgColor": "#15181c",
        "bgTxtStyle": "dark",
        "navBgColor": "#15181c",
        "navTxtStyle": "white",
      },
    },
  }

export const DEFAULT_BUTTON_COLOR_POLICY = {
    "strategy": "tonal",
    "minTextContrast": 4.5,
    "minNonTextContrast": 3,
    "inkOnBrightAccent": "#1f2328",
    "light": {
      "softContainerTone": 94,
      "onSoftContainerTone": 10,
      "borderTone": 55,
    },
    "dark": {
      "softContainerTone": 30,
      "onSoftContainerTone": 90,
      "borderTone": 70,
    },
    "surfaceLight": "#f2f3f5",
    "surfaceDark": "#15181c",
  }

export const DEFAULT_SURFACE_TOKEN_COLORS = {
    "light": {
      "--mptk-surface-base": "#f2f3f5",
      "--mptk-surface-1": "#fff",
      "--mptk-surface-3": "#e9ecf1",
    },
    "dark": {
      "--mptk-surface-base": "#15181c",
      "--mptk-surface-1": "#1f2329",
      "--mptk-surface-3": "#2d333b",
    },
  }
