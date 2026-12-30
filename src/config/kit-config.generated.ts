// @mptk-inputs:7079013d977f
// 请勿手改：由 scripts/gen-kit-config.mjs 从 kit.config.mjs 生成（runtime 层默认表）。
// 改皮肤请改 kit.config.mjs 或消费方自己的差异文件，然后重新构建。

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
      pullDownRefresh: { style: 'base' | 'native-black' | 'native-white'; threshold: number; maxDistance: number }
      secondFloor: { threshold: number; closeThreshold: number; scrollEnabled: boolean; pinned: boolean }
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
        "showScrollbar": true,
        "safeAreaBottom": true,
        "bounces": false,
        "pullDownRefresh": {
          "style": "base",
          "threshold": 45,
          "maxDistance": 90,
        },
        "secondFloor": {
          "threshold": 150,
          "closeThreshold": 80,
          "scrollEnabled": true,
          "pinned": true,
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
