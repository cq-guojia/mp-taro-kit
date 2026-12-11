import { View } from '@tarojs/components'
import { useContext, useEffect, useRef, useState, type CSSProperties } from 'react'
import { getKitConfig } from '../config/kit-config.js'
import { Overlay } from '../overlay/Overlay.js'
import { resolveBottomInset } from '../utils/safe-inset.js'
import { getSafeAreaSnapshot } from '../utils/safe-area.js'
import { PageKeyContext } from '../hooks/use-page-context.js'
import { useLoadingState } from '../loading/use-loading-state.js'
import { Loader } from '../loading/Loader.js'
import { createFollowState, followOnActiveChange, followOnTimer, type FollowTimerKind } from './state.js'

/** 弹珠三下：起跳 28px → 回弹 20px / 14px（750 稿），820ms 与 style 的关键帧同长；期间再点不重放。 */
const BUMP_DURATION_MS = 820

/**
 * 底衬只铺一层主色半透明片，图标仍纯白：明档被页面浅底冲淡、暗档被页面深底压深，
 * 同一个 runtime.loading.color 不必拆明暗两套；透明度只挂底衬，绝不挂整块角标。
 * 宿主把 color 设成很浅的自定义色时，仍要自行保证白图标对比度。
 */
const BADGE_BG_ALPHA = 0.8
const INK_ON_BADGE = '#fff'

/**
 * 角标尺寸按形态分开：ring 的占位就是圆本身，xs 正好；
 * blocks 用 md（48px 于 750 稿）——原先 xl（72px）偏大，2026-12-08 按用户反馈缩到 2/3 线性尺寸。
 */
const BADGE_SIZE = { ring: 'xs', blocks: 'md' } as const

interface PendingTimer {
  kind: FollowTimerKind
  token: number
  id: ReturnType<typeof setTimeout>
}

/**
 * 跟随计数的内置等待提示：全透明拦截点击 + 左下角低调角标；角标可见时被点击才蹦三下（起跳后连着两下高度接近的回弹）。
 * 只读 useLoadingState() 的 active 边沿，显示/隐藏的延迟取值是本地状态，不进计数槽。
 */
export function LoadingFollowCount() {
  // null / undefined 都落到空 scope：页身份未就绪时不能退回全局快照，否则别页等待会点亮本页。
  const contextKey = useContext(PageKeyContext)
  const { active } = useLoadingState(contextKey ?? '')
  const stateRef = useRef(createFollowState())
  const timerRef = useRef<PendingTimer | null>(null)
  const activeRef = useRef(active)
  const mountedRef = useRef(true)
  const bumpingRef = useRef(false)
  const bumpTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [bump, setBump] = useState(0)
  const [, forceRender] = useState(0)

  /* 渲染期不写 ref：并发渲染被丢弃时不留「幽灵 active」；到点回调只认已提交的值。 */
  useEffect(() => {
    activeRef.current = active
  }, [active])

  useEffect(() => {
    // 延迟取自配置真源：出现 / 消失分开，各有各的用处；这里只做映射，不改语义。
    const { showDelay, hideDelay } = getKitConfig().runtime.loading
    const { state: next, effects } = followOnActiveChange(stateRef.current, active, {
      show: showDelay,
      hide: hideDelay,
    })
    stateRef.current = next
    for (const effect of effects) {
      if (effect.type === 'cancel') {
        if (timerRef.current !== null) clearTimeout(timerRef.current.id)
        timerRef.current = null
      } else if (effect.type === 'arm') {
        const id = setTimeout(() => {
          if (!mountedRef.current) return
          const fired = followOnTimer(stateRef.current, effect.kind, effect.token, activeRef.current)
          stateRef.current = fired.state
          // 只清自己那条；过期回调不得抹掉后来 arm 的新 timer。
          if (timerRef.current?.token === effect.token) timerRef.current = null
          const shown = fired.effects.find((item) => item.type === 'visible')
          if (shown !== undefined) {
            if (!shown.value) {
              if (bumpTimerRef.current !== null) clearTimeout(bumpTimerRef.current)
              bumpTimerRef.current = null
              bumpingRef.current = false
              setBump(0)
            }
            forceRender((value) => value + 1)
          }
        }, effect.delay)
        timerRef.current = { kind: effect.kind, token: effect.token, id }
      }
    }
  }, [active])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (timerRef.current !== null) clearTimeout(timerRef.current.id)
      timerRef.current = null
      if (bumpTimerRef.current !== null) clearTimeout(bumpTimerRef.current)
      bumpTimerRef.current = null
    }
  }, [])

  const visible = stateRef.current.visible
  const onBlockedClick = (): void => {
    // 读 ref 而不是这次渲染闭包里的 visible：隐藏到点后、提交前那一两帧点击不能触发动效。
    // 动画没跑完时点遮罩什么都不做；只有角标停稳了再点才再演一次（这不是 loading 时长门槛）。
    if (!stateRef.current.visible || bumpingRef.current) return
    bumpingRef.current = true
    setBump((value) => value + 1)
    bumpTimerRef.current = setTimeout(() => {
      bumpingRef.current = false
      bumpTimerRef.current = null
    }, BUMP_DURATION_MS)
  }

  const bottom = resolveBottomInset(getSafeAreaSnapshot()).paddingBottom
  const badgeStyle: CSSProperties = bottom === 0 ? {} : { bottom: `${String(bottom)}px` }
  /* 形态与主色来自配置：主色是具体色值，不跟随主题。 */
  const { variant, color } = getKitConfig().runtime.loading
  return (
    <>
      <Overlay
        visible={visible}
        opacity={0}
        color="transparent"
        closable={false}
        duration={0}
        lockScroll={false}
        onClick={onBlockedClick}
      />
      {/* 角标必须画在 Overlay 之后：两者同层（--mptk-c-layer-overlay），靠 DOM 顺序压上去。
          自己再挂一份点击：Skyline 不保证认 pointer-events，透不过去时也得能演动效。 */}
      {visible ? (
        <View className="mptk-fb-loading-follow" style={badgeStyle} onClick={onBlockedClick}>
          {/* 弹跳挂在这一层：底衬与转圈是同一个节点，弹起时整块一起动，不会圈跳底不动。 */}
          <View
            className={`mptk-fb-loading-follow__badge mptk-fb-loading-follow__badge--${variant} ${
              bump === 0 ? '' : bump % 2 === 1 ? 'mptk-fb-loading-follow__bump-a' : 'mptk-fb-loading-follow__bump-b'
            }`}
          >
            <View
              className={`mptk-fb-loading-follow__badge-bg mptk-fb-loading-follow__badge--${variant}`}
              style={{ backgroundColor: color, opacity: BADGE_BG_ALPHA }}
            />
            <Loader
              className="mptk-fb-loading-follow__ink"
              size={BADGE_SIZE[variant]}
              variant={variant}
              color={INK_ON_BADGE}
            />
          </View>
        </View>
      ) : null}
    </>
  )
}
