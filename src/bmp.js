export function encodeBmp(gray, width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1)
    throw Error('BMP 尺寸无效')
  if (gray.length !== width * height) throw Error('BMP 像素数量不符')
  const rowSize = Math.ceil(width / 4) * 4
  const pixels = rowSize * height
  const out = new Uint8Array(54 + 1024 + pixels)
  const view = new DataView(out.buffer)
  out[0] = 0x42
  out[1] = 0x4d
  view.setUint32(2, out.length, true)
  view.setUint32(10, 54 + 1024, true)
  view.setUint32(14, 40, true)
  view.setInt32(18, width, true)
  view.setInt32(22, height, true)
  view.setUint16(26, 1, true)
  view.setUint16(28, 8, true)
  view.setUint32(30, 0, true)
  view.setUint32(34, pixels, true)
  view.setUint32(38, 2835, true)
  view.setUint32(42, 2835, true)
  view.setUint32(46, 256, true)
  for (let i = 0; i < 256; i++) {
    out[54 + i * 4] = i
    out[54 + i * 4 + 1] = i
    out[54 + i * 4 + 2] = i
  }
  for (let y = 0; y < height; y++) {
    const src = (height - 1 - y) * width
    out.set(gray.subarray(src, src + width), 54 + 1024 + y * rowSize)
  }
  return out
}
