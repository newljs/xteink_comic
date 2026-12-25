import test from 'node:test'
import assert from 'node:assert/strict'
import { unzlibSync } from 'fflate'
import { crc32 } from 'node:zlib'
import { encodePng } from '../src/png.js'

function chunks(file) {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength)
  const out = []
  let off = 8
  while (off < file.length) {
    const len = view.getUint32(off)
    const type = String.fromCharCode(...file.subarray(off + 4, off + 8))
    const data = file.subarray(off + 8, off + 8 + len)
    const storedCrc = view.getUint32(off + 8 + len)
    assert.equal(storedCrc, crc32(file.subarray(off + 4, off + 8 + len)), type + ' crc')
    out.push({ type, data })
    off += 12 + len
  }
  assert.equal(off, file.length)
  return out
}

test('gray png encoder writes a valid opaque 8-bit PNG', () => {
  const gray = Uint8Array.from([0, 85, 170, 255, 0, 255])
  const png = encodePng(gray, 3, 2)
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])
  const list = chunks(png)
  assert.deepEqual(
    list.map((c) => c.type),
    ['IHDR', 'IDAT', 'IEND'],
  )
  const ihdr = list[0].data
  const view = new DataView(ihdr.buffer, ihdr.byteOffset, ihdr.byteLength)
  assert.equal(view.getUint32(0), 3)
  assert.equal(view.getUint32(4), 2)
  assert.deepEqual([...ihdr.subarray(8)], [8, 0, 0, 0, 0])
  assert.equal(list[2].data.length, 0)
  const raw = unzlibSync(list[1].data)
  assert.deepEqual([...raw], [0, 0, 85, 170, 0, 255, 0, 255])
})

test('gray png encoder rejects invalid sizes', () => {
  assert.throws(() => encodePng(new Uint8Array(5), 3, 2), /像素数量不符/)
  assert.throws(() => encodePng(new Uint8Array(4), 0, 2), /尺寸无效/)
  assert.throws(() => encodePng(new Uint8Array(4), 2.5, 2), /尺寸无效/)
})
