// 请勿手改：由 scripts/gen-kit-config.mjs 从 kit.config.mjs 生成（宿主运行时配置补丁）。
// 改皮肤请改 kit.config.mjs 或消费方自己的差异文件，然后重新构建。

export const HOST_KIT_CONFIG = {
  "theme": "auto",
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
      "defaultUi": true,
      "variant": "ring",
      "color": "#767d87",
      "showDelay": 120,
      "hideDelay": 120,
      "bottomOffset": 0,
    },
    "kitPage": {
      "scroll": true,
      "lowerThreshold": 50,
      "showScrollbar": true,
      "safeAreaBottom": false,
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
} as const
