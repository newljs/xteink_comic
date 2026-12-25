import test from 'node:test'
import assert from 'node:assert/strict'
import { unzipSync, strFromU8 } from 'fflate'
import { epubBook } from '../src/epubWrite.js'
import { epubPages } from '../src/epub.js'

const shot = (bytes, width = 480, height = 800) => ({ data: Uint8Array.from(bytes), width, height })

test('epub export has stored mimetype first, fixed layout pages and escapes title', async () => {
  const file = new Uint8Array(await epubBook([shot([1, 2]), shot([3, 4, 5], 800, 480)], { title: 'A&B <测试>' }).arrayBuffer())
  assert.equal(String.fromCharCode(...file.slice(0, 2)), 'PK')
  const method = file[8] | (file[9] << 8)
  const nameLen = file[26] | (file[27] << 8)
  assert.equal(method, 0)
  assert.equal(strFromU8(file.slice(30, 30 + nameLen)), 'mimetype')

  const files = unzipSync(file)
  assert.equal(strFromU8(files.mimetype), 'application/epub+zip')
  const opf = strFromU8(files['OEBPS/content.opf'])
  assert.match(opf, /<dc:title>A&amp;B &lt;测试&gt;<\/dc:title>/)
  assert.match(opf, /<meta property="rendition:layout">pre-paginated<\/meta>/)
  assert.match(opf, /<meta property="rendition:orientation">portrait<\/meta>/)
  assert.match(opf, /<item id="i00001" href="images\/00001\.png" media-type="image\/png" properties="cover-image"\/>/)
  assert.match(opf, /<item id="i00002" href="images\/00002\.png" media-type="image\/png"\/>/)
  assert.match(
    opf,
    /<itemref idref="p00001"\/><itemref idref="p00002"\/><itemref idref="nav" linear="no"\/>/,
  )
  assert.ok(files['OEBPS/nav.xhtml'])
  const p1 = strFromU8(files['OEBPS/text/p00001.xhtml'])
  const p2 = strFromU8(files['OEBPS/text/p00002.xhtml'])
  assert.match(p1, /width=480, height=800/)
  assert.match(p1, /src="\.\.\/images\/00001\.png"/)
  assert.ok(p1.endsWith('</body></html>'))
  assert.ok(!p1.includes('<template'))
  assert.match(p2, /width=800, height=480/)
  assert.match(p2, /src="\.\.\/images\/00002\.png"/)
  assert.deepEqual([...files['OEBPS/images/00002.png']], [3, 4, 5])
})

test('exported epub parses back through the importer in page order', async () => {
  const file = new Uint8Array(
    await epubBook([shot([9, 8]), shot([7, 6]), shot([5, 4])], { title: '回读' }).arrayBuffer(),
  )
  const { pages, read, skipped } = epubPages(file)
  assert.deepEqual(pages, ['OEBPS/images/00001.png', 'OEBPS/images/00002.png', 'OEBPS/images/00003.png'])
  assert.deepEqual(skipped, [])
  assert.deepEqual([...read(pages[1])], [7, 6])
})

test('epub export marks landscape orientation for landscape screens', async () => {
  const file = new Uint8Array(await epubBook([shot([1], 800, 480)], { title: '横' }).arrayBuffer())
  const opf = strFromU8(unzipSync(file)['OEBPS/content.opf'])
  assert.match(opf, /<meta property="rendition:orientation">landscape<\/meta>/)
})
