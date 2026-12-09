import { readdir, stat } from 'node:fs/promises'
import path from 'node:path'

/** 目录下所有文件的最新修改时间（ms）；空目录返回 0。 */
export async function newestMtimeMs(dir) {
  let newest = 0
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      const nested = await newestMtimeMs(full)
      if (nested > newest) newest = nested
      continue
    }
    const { mtimeMs } = await stat(full)
    if (mtimeMs > newest) newest = mtimeMs
  }
  return newest
}

/**
 * 产物过期判定：测试与 guard 都读 `dist/`，源码改了没构建就会拿旧产物验出假绿。
 * 没有产物时返回 null——那是「还没构建」，由 release 门禁单独报，不在这里重复。
 */
export function staleDistReason(newestSource, newestArtifact, artifacts) {
  if (artifacts === 0) return null
  return newestSource > newestArtifact ? 'dist/ 比 src/ 旧：测试会跑旧产物，请先 pnpm run build' : null
}
