import test from 'node:test'
import assert from 'node:assert/strict'
import { zipSync, strToU8 } from 'fflate'
import { disposeEntries, loadFiles } from '../src/input.js'

test('loadFiles exposes epub skipped pages with file name', async () => {
  const bytes = zipSync({
    'META-INF/container.xml': strToU8(
      '<container><rootfiles><rootfile full-path="book.opf"/></rootfiles></container>',
    ),
    'book.opf': strToU8(
      '<package><manifest><item id="p" href="p.xhtml" media-type="application/xhtml+xml"/>' +
        '<item id="q" href="q.xhtml" media-type="application/xhtml+xml"/>' +
        '<item id="i" href="p.jpg" media-type="image/jpeg"/></manifest>' +
        '<spine><itemref idref="p"/><itemref idref="q"/></spine></package>',
    ),
    'p.xhtml': strToU8('<html><head><title>第一页</title></head><body><img src="p.jpg"/></body></html>'),
    'q.xhtml': strToU8('<html><head><title>说明</title></head><body><p>文字页</p></body></html>'),
    'p.jpg': new Uint8Array([1, 2, 3]),
  })
  const file = {
    name: '样书.epub',
    size: bytes.length,
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  }
  const entries = await loadFiles([file])
  assert.equal(entries.length, 1)
  assert.equal(entries[0].name, '样书.epub · 1')
  assert.deepEqual(entries.skipped, [
    { file: '样书.epub', name: '说明', reason: '无位图图片（文字或矢量页）' },
  ])
})

test('disposeEntries destroys each document once', () => {
  let a = 0,
    b = 0
  const docA = () => a++
  const docB = () => b++
  disposeEntries([
    { name: 'a1', dispose: docA },
    { name: 'a2', dispose: docA },
    { name: 'b1', dispose: docB },
    { name: 'img' },
  ])
  assert.equal(a, 1)
  assert.equal(b, 1)
  disposeEntries([])
})
