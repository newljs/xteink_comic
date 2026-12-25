import { canvas, clamp } from './panels.js'
import { encodePage, readPage } from './xtc.js'
export const white = [0, 0, 1, 1]
const matrix = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
export function quantize(data, w, h, s) {
  const n = w * h,
    a = new Float32Array(n),
    out = new Uint8Array(n)
  const contrast = (100 + s.contrast) / (100 - s.contrast * 0.72)
  for (let i = 0; i < n; i++) {
    let v = (0.299 * data[4 * i] + 0.587 * data[4 * i + 1] + 0.114 * data[4 * i + 2]) / 255
    v += s.shadow * 0.055 * v * (1 - v) ** 3
    a[i] = clamp(((v - 0.5) * contrast + 0.5) * 255 + s.brightness * 1.7, 0, 255)
  }
  const step = s.four ? 85 : 255,
    err = new Float32Array(n + w + 1)
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      const v = a[i],
        around =
          (a[x ? i - 1 : i] + a[x < w - 1 ? i + 1 : i] + a[y ? i - w : i] + a[y < h - 1 ? i + w : i]) / 4
      const edge = v - around
      const sharp = clamp(v + (edge * s.sharp) / 45, 0, 255)
      const protect = s.protect && (Math.abs(edge) > 34 || sharp > 241 || sharp < 14)
      let adjusted = sharp + (s.four ? 0 : 127.5 - s.threshold)
      if (!protect && s.dither === 'order')
        adjusted += ((matrix[(y % 4) * 4 + (x % 4)] - 7.5) / 16) * step * 0.86
      if (!protect && s.dither === 'fs') adjusted += err[i]
      out[i] = Math.round(clamp(adjusted, 0, 255) / step) * step
      if (!protect && s.dither === 'fs') {
        const e = (clamp(adjusted, 0, 255) - out[i]) / 16
        if (x < w - 1) {
          err[i + 1] += 7 * e
          err[i + w + 1] += e
        }
        if (x) err[i + w - 1] += 3 * e
        err[i + w] += 5 * e
      }
    }
  return out
}
export function paint(c, gray) {
  const ctx = c.getContext('2d'),
    img = ctx.createImageData(c.width, c.height)
  for (let i = 0; i < gray.length; i++) {
    const j = i * 4
    img.data[j] = img.data[j + 1] = img.data[j + 2] = gray[i]
    img.data[j + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  return c
}
export function render(source, box, s, paintPreview = true) {
  const { land, margin, four } = s,
    w = land ? 800 : 480,
    h = land ? 480 : 800
  const [x, y, r, b] = box,
    sw = (r - x) * source.width,
    sh = (b - y) * source.height
  const scale = Math.min((w - margin * 2) / sw, (h - margin * 2) / sh)
  const dw = Math.round(sw * scale) || 1,
    dh = Math.round(sh * scale) || 1
  const c = canvas(w, h),
    ctx = c.getContext('2d')
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, w, h)
  ctx.imageSmoothingQuality = 'high'
  if (s.smooth) ctx.filter = 'blur(0.55px)'
  ctx.drawImage(
    source,
    x * source.width,
    y * source.height,
    sw,
    sh,
    Math.floor((w - dw) / 2),
    Math.floor((h - dh) / 2),
    dw,
    dh,
  )
  const pixels = quantize(ctx.getImageData(0, 0, w, h).data, w, h, s)
  let stored = pixels
  const rotate = (i) =>
    s.flip ? (799 - (i % 800)) * 480 + Math.floor(i / 800) : (i % 800) * 480 + 479 - Math.floor(i / 800)
  if (land) {
    stored = new Uint8Array(w * h)
    for (let i = 0; i < pixels.length; i++) stored[rotate(i)] = pixels[i]
  }
  const page = encodePage(stored, four),
    decoded = readPage(page)
  for (let i = 0; i < pixels.length; i++) {
    const v = decoded[land ? rotate(i) : i]
    if (v !== pixels[i]) throw Error('回读像素与预览不一致')
    pixels[i] = v
  }
  return { page, preview: paintPreview ? paint(c, pixels) : null, pixels, scale }
}
