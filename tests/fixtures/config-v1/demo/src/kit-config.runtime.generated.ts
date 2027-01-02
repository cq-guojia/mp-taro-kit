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
      "showScrollbar": false,
      "safeAreaBottom": false,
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
} as const
