import test from 'node:test'
import assert from 'node:assert/strict'
import { zipSync, strToU8 } from 'fflate'
import { epubPages, join } from '../src/epub.js'

function zip(files) {
  return zipSync(
    Object.fromEntries(
      Object.entries(files).map(([name, body]) => [name, typeof body === 'string' ? strToU8(body) : body]),
    ),
  )
}
const container = (opf) =>
  '<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles>' +
  '<rootfile full-path="' +
  opf +
  '" media-type="application/oebps-package+xml"/></rootfiles></container>'
const opf = ({ manifest, spine }) =>
  '<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf"><manifest>' +
  manifest.join('') +
  '</manifest><spine>' +
  spine.map((id) => '<itemref idref="' + id + '"/>').join('') +
  '</spine></package>'
const xhtml = (body, title = '') =>
  '<html xmlns="http://www.w3.org/1999/xhtml"><head>' +
  (title ? '<title>' + title + '</title>' : '') +
  '</head><body>' +
  body +
  '</body></html>'

test('epub images follow spine order including SVG, encoded paths and cover', () => {
  const bytes = zip({
    mimetype: 'application/epub+zip',
    'META-INF/container.xml': container('OPS/package.opf'),
    'OPS/package.opf': opf({
      manifest: [
        '<item id="c2" href="text/ch%202.xhtml" media-type="application/xhtml+xml"/>',
        '<item id="c1" href="text/ch1.xhtml" media-type="application/xhtml+xml"/>',
        '<item id="t" href="text/intro.xhtml" media-type="application/xhtml+xml"/>',
        '<item id="b" href="images/b.jpg" media-type="image/jpeg"/>',
        '<item id="a" href="images/a.png" media-type="image/png"/>',
        '<item id="cov" href="images/cover.jpg" media-type="image/jpeg" properties="cover-image"/>',
      ],
      spine: ['c2', 'c1', 't'],
    }),
    'OPS/text/ch 2.xhtml': xhtml(
      '<p><img src="../images/b.jpg"/></p><svg><image xlink:href="../images/a.png"/></svg>',
    ),
    'OPS/text/ch1.xhtml': xhtml(
      '<p>纯文字</p><img src="https://example.com/x.jpg"/><img src="/OPS/images/b.jpg"/>',
    ),
    'OPS/text/intro.xhtml': xhtml('<p>目录文字</p>', '目录'),
    'OPS/images/cover.jpg': Uint8Array.from([1, 2, 3]),
    'OPS/images/b.jpg': Uint8Array.from([4, 5, 6]),
    'OPS/images/a.png': Uint8Array.from([7, 8, 9]),
  })
  const { pages, read, skipped } = epubPages(bytes)
  assert.deepEqual(pages, ['OPS/images/cover.jpg', 'OPS/images/b.jpg', 'OPS/images/a.png'])
  assert.deepEqual(skipped, [{ name: '目录', reason: '无位图图片（文字或矢量页）' }])
  assert.deepEqual([...read('OPS/images/b.jpg')], [4, 5, 6])
})

test('epub skips spine items marked linear="no"', () => {
  const bytes = zip({
    'META-INF/container.xml': container('book.opf'),
    'book.opf':
      '<package><manifest>' +
      '<item id="a" href="a.xhtml" media-type="application/xhtml+xml"/>' +
      '<item id="b" href="b.xhtml" media-type="application/xhtml+xml"/>' +
      '<item id="ia" href="a.jpg" media-type="image/jpeg"/>' +
      '<item id="ib" href="b.jpg" media-type="image/jpeg"/>' +
      '</manifest><spine><itemref idref="a"/><itemref idref="b" linear="no"/></spine></package>',
    'a.xhtml': xhtml('<img src="a.jpg"/>', '正文'),
    'b.xhtml': xhtml('<img src="b.jpg"/>', '附录'),
    'a.jpg': Uint8Array.from([1]),
    'b.jpg': Uint8Array.from([2]),
  })
  const { pages, skipped } = epubPages(bytes)
  assert.deepEqual(pages, ['a.jpg'])
  assert.deepEqual(skipped, [])
})

test('epub image attribute lookup ignores data-* lookalikes', () => {
  const bytes = zip({
    'META-INF/container.xml': container('book.opf'),
    'book.opf': opf({
      manifest: [
        '<item id="p" href="p.xhtml" media-type="application/xhtml+xml"/>',
        '<item id="real" href="images/real.jpg" media-type="image/jpeg"/>',
        '<item id="lazy" href="images/lazy.jpg" media-type="image/jpeg"/>',
      ],
      spine: ['p'],
    }),
    'p.xhtml': xhtml('<img data-src="../images/lazy.jpg" src="../images/real.jpg"/>'),
    'images/real.jpg': Uint8Array.from([1]),
    'images/lazy.jpg': Uint8Array.from([2]),
  })
  const { pages, skipped } = epubPages(bytes)
  assert.deepEqual(pages, ['images/real.jpg'])
  assert.deepEqual(skipped, [])
})

test('epub reports text pages, SVG, missing and unsupported images as skipped', () => {
  const bytes = zip({
    'META-INF/container.xml': container('OPS/book.opf'),
    'OPS/book.opf': opf({
      manifest: [
        '<item id="c" href="c.xhtml" media-type="application/xhtml+xml"/>',
        '<item id="v" href="vector.xhtml" media-type="application/xhtml+xml"/>',
        '<item id="s" href="pics/pic.svg" media-type="image/svg+xml"/>',
        '<item id="g" href="pics/anim.gif" media-type="image/gif"/>',
        '<item id="ok" href="pics/ok.jpg" media-type="image/jpeg"/>',
      ],
      spine: ['c', 'v', 's', 'g'],
    }),
    'OPS/c.xhtml': xhtml(
      '<img src="pics/ok.jpg"/><img src="pics/vec.svg"/><img src="pics/nope.jpg"/><img src="pics/anim.gif"/>',
      '第一章',
    ),
    'OPS/vector.xhtml': xhtml(
      '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>',
      '矢量页',
    ),
    'OPS/pics/ok.jpg': Uint8Array.from([1]),
    'OPS/pics/pic.svg': Uint8Array.from([2]),
    'OPS/pics/anim.gif': Uint8Array.from([3]),
  })
  const { pages, skipped } = epubPages(bytes)
  assert.deepEqual(pages, ['OPS/pics/ok.jpg'])
  assert.deepEqual(skipped, [
    { name: '第一章 · vec.svg', reason: 'SVG 矢量图' },
    { name: '第一章 · nope.jpg', reason: '图片缺失' },
    { name: '第一章 · anim.gif', reason: '不支持的图片格式' },
    { name: '矢量页', reason: '无位图图片（文字或矢量页）' },
    { name: 'pic.svg', reason: 'SVG 矢量图' },
    { name: 'anim.gif', reason: '不支持的图片格式' },
  ])
})

test('epub falls back to manifest images and reports DRM or missing images', () => {
  const direct = zip({
    'META-INF/container.xml': container('book.opf'),
    'book.opf': opf({
      manifest: [
        '<item id="p1" href="p1.jpeg" media-type="image/jpeg"/>',
        '<item id="p2" href="p2.webp" media-type="image/webp"/>',
        '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml"/>',
      ],
      spine: ['nav'],
    }),
    'nav.xhtml': xhtml('<p>no images here</p>'),
    'p1.jpeg': Uint8Array.from([1]),
    'p2.webp': Uint8Array.from([2]),
  })
  assert.deepEqual(epubPages(direct).pages, ['p1.jpeg', 'p2.webp'])

  const encrypted = zip({
    'META-INF/container.xml': container('book.opf'),
    'META-INF/encryption.xml': '<encryption/>',
    'book.opf': opf({
      manifest: ['<item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/>'],
      spine: ['c1'],
    }),
    'c1.xhtml': xhtml('<p>locked</p>'),
  })
  assert.throws(() => epubPages(encrypted), /加密或受 DRM 保护/)

  const empty = zip({
    'META-INF/container.xml': container('book.opf'),
    'book.opf': opf({
      manifest: ['<item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/>'],
      spine: ['c1'],
    }),
    'c1.xhtml': xhtml('<p>text only</p>'),
  })
  assert.throws(() => epubPages(empty), /没有找到漫画图片/)
})

test('epub path resolution', () => {
  assert.equal(join('OPS/text', '../images/a%20b.jpg'), 'OPS/images/a b.jpg')
  assert.equal(join('', '/OPS/images/a.png'), 'OPS/images/a.png')
  assert.equal(join('OPS', 'images/c.jpg?v=1#x'), 'OPS/images/c.jpg')
})
