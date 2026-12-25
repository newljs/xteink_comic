import { zipSync, strToU8 } from 'fflate'

const esc = (v) =>
  String(v)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')

// Fixed-layout EPUB 3: one rendered screen per page, PNG images in spine order.
export function epubBook(shots, { title = '漫画' } = {}) {
  const n = shots.length
  if (!n || n > 65535) throw Error('请将书籍拆分成 1 至 65535 屏')
  const modified = new Date().toISOString().replace(/\.\d+Z$/, 'Z')
  const id = 'urn:moge:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
  const files = {
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">' +
        '<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>' +
        '</rootfiles></container>',
    ),
  }
  const manifest = [
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
  ]
  const spine = []
  const toc = []
  shots.forEach(({ data, width, height }, i) => {
    const k = String(i + 1).padStart(5, '0')
    manifest.push(
      `<item id="p${k}" href="text/p${k}.xhtml" media-type="application/xhtml+xml"/>`,
      `<item id="i${k}" href="images/${k}.png" media-type="image/png"${i ? '' : ' properties="cover-image"'}/>`,
    )
    spine.push(`<itemref idref="p${k}"/>`)
    toc.push(`<li><a href="text/p${k}.xhtml">第 ${i + 1} 屏</a></li>`)
    files[`OEBPS/images/${k}.png`] = data
    files[`OEBPS/text/p${k}.xhtml`] = strToU8(
      '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n' +
        `<html xmlns="http://www.w3.org/1999/xhtml" lang="zh-CN" xml:lang="zh-CN">` +
        `<head><meta charset="UTF-8"/><title>第 ${i + 1} 屏</title>` +
        `<meta name="viewport" content="width=${width}, height=${height}"/>` +
        `<style>html,body{margin:0;padding:0;width:${width}px;height:${height}px;overflow:hidden}img{display:block;width:100%;height:100%}</style>` +
        `</head><body><img src="../images/${k}.png" alt="第 ${i + 1} 屏"/></body></html>`,
    )
  })
  files['OEBPS/nav.xhtml'] = strToU8(
    '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n' +
      `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="zh-CN" xml:lang="zh-CN">` +
      `<head><meta charset="UTF-8"/><title>目录</title></head><body><nav epub:type="toc" id="toc"><h1>目录</h1><ol>${toc.join('')}</ol></nav></body></html>`,
  )
  spine.push('<itemref idref="nav" linear="no"/>')
  const orientation = shots[0].width > shots[0].height ? 'landscape' : 'portrait'
  files['OEBPS/content.opf'] = strToU8(
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
      `<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" prefix="rendition: http://www.idpf.org/vocab/rendition/#">` +
      `<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bookid">${esc(id)}</dc:identifier>` +
      `<dc:title>${esc(title)}</dc:title><dc:language>zh-CN</dc:language>` +
      `<meta property="dcterms:modified">${modified}</meta>` +
      `<meta property="rendition:layout">pre-paginated</meta>` +
      `<meta property="rendition:spread">none</meta>` +
      `<meta property="rendition:orientation">${orientation}</meta></metadata>` +
      `<manifest>${manifest.join('')}</manifest><spine>${spine.join('')}</spine></package>`,
  )
  return new Blob([zipSync(files)], { type: 'application/epub+zip' })
}
