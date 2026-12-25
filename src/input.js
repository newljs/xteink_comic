import { unzipSync } from 'fflate'
import { canvas } from './panels.js'
import { epubPages } from './epub.js'
const natural = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })
const imageRe = /\.(png|jpe?g|webp|bmp)$/i
const moduleUrl = (src) => URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))
let pdf
async function pdfEntries(file) {
  if (!pdf) {
    const [{ default: pdfSrc }, { default: workerSrc }] = await Promise.all([
      import('pdfjs-dist/legacy/build/pdf.min.mjs'),
      import('pdfjs-dist/legacy/build/pdf.worker.min.mjs'),
    ])
    pdf = await import(moduleUrl(pdfSrc))
    const url = moduleUrl(workerSrc)
    pdf.GlobalWorkerOptions.workerSrc = url
  }
  const task = pdf.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false,
    useSystemFonts: true,
    useWasm: false,
    maxImageSize: 48000000,
  })
  const doc = await task.promise
  if (doc.numPages > 1000) {
    doc.destroy()
    throw Error('PDF 超过 1000 页，请先拆分')
  }
  const dispose = () => doc.destroy()
  return Array.from({ length: doc.numPages }, (_, i) => ({
    name: file.name + ' · ' + (i + 1),
    dispose,
    async load() {
      const p = await doc.getPage(i + 1),
        size = p.getViewport({ scale: 1 })
      const view = p.getViewport({ scale: Math.min(1800 / size.width, 6000 / size.height, 4) })
      const c = canvas(Math.ceil(view.width), Math.ceil(view.height))
      try {
        await p.render({ canvasContext: c.getContext('2d'), viewport: view }).promise
        return c
      } finally {
        p.cleanup()
      }
    },
  }))
}
async function bitmap(blob) {
  const img = await createImageBitmap(blob)
  if (img.width * img.height > 48000000 || Math.max(img.width, img.height) > 60000) {
    img.close()
    throw Error('图片过大，请先拆分或缩小到 4800 万像素以内')
  }
  return img
}
function archive(bytes) {
  const list = [],
    seen = new Set()
  let sum = 0
  unzipSync(bytes, {
    filter: (entry) => {
      const { name, originalSize } = entry
      if (!imageRe.test(name) || /(^|\/)(\.|__MACOSX)/i.test(name)) return false
      if (seen.has(name)) throw Error('压缩包文件重名，请改名后重试')
      seen.add(name)
      sum += originalSize
      if (originalSize > 64 * 1024 * 1024 || sum > 1.5 * 1024 ** 3 || list.length >= 1000)
        throw Error('压缩包内容过大，请分卷导入')
      list.push({
        name,
        load() {
          const files = unzipSync(bytes, { filter: (f) => f.name === name })
          return bitmap(new Blob([files[name]]))
        },
      })
      return false
    },
  })
  if (!list.length) throw Error('压缩包里没有找到漫画图片')
  return list.sort((a, b) => natural.compare(a.name, b.name))
}
async function epubEntries(file) {
  const { pages, read, skipped } = epubPages(new Uint8Array(await file.arrayBuffer()))
  if (pages.length > 1000) throw Error('每本最多导入 1000 页，请分卷')
  return {
    skipped,
    entries: pages.map((path, i) => ({
      name: file.name + ' · ' + (i + 1),
      load() {
        const data = read(path)
        if (!data) return Promise.reject(Error('EPUB 中缺少图片 ' + path))
        return bitmap(new Blob([data]))
      },
    })),
  }
}
export function disposeEntries(entries) {
  for (const fn of new Set(entries.map((entry) => entry.dispose).filter(Boolean))) fn()
}
export async function loadFiles(files) {
  const entries = [],
    skipped = []
  if (files.reduce((s, f) => s + f.size, 0) > 512 * 1024 * 1024)
    throw Error('单次导入请控制在 512 MB 内')
  for (const file of files.sort((a, b) => natural.compare(a.name, b.name))) {
    try {
      if (imageRe.test(file.name)) entries.push({ name: file.name, load: () => bitmap(file) })
      else if (/\.pdf$/i.test(file.name)) entries.push(...(await pdfEntries(file)))
      else if (/\.epub$/i.test(file.name)) {
        const book = await epubEntries(file)
        entries.push(...book.entries)
        for (const item of book.skipped) skipped.push({ file: file.name, ...item })
      } else if (/\.(cbz|zip)$/i.test(file.name))
        entries.push(...archive(new Uint8Array(await file.arrayBuffer())))
      else throw Error('不支持此文件类型')
      if (entries.length > 1000) throw Error('每本最多导入 1000 页，请分卷')
    } catch (e) {
      disposeEntries(entries)
      throw Error(file.name + ' 读取失败，检查是否加密或损坏。' + e.message)
    }
  }
  entries.skipped = skipped
  return entries
}
