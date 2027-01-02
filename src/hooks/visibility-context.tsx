/**
 * 组件级可见性上下文：常驻挂载容器（如退场动画期间仍挂子节点的 Popup / Drawer / Dropdown）声明自身是否可见。
 * 默认 true；多层嵌套自动合并为 parent && visible，不卸载子树。
 * 放在 hooks/ 共享层，避免底层浮层组件反向依赖 kit-page。
 */
import { createContext, useContext, type ReactNode } from 'react'

export interface VisibilityProviderProps {
  visible: boolean
  children?: ReactNode
}

export const ComponentVisibilityContext = createContext<boolean>(true)

export function VisibilityProvider({ visible, children }: VisibilityProviderProps) {
  const parent = useContext(ComponentVisibilityContext)
  return (
    <ComponentVisibilityContext.Provider value={parent && visible}>
      {children}
    </ComponentVisibilityContext.Provider>
  )
}

/** 读取当前组件祖先的有效可见性（已合并所有祖先 Provider；无 Provider 时为 true）。 */
export function useComponentVisible(): boolean {
  return useContext(ComponentVisibilityContext)
}
