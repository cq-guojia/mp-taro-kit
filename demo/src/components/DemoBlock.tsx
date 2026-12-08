import { Children, Fragment, isValidElement } from 'react'
import { View, Text } from '@tarojs/components'
import type { ReactNode } from 'react'
import { Card, CardContent, CardHead } from 'mp-taro-kit/ui/card'
import { CellGroup } from 'mp-taro-kit/ui/display/cell'
import { Divider } from 'mp-taro-kit/ui/display'
import 'mp-taro-kit/ui/card/style'
import 'mp-taro-kit/ui/display/style'
import type { KitAction } from 'mp-taro-kit/app'
import { catalogPages, pageTitleOf, type CatalogExample } from '../catalog'
import { DemoShell } from './DemoShell'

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

/** 展示页外壳：按 catalog 铺块；标了 section 的页在每组首块前插一个分组标题。 */
export function DemoPage({
  pageId,
  render,
  nav,
  actions,
  hideActions,
  backToTop,
  scrollViewId,
  floating,
  onScrollTop,
  children,
}: {
  pageId: string
  render: (id: string) => ReactNode
  /** 覆盖 DemoShell 默认顶部导航；只给 NavBar 自己的展示页用。 */
  nav?: ReactNode
  actions?: readonly KitAction[]
  hideActions?: readonly string[]
  backToTop?: boolean
  scrollViewId?: string
  floating?: ReactNode
  onScrollTop?: (top: number) => void
  children?: ReactNode
}) {
  const page = pageOf(pageId)
  const blocks = page.examples.map((example, index) => ({
    example,
    showSection: example.section !== undefined && example.section !== page.examples[index - 1]?.section,
  }))
  return (
    <DemoShell
      title={pageTitleOf(page.id)}
      nav={nav}
      actions={actions}
      hideActions={hideActions}
      backToTop={backToTop}
      scrollViewId={scrollViewId}
      floating={floating}
      onScrollTop={onScrollTop}
    >
      <View className="demo-page__head">
        <Text className="demo-page__summary">{page.summary}</Text>
      </View>
      {blocks.map(({ example, showSection }) => (
        <Fragment key={example.id}>
          {showSection && (
            <Divider className="demo-section" contentPosition="left">
              {example.section}
            </Divider>
          )}
          <DemoBlock example={example} bare={page.bare === true}>
            {render(example.id)}
          </DemoBlock>
        </Fragment>
      ))}
      {children}
    </DemoShell>
  )
}
