import { unzipSync } from 'fflate'

const imageRe = /\.(png|jpe?g|webp|bmp)$/i
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

const norm = (name) => name.replaceAll('\\', '/').replace(/^\.?\//, '')
function dir(path) {
  const i = path.lastIndexOf('/')
  return i < 0 ? '' : path.slice(0, i)
}
function decode(s) {
  return s.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    const k = e.toLowerCase()
    if (k[0] === '#') {
      const n = k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10)
      return Number.isFinite(n) && n <= 0x10ffff ? String.fromCodePoint(n) : m
    }
    return ENTITIES[k] ?? m
  })
}
function attr(tag, name) {
  const m = tag.match(
    new RegExp('(?<![\\w:-])' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')', 'i'),
  )
  return m ? decode(m[1] ?? m[2]) : ''
}
export function join(base, href) {
  let s = href.split(/[?#]/)[0].replaceAll('\\', '/')
  try {
    s = decodeURIComponent(s)
  } catch {}
  const segs = (s.startsWith('/') ? [] : base.split('/').filter(Boolean)).concat(s.split('/'))
  const out = []
  for (const seg of segs) {
    if (!seg || seg === '.') continue
    if (seg === '..') out.pop()
    else out.push(seg)
  }
  return out.join('/')
}
function imagesIn(html) {
  const body = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '')
  const out = []
  for (const m of body.matchAll(/<(?:img|image)\b[^>]*>/gi)) {
    const tag = m[0]
    const src = attr(tag, 'src') || attr(tag, 'xlink:href') || attr(tag, 'href')
    if (src) out.push(src)
  }
  return out
}
function decodeText(u8) {
  if (u8[0] === 0xff && u8[1] === 0xfe) return new TextDecoder('utf-16le').decode(u8)
  if (u8[0] === 0xfe && u8[1] === 0xff) return new TextDecoder('utf-16be').decode(u8)
  return new TextDecoder('utf-8').decode(u8)
}
function titleOf(html) {
  const m = html.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)
  return m ? decode(m[1].replace(/\s+/g, ' ').trim()) : ''
}

// Returns image paths in spine reading order plus a lazy reader for archive entries.
export function epubPages(bytes) {
  const map = new Map()
  const folded = new Map()
  let sum = 0
  unzipSync(bytes, {
    filter: (e) => {
      const n = norm(e.name)
      if (n && !n.endsWith('/')) {
        map.set(n, e.name)
        folded.set(n.toLowerCase(), n)
      }
      sum += e.originalSize
      if (e.originalSize > 64 * 1024 * 1024 || sum > 1.5 * 1024 ** 3)
        throw Error('EPUB 内容过大，请分卷导入')
      return false
    },
  })
  const locate = (path) => (map.has(path) ? path : folded.get(norm(path).toLowerCase()))
  const data = (path) => {
    const p = locate(path)
    if (!p) return
    const original = map.get(p)
    const out = unzipSync(bytes, { filter: (e) => e.name === original })
    return out[original]
  }
  const text = (path) => {
    const u8 = data(path)
    return u8 ? decodeText(u8) : ''
  }

  const container = text('META-INF/container.xml')
  const rootfile = container.match(/<rootfile\b[^>]*>/i)?.[0] || ''
  let opfPath = attr(rootfile, 'full-path')
  if (opfPath) opfPath = join('', opfPath)
  else opfPath = [...map.keys()].find((n) => /\.opf$/i.test(n)) || ''
  const opf = text(opfPath)
  if (!opf) throw Error('EPUB 缺少包文件')

  const manifest = new Map()
  for (const tag of opf.match(/<item\b[^>]*>/gi) || []) {
    const id = attr(tag, 'id'),
      href = attr(tag, 'href')
    if (!id || !href) continue
    manifest.set(id, {
      path: join(dir(opfPath), href),
      media: attr(tag, 'media-type'),
      cover: /(^|\s)cover-image(\s|$)/.test(attr(tag, 'properties')),
    })
  }
  const spineBlock = opf.match(/<spine\b[^>]*>([\s\S]*?)<\/spine\s*>/i)?.[1] || ''
  const spine = (spineBlock.match(/<itemref\b[^>]*>/gi) || [])
    .filter((tag) => attr(tag, 'linear').toLowerCase() !== 'no')
    .map((tag) => manifest.get(attr(tag, 'idref')))
    .filter(Boolean)

  const pages = [],
    skipped = [],
    seen = new Set()
  const baseName = (path) => path.split('/').pop()
  const add = (path) => {
    if (seen.has(path)) return
    seen.add(path)
    pages.push(path)
  }
  const skip = (name, reason) => skipped.push({ name, reason })
  for (const item of spine) {
    if (imageRe.test(item.path)) {
      if (locate(item.path)) add(item.path)
      else skip(baseName(item.path), '图片缺失')
      continue
    }
    if (/\.svg$/i.test(item.path)) {
      skip(baseName(item.path), 'SVG 矢量图')
      continue
    }
    if (/^image\//i.test(item.media)) {
      skip(baseName(item.path), '不支持的图片格式')
      continue
    }
    if (!/html/i.test(item.media) && !/\.x?html?$/i.test(item.path)) continue
    const html = text(item.path)
    if (!html) {
      skip(baseName(item.path), '页面无法读取')
      continue
    }
    const title = titleOf(html) || baseName(item.path)
    let found = 0,
      missed = 0
    for (const src of imagesIn(html)) {
      if (!src || src.startsWith('#') || /^[a-z][a-z0-9+.-]*:/i.test(src)) continue
      const p = join(dir(item.path), src)
      if (/\.svg$/i.test(p)) {
        skip(title + ' · ' + baseName(p), 'SVG 矢量图')
        missed++
      } else if (!imageRe.test(p)) {
        skip(title + ' · ' + baseName(p), '不支持的图片格式')
        missed++
      } else if (!locate(p)) {
        skip(title + ' · ' + baseName(p), '图片缺失')
        missed++
      } else {
        found++
        add(p)
      }
    }
    if (!found && !missed) skip(title, '无位图图片（文字或矢量页）')
  }
  if (!pages.length) {
    for (const item of manifest.values())
      if (imageRe.test(item.path) && locate(item.path)) add(item.path)
  }
  const cover = [...manifest.values()].find((item) => item.cover)
  if (cover && imageRe.test(cover.path) && locate(cover.path) && !seen.has(cover.path)) {
    seen.add(cover.path)
    pages.unshift(cover.path)
  }
  if (!pages.length) {
    throw Error(
      map.has('META-INF/encryption.xml')
        ? 'EPUB 已加密或受 DRM 保护，无法读取图片'
        : 'EPUB 里没有找到漫画图片',
    )
  }
  return { pages, read: data, skipped }
}
