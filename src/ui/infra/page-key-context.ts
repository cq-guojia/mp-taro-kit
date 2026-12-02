import { createContext, type Context } from 'react'
import { createSingleton } from '../../utils/singleton.js'

/**
 * undefined = 手动挂载的全局宿主；null = KitPage 内但没有页面身份，不认领；string = 具体页面。
 *
 * Context 对象本身要跨副本共享：主包渲染的 KitPage 与分包里的宿主若各持一个 context，
 * useContext 读到的永远是默认值 undefined，宿主会把自己的页面身份当成「没有 Provider」。
 */
export const KitPageKeyContext: Context<string | null | undefined> = createSingleton(
  'kit-page-key-context',
  () => createContext<string | null | undefined>(undefined),
)
