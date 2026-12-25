// X4 page payloads always use portrait storage. Rotation is applied before encoding.
const W = 480,
  H = 800,
  N = W * H,
  plane = N / 8
export function encodePage(gray, four) {
  if (gray.length !== N) throw Error('页面尺寸不符合 X4')
  const page = new Uint8Array(22 + plane * (four ? 2 : 1))
  const view = new DataView(page.buffer)
  page.set([88, 84, four ? 72 : 71, 0])
  view.setUint16(4, W, true)
  view.setUint16(6, H, true)
  view.setUint32(10, page.length - 22, true)
  if (four) {
    // LUT in screen order: white=00, dark=01, light=10, black=11.
    for (let x = W - 1, k = 22; x >= 0; x--) {
      for (let y = 0; y < H; y += 8, k++) {
        let a = 0,
          b = 0
        for (let j = 0; j < 8; j++) {
          const v = gray[(y + j) * W + x]
          a = a * 2 + (v === 0 || v === 170)
          b = b * 2 + (v === 0 || v === 85)
        }
        page[k] = a
        page[k + plane] = b
      }
    }
  } else for (let i = 0; i < N; i++) if (gray[i]) page[22 + (i >> 3)] |= 128 >> (i & 7)
  return page
}

export function readPage(page) {
  const v = new DataView(page.buffer, page.byteOffset, page.byteLength)
  const four = page[2] === 72,
    size = four ? 2 * plane : plane
  if (
    v.getUint32(0, true) !== (four ? 0x485458 : 0x475458) ||
    v.getUint16(4, true) !== W ||
    v.getUint16(6, true) !== H ||
    size !== v.getUint32(10, true) ||
    size + 22 !== page.length
  )
    throw Error('图像回读失败')
  const out = new Uint8Array(N),
    lut = [255, 85, 170, 0]
  for (let i = 0; i < N; i++) {
    const pos = four ? (W - 1 - (i % W)) * H + Math.floor(i / W) : i
    const k = 22 + (pos >> 3),
      mask = 128 >> (pos & 7)
    out[i] = four
      ? lut[(page[k] & mask ? 2 : 0) + (page[k + plane] & mask ? 1 : 0)]
      : page[k] & mask
        ? 255
        : 0
  }
  return out
}

export function book(pages, four) {
  const count = pages.length
  if (!count || count > 65535) throw Error('请将书籍拆分成 1 至 65535 屏')
  const data = 56 + 16 * count
  const head = new Uint8Array(data),
    v = new DataView(head.buffer)
  head.set([88, 84, 67, four ? 72 : 0])
  v.setUint16(4, 256, true)
  v.setUint16(6, count, true)
  v.setBigUint64(24, 56n, true)
  v.setBigUint64(32, BigInt(data), true)
  let offset = data
  pages.forEach((page, i) => {
    const p = 56 + i * 16
    if (page[2] !== (four ? 72 : 71)) throw Error('格式与灰阶设置不一致')
    v.setBigUint64(p, BigInt(offset), true)
    v.setUint32(p + 8, page.length, true)
    v.setUint16(p + 12, W, true)
    v.setUint16(p + 14, H, true)
    offset += page.length
  })
  return new Blob([head, ...pages], { type: 'application/octet-stream' })
}
