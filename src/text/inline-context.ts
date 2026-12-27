import { createContext } from 'react'

/** true 表示当前位于内联文本容器内：根 Text 补块级 display，嵌套 Text 与 Span 内保持内联。 */
export const InlineTextContext = createContext(false)
