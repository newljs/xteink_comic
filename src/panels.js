// Integer half-open pixel rectangles for analysis; store edits in normalized coordinates.
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
export function canvas(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}
export function raster(source, width = 800) {
  const k = Math.min(1, width / source.width, 3800 / source.height)
  const c = canvas(Math.max(1, Math.round(source.width * k)), Math.max(1, Math.round(source.height * k)))
  const ctx = c.getContext('2d', { willReadFrequently: true })
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(source, 0, 0, c.width, c.height)
  return c
}
export function analyze(source, opts) {
  const c = raster(source),
    { width: w, height: h } = c,
    data = c.getContext('2d').getImageData(0, 0, w, h).data
  return { ...segment(data, w, h, opts), stats: pageStats(data, w, h) }
}
export function rotateBox([l, t, r, b], turns) {
  switch (((turns % 4) + 4) % 4) {
    case 1:
      return [1 - b, l, 1 - t, r]
    case 2:
      return [1 - r, 1 - b, 1 - l, 1 - t]
    case 3:
      return [t, 1 - r, b, 1 - l]
    default:
      return [l, t, r, b]
  }
}
export function pageStats(data, w, h) {
  const cells = new Float64Array(64),
    counts = new Float64Array(64)
  let ink = 0
  for (let y = 0; y < h; y++) {
    const gy = Math.min(7, Math.floor((y * 8) / h))
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4,
        g = data[i] * 3 + data[i + 1] * 6 + data[i + 2]
      if (g < 2330) ink++
      const c = gy * 8 + Math.min(7, Math.floor((x * 8) / w))
      cells[c] += g / 10
      counts[c]++
    }
  }
  const avg = Array.from(cells, (v, i) => (counts[i] ? v / counts[i] : 128))
  const mean = avg.reduce((a, b) => a + b, 0) / 64
  let hash = ''
  for (let row = 0; row < 8; row++) {
    let byte = 0
    for (let col = 0; col < 8; col++) byte = (byte << 1) | (avg[row * 8 + col] >= mean ? 1 : 0)
    hash += byte.toString(16).padStart(2, '0')
  }
  const ratio = ink / (w * h)
  return { ratio, blank: ratio < 0.002, dark: ratio > 0.92, hash }
}
export function segment(
  data,
  w,
  h,
  { mode = 'auto', rtl = false, trim = true, land = false, overlap = 8 } = {},
) {
  const ink = new Uint8Array(w * h)
  for (let i = 0; i < ink.length; i++) {
    const j = i * 4
    ink[i] = data[j] * 3 + data[j + 1] * 6 + data[j + 2] < 2330 ? 1 : 0
  }
  function profile([x, y, r, b], vertical) {
    const hist = new Int32Array(vertical ? w : h)
    for (let j = y; j < b; j++) for (let i = x; i < r; i++) hist[vertical ? i : j] += ink[j * w + i]
    return hist
  }
  function bounds(rect) {
    if (!trim) return rect
    let [x, y, r, b] = rect
    const cols = profile(rect, true),
      rows = profile(rect, false)
    while (x < r && !cols[x]) x++
    while (y < b && !rows[y]) y++
    while (r > x && !cols[r - 1]) r--
    while (b > y && !rows[b - 1]) b--
    if (x >= r || y >= b) return rect
    return [
      Math.max(rect[0], x - 1),
      Math.max(rect[1], y - 1),
      Math.min(rect[2], r + 1),
      Math.min(rect[3], b + 1),
    ]
  }
  const page = bounds([0, 0, w, h]),
    boxes = [],
    issues = []
  let warning = ''
  function gaps(rect, vertical) {
    const p = profile(rect, vertical),
      start = rect[vertical ? 0 : 1],
      end = rect[vertical ? 2 : 3]
    const other = vertical ? rect[3] - rect[1] : rect[2] - rect[0]
    const result = [],
      min = (vertical ? w : h) * 0.088
    let before = 0
    // A gutter must be flanked by content on both sides.
    for (let i = start; i < end; ) {
      if (p[i] > other * 0.003) {
        before++
        i++
        continue
      }
      const a = i
      while (i < end && p[i] <= other * 0.003) i++
      if (before && i < end && i - a >= Math.max(2, Math.min(w, h) * 0.004)) {
        const mid = (a + i) >> 1
        if (mid - start >= min && end - mid >= min) result.push({ mid, width: i - a })
      }
    }
    return result
  }
  function grid(rect, depth = 0) {
    const [x, y, r, b] = rect
    if (depth < 12 && boxes.length < 60) {
      for (const v of [false, true]) {
        const cut = gaps(rect, v).sort((a, b) => b.width - a.width)[0]?.mid
        if (!cut) continue
        const halves = v
          ? [
              [x, y, cut, b],
              [cut, y, r, b],
            ]
          : [
              [x, y, r, cut],
              [x, cut, r, b],
            ]
        if (v && rtl) halves.reverse()
        halves.forEach((z) => grid(bounds(z), depth + 1))
        return
      }
    }
    boxes.push(rect)
  }
  function strips([x, y, r, b]) {
    const height = Math.max(12, Math.floor((r - x) * (land ? 480 / 800 : 800 / 480)))
    const safe = gaps([x, y, r, b], false)
    while (b - y > height * 1.03) {
      const edge = safe.filter((t) => t.mid > y + 0.52 * height && t.mid <= y + height).at(-1)?.mid
      const end = edge || y + height
      boxes.push(bounds([x, y, r, end]))
      if (!edge) {
        warning = '连续画面分段，请检查切线处对白'
        issues.push({
          box: boxes.length - 1,
          message: '第 ' + boxes.length + ' 屏为连续画面切线，请检查切线处对白',
        })
      }
      y = edge || Math.max(end - Math.round((height * overlap) / 100), y + 1)
    }
    boxes.push(bounds([x, y, r, b]))
  }
  if (mode === 'full') boxes.push(page)
  else if (mode === 'strip' || (mode === 'auto' && h > w * 2.5)) strips(page)
  else if (mode === 'double') {
    const split = Math.floor(w / 2),
      pair = [
        [0, 0, split, h],
        [split, 0, w, h],
      ]
    if (rtl) pair.reverse()
    boxes.push(...pair.map(bounds))
    warning = '请检查中间是否有跨页内容'
    issues.push({ box: 0, message: warning })
  } else {
    grid(page)
    if (boxes.length === 1) {
      warning = '未发现明确格缝，已保留整页'
      issues.push({ box: 0, message: warning })
    }
    if (boxes.length > 16) {
      warning = '分格较多，请确认没有误切'
      issues.push({ box: 0, message: warning })
    }
  }
  return { boxes: boxes.map(([x, y, r, b]) => [x / w, y / h, r / w, b / h]), warning, issues }
}
