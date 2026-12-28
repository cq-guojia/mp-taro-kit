import { Children, Fragment, isValidElement, useState } from 'react'
import { ScrollView, View, Text } from '@tarojs/components'
import type { ReactNode } from 'react'
import { Card, CardContent, CardHead } from 'mp-taro-kit/card'
import { CellGroup } from 'mp-taro-kit/cell'
import { Divider } from 'mp-taro-kit/divider'
import {
  KitPage,
  type KitAction,
  type KitPageNavBarProps,
  type KitPagePullDownRefreshOptions,
  type KitPageScrollOptions,
  type KitPageSecondFloorOptions,
} from 'mp-taro-kit/kit-page'
import { catalogPages, pageTitleOf, type CatalogExample } from '../catalog'
import { DEMO_LOGO_CLASS } from '../icons/mp-taro-kit/demo/color/class'
import { DemoSettings } from './DemoSettings'

function pageOf(id: string) {
  const page = catalogPages.find((item) => item.id === id)
  if (page === undefined) throw new Error(`[demo] catalog 缺少页面 ${id}`)
  return page
}

const isBlock = (node: ReactNode) =>
  isValidElement(node) && (node.type === CardHead || node.type === CardContent || node.type === CellGroup)

const flatten = (nodes: ReactNode[]): ReactNode[] => {
  const out: ReactNode[] = []
  Children.toArray(nodes).forEach((node) => {
    if (isValidElement<{ children?: ReactNode }>(node) && node.type === Fragment) {
      out.push(...flatten([node.props.children]))
    } else {
      out.push(node)
    }
  })
  return out
}

/** 块直挂 Card，只有普通内容才收进 CardContent：外壳不再制造第二档缩进。 */
function blocksOf(children: ReactNode): ReactNode[] {
  const nodes = flatten([children])
  const blocks: ReactNode[] = []
  let plain: ReactNode[] = []
  const flush = (key: number) => {
    if (plain.length === 0) return
    blocks.push(<CardContent key={`plain-${key}`} className="demo-block__content">{plain}</CardContent>)
    plain = []
  }
  nodes.forEach((node, index) => {
    if (isBlock(node)) {
      flush(index)
      blocks.push(node)
    } else {
      plain.push(node)
    }
  })
  flush(nodes.length)
  return blocks
}

/** 单个示例外壳：卡片壳交给 Card，标题与说明走 CardHead；通栏页不套壳。 */
export function DemoBlock({
  example,
  bare = false,
  children,
}: {
  example: CatalogExample
  bare?: boolean
  children?: ReactNode
}) {
  if (bare) {
    return (
      <View className="demo-block demo-block--bare">
        {example.title !== '' && (
          <View className="demo-block__head demo-block__head--bare">
            <View className="demo-block__title">{example.title}</View>
            <View className="demo-block__hint">{example.hint}</View>
          </View>
        )}
        <View className="demo-block__body">{children}</View>
      </View>
    )
  }
  return (
    <Card className="demo-block">
      {(example.title !== '' || example.hint !== '') && (
        <CardHead>
          {example.title !== '' && <View className="mptk-card__title">{example.title}</View>}
          {example.hint !== '' && <View className="mptk-card__subtitle">{example.hint}</View>}
        </CardHead>
      )}
      {blocksOf(children)}
    </Card>
  )
}

/**
 * 展示页外壳：直接用 KitPage 内置滚动，不再有私有 DemoShell。
 * 传 pageId + render 按 catalog 铺块；只传 title + children 用于自定义展示页。
 * 传 scrollViewId 的页面演示底层各轴，走 KitPage scroll={false} 的旧路径。
 */
export function DemoPage({
  pageId,
  render,
  title,
  logo,
  navBar,
  actions,
  hideActions,
  backToTop,
  scrollViewId,
  floating,
  onScrollTop,
  onReachBottom,
  pullDownRefresh,
  secondFloor,
  scrollOptions,
  overlayExtra,
  children,
}: {
  pageId?: string
  render?: (id: string) => ReactNode
  title?: string
  logo?: boolean
  /** 透传给 KitPage.navBar；传 false 关闭导航栏，参数不在演示页重复说明。 */
  navBar?: KitPageNavBarProps | false
  actions?: readonly KitAction[]
  hideActions?: readonly string[]
  backToTop?: boolean
  scrollViewId?: string
  floating?: ReactNode
  onScrollTop?: (top: number) => void
  onReachBottom?: () => void
  pullDownRefresh?: boolean | KitPagePullDownRefreshOptions
  secondFloor?: KitPageSecondFloorOptions
  scrollOptions?: boolean | KitPageScrollOptions
  overlayExtra?: ReactNode
  children?: ReactNode
}) {
  const [settingsOpen, setSettingsOpen] = useState(false)
  const page = pageId === undefined ? undefined : pageOf(pageId)
  const pageTitle = title ?? (page === undefined ? '' : pageTitleOf(page.id))
  // 设置入口是 demo 站级常驻能力，不属于任何页面的 actions，也不受 hideActions 屏蔽。
  const allActions: readonly KitAction[] = [
    ...(actions ?? []),
    { id: 'demo-settings', icon: 'common.base:shezhi', onClick: () => setSettingsOpen(true) },
  ]
  const shellNavBar: KitPageNavBarProps | false = navBar === false ? false : (navBar ?? {
    title: pageTitle,
    titleIcon: logo ? <Text className={`${DEMO_LOGO_CLASS} demo-nav__logo`} /> : undefined,
  })
  const blocks = page?.examples.map((example, index) => ({
    example,
    showSection: example.section !== undefined && example.section !== page.examples[index - 1]?.section,
  })) ?? []
  const body = (
    <>
      {page === undefined ? null : (
        <View className="demo-page__head">
          <Text className="demo-page__summary">{page.summary}</Text>
        </View>
      )}
      {blocks.map(({ example, showSection }) => (
        <Fragment key={example.id}>
          {showSection && (
            <Divider className="demo-section" contentPosition="left">
              {example.section}
            </Divider>
          )}
          <DemoBlock example={example} bare={page?.bare === true}>
            {render?.(example.id)}
          </DemoBlock>
        </Fragment>
      ))}
      {children}
    </>
  )
  const overlays = (
    <View className="demo-shell__overlays">
      <DemoSettings open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      {overlayExtra}
    </View>
  )
  if (scrollViewId !== undefined) {
    return (
      <KitPage
        className="demo-shell"
        scroll={false}
        navBar={shellNavBar}
        actions={allActions}
        hideActions={hideActions}
        backToTop={backToTop}
        onReachBottom={onReachBottom}
        pullDownRefresh={pullDownRefresh}
        secondFloor={secondFloor}
        overlay={overlays}
      >
        <ScrollView
          key="demo-main-scroll"
          id={scrollViewId}
          scrollY
          type="custom"
          enhanced
          className="demo-shell__body"
          onScroll={(event) => onScrollTop?.(event.detail.scrollTop)}
        >
          <View className="demo-page">{body}</View>
        </ScrollView>
        {floating}
      </KitPage>
    )
  }
  return (
    <KitPage
      className="demo-shell"
      navBar={shellNavBar}
      actions={allActions}
      hideActions={hideActions}
      backToTop={backToTop}
      scroll={scrollOptions}
      onReachBottom={onReachBottom}
      pullDownRefresh={pullDownRefresh}
      secondFloor={secondFloor}
      overlay={overlays}
    >
      <View className="demo-page">{body}</View>
    </KitPage>
  )
}
