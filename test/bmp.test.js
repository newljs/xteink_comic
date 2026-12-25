import test from 'node:test'
import assert from 'node:assert/strict'
import { encodeBmp } from '../src/bmp.js'

test('grayscale 8-bit BMP encodes header, palette and padded bottom-up rows', () => {
  const gray = Uint8Array.from([0, 85, 170, 255, 1, 2])
  const bmp = encodeBmp(gray, 3, 2)
  const view = new DataView(bmp.buffer)
  assert.equal(String.fromCharCode(bmp[0], bmp[1]), 'BM')
  assert.equal(view.getUint32(2, true), bmp.length)
  assert.equal(view.getUint32(10, true), 54 + 1024)
  assert.equal(view.getUint32(14, true), 40)
  assert.equal(view.getInt32(18, true), 3)
  assert.equal(view.getInt32(22, true), 2)
  assert.equal(view.getUint16(26, true), 1)
  assert.equal(view.getUint16(28, true), 8)
  assert.equal(view.getUint32(30, true), 0)
  assert.equal(view.getUint32(34, true), 8)
  assert.equal(view.getUint32(46, true), 256)
  for (let i = 0; i < 256; i++) assert.deepEqual([...bmp.subarray(54 + i * 4, 57 + i * 4)], [i, i, i])
  assert.equal(bmp.length, 54 + 1024 + 8)
  // bottom-up: last source row first; each row padded to 4 bytes
  assert.deepEqual([...bmp.subarray(1078, 1082)], [255, 1, 2, 0])
  assert.deepEqual([...bmp.subarray(1082, 1086)], [0, 85, 170, 0])
})

test('bmp encoder rejects invalid input', () => {
  assert.throws(() => encodeBmp(new Uint8Array(5), 3, 2), /像素数量不符/)
  assert.throws(() => encodeBmp(new Uint8Array(4), 0, 2), /尺寸无效/)
})
