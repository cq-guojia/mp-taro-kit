// @mptk-motion-core-hash:035748b034ae
// 本文件由 scripts/build.mjs 从 src/utils/motion.ts 自动派生，请勿手改。
// 四原语共用的纯运动数学与 WebView 降级核心（CommonJS，随插件按需 emit 到 mptk-native/shared/）。
// 不经 Terser 混淆，'worklet' 指令 100% 保留；JS 线程与原生组件同一份真源。

const DEFAULT_DAMPING = 1;
const MIN_DAMPING = 0.1;
const MAX_DAMPING = 10;
const PROGRESS_STEP = 0.01;
const UNREPORTED_VALUE = -Number.MAX_SAFE_INTEGER;
const GESTURE_STATE = { POSSIBLE: 0, BEGIN: 1, ACTIVE: 2, END: 3, CANCELLED: 4 };
function finiteNumber(value, fallback) {
    const num = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(num) ? num : fallback;
}
function clamp(value, min, max) {
    const num = finiteNumber(value, 0);
    const low = finiteNumber(min, 0);
    const high = finiteNumber(max, 0);
    if (low > high)
        return num < high ? high : num > low ? low : num;
    return num < low ? low : num > high ? high : num;
}
function normalizeDamping(damping) {
    return clamp(finiteNumber(damping, DEFAULT_DAMPING), MIN_DAMPING, MAX_DAMPING);
}
function parseNumberList(value) {
    if (Array.isArray(value)) {
        return value.map((item) => finiteNumber(item, NaN)).filter((item) => !Number.isNaN(item));
    }
    if (typeof value !== 'string' || value.trim() === '')
        return [];
    const text = value.trim();
    let parsed = null;
    if (text.startsWith('[')) {
        try {
            parsed = JSON.parse(text);
        }
        catch {
            parsed = null;
        }
        if (Array.isArray(parsed)) {
            return parsed.map((item) => finiteNumber(item, NaN)).filter((item) => !Number.isNaN(item));
        }
    }
    return text.split(/[\s,，]+/).filter(Boolean)
        .map((item) => finiteNumber(item, NaN))
        .filter((item) => !Number.isNaN(item));
}
function progressOf(value, min, max) {
    const low = finiteNumber(min, 0);
    const high = finiteNumber(max, 0);
    return high === low ? 0 : (finiteNumber(value, low) - low) / (high - low);
}
/** 可选软上限：阈值内 1:1 跟手，越界后双曲线橡胶衰减（与 motion-core.js 同公式）。 */
function softClamp(raw, min, max, softMax) {
    const hard = clamp(raw, min, max);
    if (softMax === null || softMax === undefined)
        return hard;
    const knee = finiteNumber(softMax, max);
    if (!(knee > min && knee < max))
        return hard;
    if (raw <= knee)
        return Math.max(raw, min);
    const ceiling = max - knee;
    const excess = raw - knee;
    return clamp(knee + (ceiling * excess) / (ceiling + excess), min, max);
}
/** softClamp 的逆函数：把已压缩位移还原成未压缩行程，供拖拽期按原始位移累积。 */
function softUnclamp(value, min, max, softMax) {
    const current = clamp(value, min, max);
    if (softMax === null || softMax === undefined)
        return current;
    const knee = finiteNumber(softMax, max);
    if (!(knee > min && knee < max))
        return current;
    if (current <= knee)
        return current;
    const ceiling = max - knee;
    const above = Math.min(current - knee, ceiling - 1e-6);
    return knee + (ceiling * above) / (ceiling - above);
}
/** 单步位移：先把已压缩位移反解回原始行程，加增量后只做一次压缩，保证步长无关与回拉单调。 */
function stepTrack(current, delta, options = {}) {
    const min = finiteNumber(options.min, 0);
    const max = finiteNumber(options.max, 0);
    const damping = normalizeDamping(options.damping);
    const base = softUnclamp(finiteNumber(current, 0), min, max, options.softMax);
    const raw = base + finiteNumber(delta, 0) / damping;
    const value = softClamp(raw, min, max, options.softMax);
    return { raw, value, progress: progressOf(value, min, max) };
}
function nearestSnap(value, snapPoints) {
    const points = parseNumberList(snapPoints);
    if (points.length === 0)
        return finiteNumber(value, 0);
    const num = finiteNumber(value, 0);
    let best = points[0];
    let bestDistance = Math.abs(num - best);
    for (let i = 1; i < points.length; i += 1) {
        const distance = Math.abs(num - points[i]);
        if (distance < bestDistance) {
            best = points[i];
            bestDistance = distance;
        }
    }
    return best;
}
/** 松手结算：有吸附点取最近点，否则收进 [min, max]。 */
function settleValue(value, options = {}) {
    const min = finiteNumber(options.min, 0);
    const max = finiteNumber(options.max, 0);
    const resolved = parseNumberList(options.snapPoints).length > 0
        ? nearestSnap(value, options.snapPoints)
        : finiteNumber(value, 0);
    const settled = clamp(resolved, min, max);
    return { value: settled, progress: progressOf(settled, min, max) };
}
/** 连续进度量化上报，避免 UI 线程每帧跨线程回调。 */
function quantize(value, step = PROGRESS_STEP) {
    const size = finiteNumber(step, PROGRESS_STEP);
    if (size <= 0)
        return finiteNumber(value, 0);
    return Math.round(finiteNumber(value, 0) / size) * size;
}
/** 阈值边沿触发：仅从下方穿越到 >= 或上方穿越到 <= 时输出，同值不重复触发。 */
function crossedThresholds(previous, current, thresholds) {
    const points = parseNumberList(thresholds);
    const prev = finiteNumber(previous, 0);
    const next = finiteNumber(current, 0);
    const hit = [];
    for (const threshold of points) {
        if (prev < threshold && next >= threshold)
            hit.push({ threshold, direction: 'up' });
        else if (prev > threshold && next <= threshold)
            hit.push({ threshold, direction: 'down' });
    }
    return hit;
}
function scaleDistance(x1, y1, x2, y2) {
    const dx = finiteNumber(x2, 0) - finiteNumber(x1, 0);
    const dy = finiteNumber(y2, 0) - finiteNumber(y1, 0);
    return Math.sqrt(dx * dx + dy * dy);
}
function scaleCenter(x1, y1, x2, y2) {
    return {
        x: (finiteNumber(x1, 0) + finiteNumber(x2, 0)) / 2,
        y: (finiteNumber(y1, 0) + finiteNumber(y2, 0)) / 2,
    };
}
function applyScale(current, factor, minScale = 1, maxScale = 3) {
    const scale = finiteNumber(current, 1) * finiteNumber(factor, 1);
    return clamp(scale, finiteNumber(minScale, 1), finiteNumber(maxScale, 3));
}
function pressScale(base = 1, factor = 0.96) {
    return finiteNumber(base, 1) * clamp(finiteNumber(factor, 0.96), 0.01, 1);
}
/** 与原生 motion-core.js 同口径；renderer 非 skyline 或 wx.worklet 缺失时返回 false。 */
function detectWorklet(wx, renderer) {
    const api = (wx === undefined ? (typeof globalThis !== 'undefined' ? globalThis.wx : undefined) : wx);
    if (!api?.worklet
        || typeof api.worklet.shared !== 'function'
        || typeof api.worklet.runOnJS !== 'function')
        return false;
    if (renderer === 'skyline')
        return true;
    if (renderer === 'webview')
        return false;
    const skylineInfo = api.getSkylineInfoSync;
    if (typeof skylineInfo === 'function') {
        try {
            return skylineInfo.call(api)?.isSupported === true;
        }
        catch {
            return false;
        }
    }
    return false;
}

module.exports = {
  DEFAULT_DAMPING,
  MIN_DAMPING,
  MAX_DAMPING,
  PROGRESS_STEP,
  UNREPORTED_VALUE,
  GESTURE_STATE,
  finiteNumber,
  clamp,
  normalizeDamping,
  parseNumberList,
  progressOf,
  softClamp,
  softUnclamp,
  stepTrack,
  nearestSnap,
  settleValue,
  quantize,
  crossedThresholds,
  scaleDistance,
  scaleCenter,
  applyScale,
  pressScale,
  detectWorklet,
}
