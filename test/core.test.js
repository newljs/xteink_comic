import test from 'node:test'
import assert from 'node:assert/strict'
import { segment, pageStats, rotateBox } from '../src/panels.js'
import { encodePage, readPage, book } from '../src/xtc.js'
import { quantize } from '../src/render.js'

function mock(w, h, frames, opts) {
  const data = new Uint8Array(w * h * 4).fill(255)
  for (const [x, y, r, b] of frames)
    for (let j = y; j < b; j++) data.fill(0, (j * w + x) * 4, (j * w + r) * 4)
  return segment(data, w, h, opts)
}
test('reading order across a full-width middle row and two separate panel rows', () => {
  const frames = [
    [4, 4, 94, 98],
    [102, 4, 196, 98],
    [4, 106, 196, 191],
    [4, 202, 60, 296],
    [68, 202, 130, 296],
    [138, 202, 196, 296],
  ]
  for (const rtl of [false, true]) {
    const { boxes } = mock(200, 300, frames, { rtl })
    const order = rtl ? [1, 0, 2, 5, 4, 3] : [0, 1, 2, 3, 4, 5]
    assert.equal(boxes.length, 6)
    for (const [i, idx] of order.entries()) {
      const [x, y, r, b] = boxes[i],
        [l, t, u, v] = frames[idx]
      assert.ok(x * 200 <= l && y * 300 <= t && r * 200 >= u && b * 300 >= v)
    }
  }
})
test('a full-bleed long strip never loses the tail or skips rows', () => {
  const { boxes, warning } = mock(100, 1600, [[0, 0, 100, 1600]], {})
  assert.ok(warning && boxes.length > 5)
  assert.equal(boxes[0][1], 0)
  for (let i = 1; i < boxes.length; i++) assert.ok(boxes[i][1] < boxes[i - 1][3])
  assert.equal(boxes.at(-1)[3], 1)
})
test('a very tall strip keeps every segment instead of squashing the tail', () => {
  const { boxes, warning, issues } = mock(100, 40000, [[0, 0, 100, 40000]], { mode: 'strip' })
  assert.ok(boxes.length > 200)
  const height = (100 * 800) / 480
  assert.ok((boxes.at(-1)[3] - boxes.at(-1)[1]) * 40000 <= height * 1.03)
  assert.equal(boxes[0][1], 0)
  assert.equal(boxes.at(-1)[3], 1)
  for (let i = 1; i < boxes.length; i++) assert.ok(boxes[i][1] < boxes[i - 1][3])
  assert.equal(warning, '连续画面分段，请检查切线处对白')
  assert.ok(issues.length > 0)
  assert.deepEqual(issues[0], { box: 0, message: '第 1 屏为连续画面切线，请检查切线处对白' })
})
test('a wide page splits a thin full-width row using page height as the minimum', () => {
  const { boxes } = mock(1200, 800, [[0, 0, 1200, 90], [0, 100, 1200, 800]], { trim: false })
  assert.equal(boxes.length, 2)
  assert.ok(Math.abs(boxes[0][3] - 95 / 800) < 1e-9)
  assert.ok(Math.abs(boxes[1][1] - 95 / 800) < 1e-9)
})
test('nonlinear four-gray wire mapping and vertical packing at right edge', () => {
  const img = new Uint8Array(480 * 800).fill(255)
  img[479] = 0
  img[959] = 85
  img[1439] = 170
  const encoded = encodePage(img, true)
  assert.equal(encoded[22], 0b10100000)
  assert.equal(encoded[22 + 48000], 0b11000000)
  assert.deepEqual(readPage(encoded), img)
})
test('black/white row order and container offsets', async () => {
  const img = new Uint8Array(480 * 800)
  img[0] = 255
  img[7] = 255
  const p = encodePage(img, false)
  assert.equal(p[22], 129)
  const file = await book([p, p], false).arrayBuffer()
  const v = new DataView(file)
  assert.equal(v.getUint16(6, true), 2)
  assert.equal(v.getBigUint64(72, true), 48110n)
  assert.deepEqual(readPage(new Uint8Array(file, 48110)), img)
})
test('page stats flag blank, dark and duplicate-hash pages', () => {
  const W = 64,
    H = 64
  const make = (darkCell) => {
    const data = new Uint8Array(W * H * 4).fill(255)
    if (darkCell != null) {
      const x = (darkCell % 8) * 8,
        y = Math.floor(darkCell / 8) * 8
      for (let j = y; j < y + 8; j++)
        for (let i = x; i < x + 8; i++) {
          const k = (j * W + i) * 4
          data[k] = data[k + 1] = data[k + 2] = 0
        }
    }
    return data
  }
  const white = pageStats(make(null), W, H)
  assert.equal(white.blank, true)
  assert.equal(white.dark, false)
  const black = pageStats(new Uint8Array(W * H * 4), W, H)
  assert.equal(black.dark, true)
  assert.equal(black.blank, false)
  const a = pageStats(make(0), W, H),
    b = pageStats(make(0), W, H),
    c = pageStats(make(63), W, H)
  assert.equal(a.blank, false)
  assert.equal(a.hash, b.hash)
  assert.notEqual(a.hash, c.hash)
  assert.ok(a.ratio > 0 && a.ratio < 0.05)
})

test('rotateBox rotates normalized boxes clockwise quarter turns', () => {
  const box = [0.1, 0.2, 0.4, 0.7]
  const round = (b) => b.map((v) => Math.round(v * 1e6) / 1e6)
  assert.deepEqual(rotateBox(box, 0), box)
  assert.deepEqual(round(rotateBox(box, 1)), [0.3, 0.1, 0.8, 0.4])
  assert.deepEqual(round(rotateBox(box, 2)), [0.6, 0.3, 0.9, 0.8])
  assert.deepEqual(round(rotateBox(box, 3)), [0.2, 0.6, 0.7, 0.9])
  assert.deepEqual(round(rotateBox(rotateBox(box, 1), 1)), round(rotateBox(box, 2)))
  assert.deepEqual(rotateBox(box, 4), box)
  assert.deepEqual(round(rotateBox(box, -1)), round(rotateBox(box, 3)))
})

test('dim details become visible while extremes stay clean', () => {
  const row = Uint8Array.from([0, 32, 112, 240, 255].flatMap((v) => [v, v, v, 255]))
  const base = {
    brightness: 0,
    contrast: 0,
    sharp: 0,
    dither: 'none',
    protect: true,
    shadow: 0,
    four: true,
  }
  assert.deepEqual([...quantize(row, 5, 1, base)], [0, 0, 85, 255, 255])
  assert.deepEqual([...quantize(row, 5, 1, { ...base, shadow: 20 })], [0, 85, 170, 255, 255])
})
