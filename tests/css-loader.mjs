// Node 测试直接 import dist 里的组件出口做渲染断言；这些出口现在自动带样式，
// 而 Node 不认识 .css。只在测试进程把 CSS 解析成空模块，真实构建链不受影响。
export async function resolve(specifier, context, nextResolve) {
  // 先走真实解析：路径写错、包名拼错要照常报错，不能因为后缀是 .css 就放行。
  const resolved = await nextResolve(specifier, context)
  if (resolved.url.endsWith('.css')) return { ...resolved, format: 'module', shortCircuit: true }
  return resolved
}

export async function load(url, context, nextLoad) {
  if (url.endsWith('.css')) return { format: 'module', source: 'export {}', shortCircuit: true }
  return nextLoad(url, context)
}
