import {
  createIcons,
  Pencil,
  CircleHelp,
  FolderOpen,
  Download,
  Files,
  Scan,
  Undo2,
  Redo2,
  SquareDashedMousePointer,
  Trash2,
  Tablet,
  Columns2,
  Maximize2,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  ScanLine,
  SlidersHorizontal,
  RotateCcw,
  MonitorSmartphone,
  RectangleHorizontal,
  RectangleVertical,
  Bookmark,
  ShieldCheck,
  Keyboard,
  X,
  ListChecks,
  Lightbulb,
  House,
  BookOpen,
} from 'lucide'
import { zipSync, strToU8 } from 'fflate'
import sample from './cloud.png'
import { book } from './xtc.js'
import { epubBook } from './epubWrite.js'
import { encodePng } from './png.js'
import { encodeBmp } from './bmp.js'
import { buildReport } from './report.js'
import { quickFixes, quickFix } from './advice.js'
import {
  listProjects,
  getProject,
  putProject,
  putSources,
  getSources,
  deleteProject,
  putResult,
  getResult,
  deleteResult,
  newProjectId,
  newResultId,
  makeProjectRecord,
  restorePage,
  sourceBatches,
  restoreSource,
  stamp,
} from './projects.js'
import { presets, defaults, sanitizeSettings } from './settings.js'
import { analyze, raster, canvas, clamp, rotateBox } from './panels.js'
import { render, white } from './render.js'
import { loadFiles } from './input.js'

const $ = (id) => document.getElementById(id)
const nextTick = () => new Promise((resolve) => setTimeout(resolve, 0))
const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
createIcons({
  icons: {
    Pencil,
    CircleHelp,
    FolderOpen,
    Download,
    Files,
    Scan,
    Undo2,
    Redo2,
    SquareDashedMousePointer,
    Trash2,
    Tablet,
    Columns2,
    Maximize2,
    ChevronLeft,
    ChevronRight,
    LayoutGrid,
    ScanLine,
    SlidersHorizontal,
    RotateCcw,
    MonitorSmartphone,
    RectangleHorizontal,
    RectangleVertical,
    Bookmark,
    ShieldCheck,
    Keyboard,
    X,
    ListChecks,
    Lightbulb,
    House,
    BookOpen,
  },
})
let s = { ...defaults }
try {
  s = sanitizeSettings(JSON.parse(localStorage.getItem('moge-v1')))
} catch {}
let pages = [],
  pi = 0,
  bi = 0,
  source,
  comparison = false,
  adding = false,
  dirty = false,
  busy = false,
  cancel = false
let undo = [],
  redo = [],
  toastTimer,
  paintJob,
  drag,
  version = 0
let project = null,
  pendingSave = false,
  persistTimer,
  persistWarned = false,
  sourcesDirty = false,
  homeProjects = []
const current = () => pages[pi],
  boxes = () => current().boxes
const visiblePages = () => pages.filter((p) => !p.excluded)
const pageIssues = (p) => {
  if (p.excluded || p.confirmed) return []
  const list = []
  if (p.hint) list.push({ box: 0, message: p.hint })
  if (p.issues?.length) list.push(...p.issues)
  else if (p.warning) list.push({ box: 0, message: p.warning })
  return list
}
const reviewPages = () =>
  pages.map((p, i) => ({ page: p, index: i, issues: pageIssues(p) })).filter((x) => x.issues.length)
const total = () => visiblePages().reduce((n, p) => n + p.boxes.length, 0)
const pos = () => {
  if (!pages.length || current().excluded) return 0
  let n = 0
  for (const p of pages) {
    if (p === current()) return n + bi + 1
    if (!p.excluded) n += p.boxes.length
  }
  return 0
}
function rotateImage(img, turns) {
  turns = ((turns % 4) + 4) % 4
  if (!turns) return img
  const w = img.width,
    h = img.height
  const c = turns % 2 ? canvas(h, w) : canvas(w, h)
  const ctx = c.getContext('2d')
  ctx.translate(c.width / 2, c.height / 2)
  ctx.rotate((turns * Math.PI) / 2)
  ctx.drawImage(img, -w / 2, -h / 2)
  return c
}
async function loadPageImage(p) {
  if (p === current()) return { img: source, release: () => {} }
  const raw = await p.entry.load()
  const img = rotateImage(raw, p.rotate || 0)
  return {
    img,
    release: () => {
      if (img !== raw) release(raw)
      release(img)
    },
  }
}
function newProject(name, sources = []) {
  const now = Date.now()
  return { id: newProjectId(), name, createdAt: now, updatedAt: now, sources, exports: [], thumb: '' }
}
async function persistNow() {
  if (!project || !pages.length) {
    pendingSave = false
    return
  }
  clearTimeout(persistTimer)
  if (!project.thumb && source) {
    try {
      project.thumb = raster(source, 220).toDataURL('image/jpeg', 0.7)
    } catch {}
  }
  const title = $('title').value.trim() || project.name
  const rec = makeProjectRecord({ project, title, settings: s, pi, bi, pages })
  try {
    if (sourcesDirty) {
      await putSources(project.id, sourceBatches(project.sources))
      sourcesDirty = false
    }
    await putProject(rec)
    project.updatedAt = rec.updatedAt
    pendingSave = false
    if (document.body.classList.contains('home')) renderProjects().catch(() => {})
  } catch (e) {
    console.warn(e)
    if (!persistWarned) {
      persistWarned = true
      toast('项目保存失败，可能超出浏览器存储空间')
    }
  }
}
function schedulePersist() {
  if (!project || !pages.length) return
  pendingSave = true
  clearTimeout(persistTimer)
  persistTimer = setTimeout(() => persistNow().catch(() => {}), 500)
}
async function flushPersist() {
  clearTimeout(persistTimer)
  if (project && pages.length) await persistNow()
  else pendingSave = false
}
async function demoEntries() {
  const image = new Image()
  image.src = sample
  await image.decode()
  return [{ name: '飞往云岛', load: () => createImageBitmap(image) }]
}
function projectCard(p) {
  const summary = p.summary || {
    originalPages: (p.pages || []).length,
    excludedPages: 0,
    screens: 0,
  }
  const exports = p.exports || []
  const rows = exports.length
    ? exports
        .map(
          (x) =>
            '<div class="pexport"><span>' +
            esc(stamp(x.at) + ' · ' + String(x.format || '').toUpperCase() + ' · ' + x.screens + ' 屏 · ' + (x.name || '')) +
            '</span>' +
            (x.report ? '<button class="border" data-report="' + esc(x.id) + '">映射</button>' : '') +
            (x.stored
              ? '<button class="border" data-result="' + esc(x.id) + '">下载</button>'
              : '<em>文件未保留</em>') +
            '</div>',
        )
        .join('')
    : '<div class="pexport muted">暂无导出记录</div>'
  return (
    '<article class="project">' +
    '<div class="pcover">' +
    (p.thumb ? '<img alt="" src="' + esc(p.thumb) + '">' : '暂无封面') +
    '</div>' +
    '<div class="pbody"><h3>' +
    esc(p.name || '未命名项目') +
    '</h3>' +
    '<p class="pmeta">' +
    summary.originalPages +
    ' 原页 · ' +
    summary.screens +
    ' 屏' +
    (summary.excludedPages ? ' · 已排除 ' + summary.excludedPages + ' 页' : '') +
    '</p>' +
    '<p class="pmeta">更新于 ' +
    esc(stamp(p.updatedAt)) +
    '</p>' +
    '<div class="pexports">' +
    rows +
    '</div></div>' +
    '<div class="pactions"><button class="primary" data-open="' +
    esc(p.id) +
    '">打开项目</button><button class="border" data-del="' +
    esc(p.id) +
    '">删除</button></div>' +
    '</article>'
  )
}
async function renderProjects() {
  const box = $('projectList')
  try {
    homeProjects = await listProjects()
  } catch (e) {
    homeProjects = []
    box.innerHTML = '<div class="empty">无法读取本地项目存储：' + esc(e.message) + '</div>'
    return
  }
  box.innerHTML = homeProjects.length
    ? homeProjects.map(projectCard).join('')
    : '<div class="empty">还没有项目。点击右上角「新建项目」导入漫画、PDF 或 EPUB，或先载入示例漫画。</div>'
}
function showWorkbench() {
  document.body.classList.remove('home')
}
async function showHome() {
  if (busy) return
  try {
    await flushPersist()
  } catch {}
  document.body.classList.add('home')
  await renderProjects()
}
async function openProject(record) {
  if (busy || !record) return
  busy = true
  progress('打开项目')
  const loaded = []
  try {
    const stored = await getSources(record.id)
    const batches = []
    const sources = record.sources || []
    for (const [i, meta] of sources.entries()) {
      await step('读取源文件 ' + (i + 1) + ' / ' + sources.length, i, Math.max(1, sources.length))
      if (meta.demo) {
        batches.push(await demoEntries())
      } else {
        const src = restoreSource(meta, stored[i])
        if (!src.files.length) {
          batches.push([])
          continue
        }
        const entries = await loadFiles([...src.files])
        loaded.push(...entries)
        batches.push(entries)
      }
    }
    const pagesNew = []
    for (const saved of record.pages || []) {
      const entry = batches[saved.sourceIndex || 0]?.[saved.entryIndex]
      if (entry) pagesNew.push(restorePage(saved, entry))
    }
    if (!pagesNew.length) throw Error('项目里的原页无法读取，源文件可能已丢失')
    const targetPi = Math.min(Math.max(0, record.pi || 0), pagesNew.length - 1)
    const target = pagesNew[targetPi]
    const raw = await target.entry.load()
    const img = rotateImage(raw, target.rotate || 0)
    if (img !== raw) release(raw)
    const old = pages
    dispose(old)
    release(source)
    source = img
    pages = pagesNew
    pi = targetPi
    bi = Math.min(Math.max(0, record.bi || 0), Math.max(0, pagesNew[pi].boxes.length - 1))
    s = sanitizeSettings(record.settings)
    sourcesDirty = false
    persistWarned = false
    project = {
      id: record.id,
      name: record.name,
      createdAt: record.createdAt || Date.now(),
      updatedAt: record.updatedAt || Date.now(),
      sources: sources.map((meta, i) => restoreSource(meta, stored[i])),
      exports: record.exports || [],
      thumb: record.thumb || '',
    }
    $('title').value = record.title || record.name || ''
    $('example').hidden = !sources.some((x) => x.demo)
    undo = []
    redo = []
    dirty = false
    pendingSave = false
    comparison = false
    sync()
    showWorkbench()
    refresh()
    $('modal').close()
    toast('已打开项目「' + project.name + '」')
  } catch (e) {
    dispose(loaded.map((entry) => ({ entry })))
    report(e)
  } finally {
    busy = false
  }
}
async function recordExport(info) {
  if (!project) return
  const id = newResultId()
  let stored = false
  try {
    await putResult({ id, projectId: project.id, blob: info.blob, name: info.name, format: info.format })
    stored = true
  } catch (e) {
    console.warn('导出结果未保留', e)
  }
  project.exports = [
    { id, at: Date.now(), name: info.name, format: info.format, scope: info.scope, screens: info.screens, size: info.size, stored, report: info.report },
    ...(project.exports || []),
  ]
  for (const old of project.exports.slice(20)) {
    if (old.stored) {
      old.stored = false
      await deleteResult(old.id).catch(() => {})
    }
  }
  persistWarned = false
  await persistNow()
}

function toast(t) {
  clearTimeout(toastTimer)
  $('toast').textContent = t
  $('toast').hidden = false
  toastTimer = setTimeout(() => ($('toast').hidden = true), 3100)
}
function modal(title, html, reader = false) {
  $('body').onclick = null
  $('modalTitle').textContent = title
  $('body').innerHTML = html
  $('modal').classList.toggle('reader', reader)
  if (!$('modal').open) $('modal').showModal()
}
function close() {
  if (busy) cancel = true
  else $('modal').close()
}
$('close').onclick = close
$('modal').oncancel = (e) => {
  if (busy) {
    e.preventDefault()
    cancel = true
  }
}
$('modal').onclick = (e) => {
  if (e.target === $('modal') && !$('body').contains(e.target)) close()
}
function progress(title) {
  busy = true
  cancel = false
  modal(
    title,
    '<div id="step">准备中…</div><progress id="progress"></progress><div class="actions"><button id="cancel" class="border">取消</button></div>',
  )
  $('cancel').onclick = close
}
async function step(t, n, max) {
  $('step').textContent = t
  $('progress').max = max
  $('progress').value = n
  await nextTick()
  if (cancel) throw Error('操作已取消')
}
function report(e) {
  if (e.message === '操作已取消') {
    toast(e.message)
    $('modal').close()
    return
  }
  console.error(e)
  modal('操作未完成', '<p>' + esc(e.message) + '</p>原稿和上次的编辑结果已保留。')
}
function release(img) {
  if (img?.close) img.close()
  else if (img) img.width = 1
}
function dispose(list) {
  // Group PDF page loaders belonging to the same document.
  const docs = new Set(list.map((p) => p.entry.dispose).filter(Boolean))
  for (const fn of docs) fn()
}
async function openBook(entries, title, demo = false, append = false, sourceIndex = 0) {
  const result = [],
    failed = []
  let first
  try {
    for (const [i, entry] of entries.entries()) {
      if (!demo)
        await step(
          '正在识别 ' + (i + 1) + ' / ' + entries.length + ' · ' + entry.name,
          i,
          entries.length,
        )
      try {
        const img = await entry.load()
        try {
          const analysis = analyze(img, s)
          result.push({
            entry,
            ...analysis,
            manual: false,
            rotate: 0,
            excluded: false,
            hint: '',
            confirmed: false,
            sourceIndex,
            entryIndex: i,
          })
          if (!first) first = img
          else release(img)
        } catch (e) {
          release(img)
          throw e
        }
      } catch (e) {
        failed.push({ entry, name: entry.name, error: e.message })
      }
    }
    const seen = new Map()
    if (append)
      pages.forEach((p, i) => {
        if (!p.excluded && p.stats && !p.stats.blank && !p.stats.dark) seen.set(p.stats.hash, i)
      })
    result.forEach((p, i) => {
      const idx = (append ? pages.length : 0) + i
      if (p.stats?.blank) p.hint = '疑似空白页'
      else if (p.stats?.dark) p.hint = '疑似纯黑页'
      else if (p.stats?.hash) {
        const prev = seen.get(p.stats.hash)
        if (prev != null) p.hint = '疑似与第 ' + (prev + 1) + ' 页重复'
        else seen.set(p.stats.hash, idx)
      }
    })
    if (cancel) throw Error('操作已取消')
    if (!result.length) {
      const e = failed[0]
      throw Error(
        failed.length === 1
          ? e.name + ' 无法读取。' + e.error
          : '全部 ' + failed.length + ' 页无法读取。' + e.name + '：' + e.error,
      )
    }
  } catch (e) {
    release(first)
    dispose(entries.map((entry) => ({ entry })))
    throw e
  }
  const used = new Set(result.map((page) => page.entry.dispose).filter(Boolean))
  for (const fn of new Set(failed.map((item) => item.entry.dispose).filter(Boolean)))
    if (!used.has(fn)) fn()
  const old = pages
  if (!append) dispose(old)
  version++
  release(source)
  source = first
  pages = append ? [...old, ...result] : result
  pi = append ? old.length : 0
  bi = 0
  if (!append) $('title').value = title
  $('example').hidden = !demo
  undo = []
  redo = []
  dirty = append
  comparison = false
  refresh()
  return { imported: result.length, failed: failed.map(({ name, error }) => ({ name, error })) }
}
async function importFiles(fileList, append = false) {
  const files = Array.from(fileList)
  if (!files.length || busy) return
  const isAppend = !!(append && project && pages.length)
  if (!isAppend) await flushPersist()
  progress('导入漫画')
  let target = null,
    prev = null
  try {
    const entries = await loadFiles(files)
    if (!entries.length) throw Error('请选择漫画文件')
    const title = files[0].name.replace(/\.[^.]+$/, '')
    prev = project
    target = isAppend ? project : newProject(title)
    target.sources.push({ files: [...files] })
    const sourceIndex = target.sources.length - 1
    let res
    try {
      res = await openBook(entries, title, false, isAppend, sourceIndex)
    } catch (e) {
      target.sources.pop()
      target = null
      throw e
    }
    project = target
    sourcesDirty = true
    persistWarned = false
    showWorkbench()
    fit()
    await persistNow()
    $('modal').close()
    const skipped = entries.skipped || [],
      failed = res.failed
    if (!skipped.length && !failed.length) {
      toast('已导入 ' + res.imported + ' 页，共 ' + total() + ' 屏')
      return
    }
    const rows = [
      ...failed.map((x) => esc(x.name) + ' — 读取失败：' + esc(x.error)),
      ...skipped.map((x) => esc(x.file + ' · ' + x.name) + ' — ' + esc(x.reason)),
    ]
    const shown = rows.slice(0, 50)
    const counts = []
    if (failed.length) counts.push('失败 ' + failed.length + ' 页')
    if (skipped.length) counts.push('跳过 ' + skipped.length + ' 项')
    modal(
      '已导入 ' + res.imported + ' 页，' + counts.join('，'),
      '<p>当前共 ' +
        total() +
        ' 屏。' +
        (failed.length
          ? skipped.length
            ? '部分内容未加入原页：'
            : '以下页面无法读取，未加入原页：'
          : '以下页面没有可用的位图图片，未加入原页：') +
        '</p><div class="note" style="max-height:38vh;overflow:auto;overflow-wrap:anywhere">' +
        shown.map((row) => '<div>' + row + '</div>').join('') +
        (rows.length > shown.length ? '<div>…另有 ' + (rows.length - shown.length) + ' 项</div>' : '') +
        '</div><div class="actions"><button class="primary" id="skipOk">知道了</button></div>',
    )
    $('skipOk').onclick = close
  } catch (e) {
    if (target && target !== prev && !pages.length) project = prev
    report(e)
  } finally {
    busy = false
  }
}
let appendFiles = false
$('import').onclick = () => {
  modal(
    '导入漫画',
    '<div id="zone"><strong>点击选择文件，或拖到这里</strong><br>JPG、PNG、WebP、BMP、ZIP、CBZ、EPUB、PDF</div><p>可多选，图片按文件名自然排序。每次最多 1000 页、512 MB，文件仅在本机处理。</p><label class="row appendRow">追加到当前书末尾<input type="checkbox" id="append"></label><div class="note">新建书籍会替换当前内容。离开前请先导出需要保留的编辑结果。</div><div class="actions"><button id="demo" class="border">载入示例漫画</button><button id="pick" class="primary">选择文件</button></div>',
  )
  $('pick').onclick = $('zone').onclick = () => {
    appendFiles = $('append').checked && !document.body.classList.contains('home')
    $('files').click()
  }
  $('demo').onclick = () => {
    if (document.body.classList.contains('home') || !dirty || confirm('载入示例会替换当前书稿，继续吗？')) {
      close()
      demo()
    }
  }
}
$('files').onchange = (e) => {
  importFiles(e.target.files, appendFiles)
  e.target.value = ''
}
let depth = 0
window.ondragenter = (e) => {
  if (e.dataTransfer.types.includes('Files') && !busy) {
    e.preventDefault()
    depth++
    if (!$('modal').open) $('drop').hidden = false
  }
}
window.ondragleave = () => {
  if (--depth <= 0) {
    depth = 0
    $('drop').hidden = true
  }
}
window.ondragover = (e) => e.preventDefault()
window.ondrop = (e) => {
  e.preventDefault()
  depth = 0
  $('drop').hidden = true
  const home = document.body.classList.contains('home')
  const append = !home && $('append')?.checked && $('modal').open
  if (!e.dataTransfer.files.length || busy) return
  if (!home && !append && dirty && !confirm('导入新漫画将替换当前编辑内容，继续吗？')) return
  importFiles(e.dataTransfer.files, append)
}

function snapshot() {
  return {
    s: { ...s },
    pi,
    bi,
    pages: pages.map((p) => ({ ...p, boxes: p.boxes.map((b) => b.slice()) })),
  }
}
function save() {
  undo.push(snapshot())
  if (undo.length > 32) undo.shift()
  redo = []
  dirty = true
  schedulePersist()
}
async function history(from, to) {
  if (!from.length || busy) return
  const other = from.pop(),
    prev = other.pages[other.pi],
    here = current(),
    changed = prev.entry !== here.entry || (prev.rotate || 0) !== (here.rotate || 0)
  to.push(snapshot())
  ;({ s, pi, bi, pages } = other)
  sync()
  if (changed) await jump(pi, bi)
  else refresh()
  schedulePersist()
}
$('undo').onclick = () => history(undo, redo)
$('redo').onclick = () => history(redo, undo)
async function jump(i, j = 0) {
  if (i < 0 || i >= pages.length || busy) return
  const mark = ++version
  busy = true
  try {
    const p = pages[i]
    const raw = await p.entry.load()
    const img = rotateImage(raw, p.rotate || 0)
    if (mark !== version) {
      if (img !== raw) release(raw)
      release(img)
      return
    }
    release(source)
    if (img !== raw) release(raw)
    source = img
    pi = i
    bi = Math.max(0, j)
    refresh()
  } catch (e) {
    report(e)
  } finally {
    busy = false
  }
}
async function jumpAdjacent(d) {
  let i = pi + d
  while (i >= 0 && i < pages.length && pages[i].excluded) i += d
  if (i < 0 || i >= pages.length) return
  await jump(i, d < 0 ? pages[i].boxes.length - 1 : 0)
}
function turn(d) {
  if (busy || !pages.length || current().excluded) return
  const j = bi + d
  if (j >= 0 && j < boxes().length) {
    select(j)
    return
  }
  let i = pi + d
  while (i >= 0 && i < pages.length && pages[i].excluded) i += d
  if (i < 0 || i >= pages.length) return
  jump(i, d < 0 ? pages[i].boxes.length - 1 : 0)
}
$('prev').onclick = () => turn(-1)
$('next').onclick = () => turn(1)
$('prevPage').onclick = () => jumpAdjacent(-1)
$('nextPage').onclick = () => jumpAdjacent(1)
function select(j) {
  bi = j
  document.querySelectorAll('.thumb').forEach((el, k) => el.classList.toggle('active', k === j))
  document.querySelector('.thumb.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  updateBoxes()
  updateStatus()
  preview()
}
function fit() {
  if (!source) return
  const w = $('paperArea').clientWidth - 50,
    h = $('paperArea').clientHeight - 28,
    k = Math.min(w / source.width, h / source.height)
  Object.assign($('paper').style, { width: source.width * k + 'px', height: source.height * k + 'px' })
}
new ResizeObserver(fit).observe($('paperArea'))
function drawTo(el, img) {
  el.width = img.width
  el.height = img.height
  el.getContext('2d').drawImage(img, 0, 0)
}
function refresh() {
  adding = false
  setDraw()
  if (!source) return
  bi = Math.min(bi, boxes().length - 1)
  drawTo($('original'), raster(source, 1400))
  fit()
  $('thumbs').replaceChildren()
  boxes().forEach(([x, y, r, b], i) => {
    const el = document.createElement('button')
    el.className = 'thumb'
    el.title = '第 ' + (i + 1) + ' 格 · 拖动可调序'
    const c = canvas(
      170,
      clamp(Math.round((170 * (b - y) * source.height) / ((r - x) * source.width)), 12, 400),
    )
    c.getContext('2d').drawImage(
      source,
      x * source.width,
      y * source.height,
      (r - x) * source.width,
      (b - y) * source.height,
      0,
      0,
      c.width,
      c.height,
    )
    const num = document.createElement('span')
    num.textContent = i + 1
    el.append(c, num)
    el.onclick = () => select(i)
    el.draggable = true
    el.ondragstart = (e) => e.dataTransfer.setData('text/x-moge', String(i))
    el.ondrop = (e) => {
      const id = e.dataTransfer.getData('text/x-moge')
      if (!id || +id === i) return
      e.preventDefault()
      save()
      boxes().splice(i, 0, boxes().splice(+id, 1)[0])
      bi = i
      manual()
      refresh()
    }
    $('thumbs').append(el)
  })
  select(bi)
}
function updateStatus() {
  const p = current()
  $('count').textContent = boxes().length
  $('toPage').textContent = '原页 ' + (pi + 1) + ' / ' + pages.length
  $('pagesLabel').textContent = '原页管理'
  $('position').textContent = p.excluded ? '已排除' : '第 ' + pos() + ' / ' + total() + ' 屏'
  $('prev').disabled = p.excluded || pos() <= 1
  $('next').disabled = p.excluded || pos() >= total()
  let prev = pi - 1
  while (prev >= 0 && pages[prev].excluded) prev--
  let next = pi + 1
  while (next < pages.length && pages[next].excluded) next++
  $('prevPage').disabled = prev < 0
  $('nextPage').disabled = next >= pages.length
  $('delete').disabled = boxes().length < 2 || p.excluded
  $('undo').disabled = !undo.length
  $('redo').disabled = !redo.length
  const excluded = pages.length - visiblePages().length
  $('info').textContent =
    pages.length +
    ' 原页 · ' +
    total() +
    ' 屏' +
    (excluded ? '　已排除 ' + excluded + ' 页' : '') +
    '　' +
    (p.excluded
      ? '当前页已排除'
      : p.manual
        ? '已手调 · 保留分镜'
        : '原图 ' + source.width + ' × ' + source.height)
  $('spec').textContent =
    'X4　' + (s.land ? '800 × 480' : '480 × 800') + '　' + (s.four ? 'XTCH · 四级灰阶' : 'XTC · 黑白')
  const warn = p.excluded ? '' : [p.hint, p.warning].filter(Boolean).join('；')
  $('warning').hidden = !warn
  $('warning').textContent = warn
  const reviews = reviewPages().length
  $('reviewCount').textContent = reviews || ''
  $('review').title = reviews ? '待复核 ' + reviews + ' 页' : '查看待复核页面'
}
function drawMask() {
  const m = $('mask')
  if (!m) return
  if (!source || !pages.length || !current().manual || current().excluded) {
    m.style.display = 'none'
    return
  }
  m.style.display = 'block'
  const w = 480,
    h = Math.max(1, Math.round((480 * source.height) / source.width))
  if (m.width !== w || m.height !== h) {
    m.width = w
    m.height = h
  }
  const ctx = m.getContext('2d')
  ctx.clearRect(0, 0, w, h)
  ctx.fillStyle = 'rgba(20,24,20,.28)'
  ctx.fillRect(0, 0, w, h)
  ctx.globalCompositeOperation = 'destination-out'
  for (const [x, y, r, b] of boxes()) ctx.fillRect(x * w, y * h, (r - x) * w, (b - y) * h)
  ctx.globalCompositeOperation = 'source-over'
}
function updateBoxes() {
  const dirs = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
  $('boxes').innerHTML = boxes()
    .map(([x, y, r, b], i) => {
      const handles =
        i === bi
          ? dirs
              .map((d) => {
                const left = d.includes('w') ? 0 : d.includes('e') ? 100 : 50
                const top = d.startsWith('n') ? 0 : d.startsWith('s') ? 100 : 50
                return (
                  '<i data-corner="' +
                  d +
                  '" style="left:' +
                  left +
                  '%;top:' +
                  top +
                  '%;cursor:' +
                  d +
                  '-resize"></i>'
                )
              })
              .join('')
          : ''
      return (
        '<div data-box="' +
        i +
        '" class="rect ' +
        (i === bi ? 'current' : '') +
        '" style="left:' +
        x * 100 +
        '%;top:' +
        y * 100 +
        '%;width:' +
        (r - x) * 100 +
        '%;height:' +
        (b - y) * 100 +
        '%"><b>' +
        (i + 1) +
        '</b>' +
        handles +
        '</div>'
      )
    })
    .join('')
  drawMask()
}
function preview() {
  cancelAnimationFrame(paintJob)
  paintJob = requestAnimationFrame(() => {
    const { preview: img } = render(source, comparison ? white : boxes()[bi], s)
    $('device').classList.toggle('land', s.land)
    drawTo($('screen'), img)
    $('compare').classList.toggle('active', comparison)
    if ($('readerImage')) {
      drawTo($('readerImage'), img)
      $('readerPos').textContent = $('position').textContent
    }
  })
}
$('compare').onclick = () => {
  comparison = !comparison
  preview()
  toast(comparison ? '整页对照 · 再点一次返回分镜' : '已返回分镜预览')
}
function manual() {
  const p = current()
  p.manual = true
  p.warning = ''
  p.issues = []
  p.confirmed = false
  comparison = false
}
$('edit').onclick = () => {
  const list = boxes(),
    [x, y, r, b] = list[bi],
    mx = (x + r) / 2,
    my = (y + b) / 2
  const last = bi === list.length - 1
  modal(
    '编辑第 ' + (bi + 1) + ' 格',
    '<p>仅修改当前原页。拖动四边或角点可调整单边，合并会保留两个框之间的全部内容。</p><div id="ops"></div>',
  )
  function action(label, disabled, fn) {
    const btn = document.createElement('button')
    btn.className = 'border'
    btn.textContent = label
    btn.disabled = disabled
    btn.onclick = () => {
      save()
      manual()
      fn()
      close()
      refresh()
    }
    $('ops').append(btn)
  }
  action('上下拆分', (b - y) * source.height < 8, () => list.splice(bi, 1, [x, y, r, my], [x, my, r, b]))
  action('左右拆分', (r - x) * source.width < 8, () => {
    const pair = [
      [x, y, mx, b],
      [mx, y, r, b],
    ]
    list.splice(bi, 1, ...(s.rtl ? pair.reverse() : pair))
  })
  action('与下一格合并', last, () => {
    const [l, t, u, v] = list[bi + 1]
    list.splice(bi, 2, [Math.min(l, x), Math.min(t, y), Math.max(u, r), Math.max(v, b)])
  })
  action('复制当前格', false, () => {
    list.splice(bi + 1, 0, [x, y, r, b])
    bi++
  })
  action(
    '首屏加整页概览',
    list[0].every((v, i) => v === white[i]),
    () => {
      list.unshift(white.slice())
      bi = 0
    },
  )
  for (const d of [-1, 1])
    action(d < 0 ? '提前一格' : '推后一格', d < 0 ? !bi : last, () => {
      list.splice(bi + d, 0, list.splice(bi, 1)[0])
      bi += d
    })
  action('本页改为分段', false, () => {
    Object.assign(current(), analyze(source, { ...s, mode: 'strip' }))
    bi = 0
  })
  action('本页保留全图', false, () => {
    current().boxes = [white.slice()]
    bi = 0
  })
}
function point(e) {
  const a = $('paper').getBoundingClientRect()
  return [clamp((e.clientX - a.left) / a.width, 0, 1), clamp((e.clientY - a.top) / a.height, 0, 1)]
}
function setDraw() {
  $('draw').classList.toggle('active', adding)
  $('boxes').classList.toggle('drawing', adding)
}
$('draw').onclick = () => {
  adding = !adding
  setDraw()
  if (adding) toast('在原稿上拖出新框，按 Esc 取消')
}
$('boxes').onpointerdown = (e) => {
  if (e.button || busy) return
  const target = e.target.closest('[data-box]'),
    corner = e.target.dataset.corner
  if (!adding && !target) return
  e.preventDefault()
  if (!adding) select(+target.dataset.box)
  drag = { start: point(e), orig: boxes()[bi].slice(), corner, adding }
  $('boxes').setPointerCapture(e.pointerId)
}
$('boxes').onpointermove = (e) => {
  if (!drag) return
  const [x, y] = point(e),
    [a, b] = drag.start,
    [l, t, r, d] = drag.orig,
    k = drag.corner
  if (!drag.moved) {
    if (Math.abs(x - a) + Math.abs(y - b) < 0.008) return
    save()
    drag.moved = true
    manual()
    if (drag.adding) {
      bi++
      boxes().splice(bi, 0, white)
    }
  }
  const dx = clamp(x - a, -l, 1 - r),
    dy = clamp(y - b, -t, 1 - d)
  if (drag.adding) boxes()[bi] = [Math.min(a, x), Math.min(b, y), Math.max(a, x), Math.max(b, y)]
  else if (k)
    boxes()[bi] = [
      k.includes('w') ? Math.min(x, r - 0.015) : l,
      k.includes('n') ? Math.min(y, d - 0.005) : t,
      k.includes('e') ? Math.max(x, l + 0.015) : r,
      k.includes('s') ? Math.max(y, t + 0.005) : d,
    ]
  else boxes()[bi] = [l + dx, t + dy, r + dx, d + dy]
  updateBoxes()
  if (valid()) preview()
}
function valid() {
  const [l, t, r, d] = boxes()[bi]
  return (r - l) * source.width >= 2 && (d - t) * source.height >= 2
}
$('boxes').onlostpointercapture = () => {
  if (drag?.moved) {
    if (!valid()) history(undo, redo)
    else refresh()
    schedulePersist()
  }
  drag = null
}
$('delete').onclick = () => {
  if (boxes().length > 1) {
    save()
    boxes().splice(bi, 1)
    manual()
    current().warning = '已移除分镜，请核对画面是否完整'
    refresh()
  }
}
async function analyzeAll(force = false) {
  if (!source) return
  const list = force ? [current()] : pages.filter((p) => !p.manual && !p.excluded)
  if (force && current().manual && !confirm('重新识别会替换本页手动分镜，继续吗？')) return
  const next = []
  if (list.length > 1) progress('更新全书分镜')
  try {
    for (const [i, p] of list.entries()) {
      if (list.length > 1) await step('识别第 ' + (i + 1) + ' / ' + list.length + ' 页', i, list.length)
      let img, own = false
      if (p === current()) img = source
      else {
        const raw = await p.entry.load()
        img = rotateImage(raw, p.rotate || 0)
        if (img !== raw) release(raw)
        own = true
      }
      try {
        next.push(analyze(img, s))
      } finally {
        if (own) release(img)
      }
    }
    if (force) save()
    next.forEach((v, i) => Object.assign(list[i], v, { manual: false, confirmed: false }))
    if (list.includes(current())) bi = 0
    if (!force && list.length && list.length < pages.length)
      toast('已保留手动分镜，可点「重新识别」单独更新当前页')
    if (list.length > 1) $('modal').close()
    refresh()
    schedulePersist()
  } catch (e) {
    if (!force) {
      busy = false
      await history(undo, redo)
    }
    report(e)
  } finally {
    busy = false
  }
}
$('reanalyze').onclick = () => analyzeAll(true)
function change(key, value) {
  if (busy || s[key] === value) return
  save()
  s[key] = value
  if (key === 'preset') Object.assign(s, presets[value])
  if (['four', 'dither', 'smooth', 'protect'].includes(key)) s.preset = 'custom'
  sync()
  if (['mode', 'rtl', 'trim', 'overlap', 'land'].includes(key)) analyzeAll()
  else {
    updateStatus()
    preview()
  }
}
const sliders = [
  ['brightness', '亮度', -100, 100],
  ['contrast', '对比度', -100, 100],
  ['shadow', '暗部提亮', 0, 100],
  ['sharp', '锐化', 0, 100],
  ['threshold', '黑白阈值', 1, 254],
  ['margin', '边距 px', 0, 32],
  ['overlap', '重叠 %', 0, 20],
]
for (const [id, label, min, max] of sliders) {
  const parent = $(['margin', 'overlap'].includes(id) ? id + 'Bar' : 'ranges')
  const el = document.createElement('div')
  el.className = 'slider'
  el.id = id + 'Slider'
  el.innerHTML =
    '<label for="' +
    id +
    '">' +
    label +
    '</label><input id="' +
    id +
    '" type="range" min="' +
    min +
    '" max="' +
    max +
    '"><output id="' +
    id +
    'Val"></output>'
  parent.append(el)
  let sliding = false
  $(id).oninput = () => {
    if (!sliding) save()
    sliding = true
    s[id] = +$(id).value
    if (!['margin', 'overlap'].includes(id)) s.preset = 'custom'
    sync()
    updateStatus()
    preview()
  }
  $(id).onchange = () => {
    sliding = false
    if (id === 'overlap') analyzeAll()
  }
}
function sync() {
  for (const [key] of sliders) {
    const input = $(key)
    input.value = s[key]
    $(key + 'Val').textContent = (+input.min < 0 && s[key] > 0 ? '+' : '') + s[key]
    input.style.setProperty('--at', (100 * (input.value - input.min)) / (input.max - input.min) + '%')
  }
  for (const k of ['mode', 'four', 'land'])
    for (const btn of $(k).children) {
      const value = k === 'mode' ? btn.dataset.val : !!+btn.dataset.val
      btn.classList.toggle('active', s[k] === value)
      btn.onclick = () => change(k, value)
    }
  for (const k of ['rtl', 'dither', 'preset']) {
    $(k).value = k === 'rtl' ? +s[k] : s[k]
    $(k).onchange = () => change(k, k === 'rtl' ? !!+$(k).value : $(k).value)
  }
  for (const k of ['protect', 'trim', 'smooth', 'flip']) {
    $(k).checked = s[k]
    $(k).onchange = () => change(k, $(k).checked)
  }
  $('thresholdSlider').hidden = s.four
  $('flipRow').hidden = !s.land
}
$('save').onclick = () => {
  try {
    localStorage.setItem('moge-v1', JSON.stringify(s))
    toast('下次打开将自动使用当前设置')
  } catch {
    toast('浏览器未允许保存设置')
  }
}
$('reset').onclick = () => {
  save()
  Object.assign(s, presets.comic, { preset: 'comic', threshold: 128, protect: true })
  sync()
  updateStatus()
  preview()
}
async function rotatePage(i) {
  if (busy) return
  const p = pages[i]
  save()
  busy = true
  try {
    const turns = ((p.rotate || 0) + 1) % 4
    let img
    if (p === current()) {
      img = rotateImage(source, 1)
      release(source)
      source = img
      p.rotate = turns
    } else {
      const raw = await p.entry.load()
      img = rotateImage(raw, turns)
      if (img !== raw) release(raw)
      p.rotate = turns
    }
    try {
      if (p.manual) p.boxes = p.boxes.map((box) => rotateBox(box, 1))
      else Object.assign(p, analyze(img, s), { manual: false, confirmed: false })
    } finally {
      if (p !== current()) release(img)
    }
    if (p === current()) refresh()
    else updateStatus()
    manage()
    schedulePersist()
  } catch (e) {
    report(e)
  } finally {
    busy = false
  }
}
function manage() {
  modal(
    '原页管理 · ' + pages.length + ' 页',
    '<p>点页名查看分镜。可旋转、设为封面、排除页面或调整顺序；排除的页面不计入屏数与导出。</p>' +
      pages
        .map((p, i) => {
          const marks = []
          if (p.excluded) marks.push('已排除')
          if (p.rotate) marks.push('旋转 ' + p.rotate * 90 + '°')
          if (p.hint || p.warning) marks.push('⚠')
          return (
            '<div class="pageRow"><button class="' +
            (i === pi ? 'active' : '') +
            '" data-j="' +
            i +
            '">' +
            (i + 1) +
            '. ' +
            esc(p.entry.name) +
            ' · ' +
            p.boxes.length +
            ' 屏' +
            (marks.length ? ' · ' + marks.join(' · ') : '') +
            '</button><button data-up="' +
            i +
            '" ' +
            (!i ? 'disabled' : '') +
            '>↑</button><button data-down="' +
            i +
            '" ' +
            (i === pages.length - 1 ? 'disabled' : '') +
            '>↓</button><button data-cover="' +
            i +
            '" ' +
            (!i ? 'disabled' : '') +
            '>设为封面</button><button data-rot="' +
            i +
            '" title="顺时针旋转 90°">旋转</button><button data-toggle="' +
            i +
            '">' +
            (p.excluded ? '恢复' : '排除') +
            '</button><button data-remove="' +
            i +
            '" ' +
            (pages.length === 1 ? 'disabled' : '') +
            '>移除</button></div>'
          )
        })
        .join('') +
      (reviewPages().length
        ? '<div class="note">有 ' + reviewPages().length + ' 页带提示或切线复核项，可在顶部「复核」中查看。</div>'
        : ''),
  )
  $('body').onclick = async (e) => {
    const d = e.target.dataset
    if (d.j != null) {
      close()
      jump(+d.j)
      return
    }
    if (d.rot != null) {
      await rotatePage(+d.rot)
      return
    }
    if (d.cover != null) {
      const i = +d.cover
      if (i > 0) {
        save()
        const cur = current()
        pages.unshift(pages.splice(i, 1)[0])
        pi = pages.indexOf(cur)
        updateStatus()
        manage()
      }
      return
    }
    if (d.toggle != null) {
      const p = pages[+d.toggle]
      if (!p.excluded && pages.filter((x) => !x.excluded).length <= 1) {
        toast('至少保留一个原页')
        return
      }
      save()
      p.excluded = !p.excluded
      updateStatus()
      if (p === current()) refresh()
      manage()
      return
    }
    if (d.remove != null) {
      save()
      const i = +d.remove
      pages.splice(i, 1)
      if (pi > i) pi--
      pi = Math.min(pi, pages.length - 1)
      close()
      await jump(pi)
      return
    }
    if (d.up == null && d.down == null) return
    const i = +(d.up ?? d.down),
      j = d.up != null ? i - 1 : i + 1
    const p = current()
    save()
    ;[pages[i], pages[j]] = [pages[j], pages[i]]
    pi = pages.indexOf(p)
    updateStatus()
    manage()
  }
}
$('pages').onclick = $('toPage').onclick = manage
function reviewModal() {
  const list = reviewPages()
  modal(
    '复核队列 · ' + list.length + ' 页',
    list.length
      ? '<p>列出切线、整页保留与页面异常提示。点击定位到对应原页与分镜，确认无误后可标记为已确认。</p>' +
          list
            .map(({ page, index, issues }) => {
              const first = issues[0]
              const more = issues.length > 1 ? ' 等 ' + issues.length + ' 项' : ''
              return (
                '<div class="pageRow"><button data-review="' +
                index +
                '" data-box="' +
                (first.box || 0) +
                '">' +
                (index + 1) +
                '. ' +
                esc(page.entry.name) +
                ' · ' +
                esc(first.message + more) +
                '</button><button data-confirm="' +
                index +
                '">保留现状</button></div>'
              )
            })
            .join('') +
          '<div class="actions"><button class="primary" id="reviewOk">关闭</button></div>'
      : '<p>当前没有需要复核的页面。</p><div class="actions"><button class="primary" id="reviewOk">关闭</button></div>',
  )
  $('reviewOk').onclick = close
  $('body').onclick = (e) => {
    const d = e.target.dataset
    if (d.review != null) {
      close()
      jump(+d.review, +(d.box || 0))
      return
    }
    if (d.confirm != null) {
      save()
      pages[+d.confirm].confirmed = true
      updateStatus()
      reviewModal()
    }
  }
}
$('review').onclick = reviewModal
for (const f of quickFixes) {
  const btn = document.createElement('button')
  btn.className = 'border'
  btn.textContent = f.label
  btn.title = f.tip
  btn.id = 'fix-' + f.id
  btn.onclick = () => {
    const res = quickFix(f.id, s)
    if (Object.keys(res.patch).length) {
      save()
      Object.assign(s, res.patch)
      sync()
      if (['mode', 'land', 'rtl', 'trim', 'overlap'].some((k) => k in res.patch)) analyzeAll()
      else {
        updateStatus()
        preview()
      }
      toast(res.tip + '，Ctrl+Z 可还原')
    } else toast(res.tip)
  }
  $('fixes').append(btn)
}
$('zoom').onclick = () => {
  modal(
    'X4 试读',
    '<div class="lightbox"><canvas id="readerImage"></canvas></div><div class="actions"><button id="back">←</button><span id="readerPos"></span><button id="forth">→</button><button class="border" id="pixel">1∶1 像素</button><button class="border" id="physical">实物大小</button></div><div id="cal" hidden>用直尺把下方橙线调到 50 mm<input type="range" min="100" max="430" id="ruler" value="189"><div id="line" style="height:3px;background:var(--orange)"></div></div>',
    true,
  )
  $('back').onclick = () => turn(-1)
  $('forth').onclick = () => turn(1)
  const el = $('readerImage'),
    fit = () => {
      el.style.cssText = ''
      $('cal').hidden = true
      $('pixel').textContent = '1∶1 像素'
    }
  const setSize = (w) => {
    el.style.cssText = 'max-width:none;max-height:none;width:' + w + 'px'
    $('pixel').textContent = '适应窗口'
  }
  $('pixel').onclick = () => {
    if (el.style.width) fit()
    else setSize((s.land ? 800 : 480) / devicePixelRatio)
  }
  $('ruler').oninput = () => {
    const width = +$('ruler').value
    $('line').style.width = width + 'px'
    setSize((width * 4.26 * 25.4 * (s.land ? 800 : 480)) / Math.hypot(480, 800) / 50)
  }
  $('physical').onclick = () => {
    if (!$('cal').hidden) {
      fit()
      return
    }
    $('cal').hidden = false
    $('ruler').oninput()
  }
  preview()
}
$('help').onclick = () => {
  modal(
    '使用墨格',
    '<b>1　导入漫画</b><p>将 PDF、EPUB、CBZ、ZIP 或多张图片拖到窗口，或点击导入。所有处理在本地完成。</p><b>2　确认分镜</b><p>自动模式查找白色格缝，条漫可用分段。拖动分镜框、四边或角点调整，点加框后拖出新区域。上下拖动左侧缩略图调序。Ctrl + Z 撤销，Ctrl + Y 重做。</p><b>3　复核与试读</b><p>顶部「复核」汇总切线、整页保留与疑似空白、纯黑、重复页，可点击定位或标记保留现状。原页管理可旋转、设为封面、排除与恢复页面。对照可切换回整页。方向键翻屏，点放大图标检查像素或校准实际尺寸。右侧「问题速调」可快速尝试常见调整，Ctrl + Z 还原。</p><b>4　导出电子书</b><p>先导出当前原页，复制到 TF 卡试读，确认阅读器支持对应格式与方向。BMP 仅用于单屏排查解码与方向。电脑预览无法模拟实际残影与环境光。关闭网页后逐页编辑不保留。</p><div class="actions"><button class="border" id="showLicenses">第三方许可</button><button class="primary" id="helpOk">知道了</button></div>',
  )
  $('helpOk').onclick = close
  $('showLicenses').onclick = () => {
    const tpl = $('licenses')
    modal(
      '第三方组件许可',
      '<pre id="licenseText" style="margin:0;white-space:pre-wrap;overflow-wrap:anywhere;max-height:58vh;overflow:auto;font:12px/1.6 Consolas,monospace"></pre><div class="actions"><button class="border" id="licBack">返回</button><button class="primary" id="licOk">关闭</button></div>',
    )
    $('licenseText').textContent = tpl
      ? tpl.content.textContent.trim()
      : '许可文本仅在构建后的离线文件中提供。'
    $('licBack').onclick = $('help').onclick
    $('licOk').onclick = close
  }
}
function download(blob, name) {
  const url = URL.createObjectURL(blob),
    a = document.createElement('a')
  a.download = name
  a.href = url
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
function exportDialog() {
  if (!source || busy) return
  comparison = false
  preview()
  const ext = s.four ? 'xtch' : 'xtc'
  const warn = pages
    .map((p, i) => (!p.excluded && !p.confirmed && (p.hint || p.warning || p.issues?.length) ? i + 1 : null))
    .filter(Boolean)
  modal(
    '导出电子书',
    '<label class="row">书名<input type="text" id="filename" maxlength="80" value="' +
      esc($('title').value) +
      '"></label><label class="row">导出范围<select id="scope"><option value="all">整本 · ' +
      total() +
      ' 屏</option><option value="page">当前原页 · ' +
      boxes().length +
      ' 屏</option><option value="single">当前分镜 · 1 屏</option></select></label><label class="row">文件格式<select id="format"><option value="' +
      ext +
      '">' +
      ext.toUpperCase() +
      ' · ' +
      (s.four ? '四级灰阶' : '黑白') +
      '</option><option value="zip">PNG 图集 · ZIP</option><option value="epub">EPUB · 固定版面</option><option value="bmp">BMP · 单屏调试</option></select></label><p id="estimate"></p><p>可在画质设置中切换黑白 XTC 或四级灰阶 XTCH；EPUB 导出每屏一页图片的固定版面电子书，PNG 图集用于检查和中转，BMP 仅导出当前单屏用于排查解码与方向。建议先导出当前原页，在 X4 上检查字迹、方向与灰阶。</p><div id="exportWarn" class="note" hidden></div><div class="actions"><button class="border" id="sample">导出当前原页</button><button class="primary" id="start">确认导出</button></div>',
  )
  if (pages.length > 1) {
    $('scope').add(new Option('指定原页范围', 'range'))
    $('estimate').insertAdjacentHTML(
      'beforebegin',
      '<div id="rangeBox" class="row" hidden>原页范围 <input aria-label="起始页" type="number" min="1" value="1" id="from"> 至 <input aria-label="结束页" type="number" min="1" id="to" value="' +
        pages.length +
        '"></div>',
    )
  }
  const estimate = () => {
    const fmt = $('format').value
    if (fmt === 'bmp') {
      $('scope').disabled = true
      if ($('rangeBox')) $('rangeBox').hidden = true
      const ok = !current().excluded
      $('start').disabled = !ok
      $('estimate').textContent = ok
        ? '当前单屏 · 8 位灰度 BMP · 仅用于排查解码与方向'
        : '当前原页已排除，请恢复后再导出'
      $('exportWarn').hidden = true
      return
    }
    $('scope').disabled = false
    const range = $('scope').value === 'range'
    if ($('rangeBox')) $('rangeBox').hidden = !range
    const a = range ? +$('from').value : 1,
      b = range ? +$('to').value : pages.length
    const invalid = !(
      Number.isInteger(a) &&
      Number.isInteger(b) &&
      a >= 1 &&
      b >= a &&
      b <= pages.length
    )
    if (invalid) {
      $('start').disabled = true
      $('estimate').textContent = '请输入 1 至 ' + pages.length + ' 之间的连续页码'
      $('exportWarn').hidden = true
      return
    }
    if (($('scope').value === 'page' || $('scope').value === 'single') && current().excluded) {
      $('start').disabled = true
      $('estimate').textContent = '当前原页已排除，请恢复后再导出'
      $('exportWarn').hidden = true
      return
    }
    const excluded = pages.length - visiblePages().length
    const count = range
      ? pages
          .slice(a - 1, b)
          .filter((p) => !p.excluded)
          .reduce((n, p) => n + p.boxes.length, 0)
      : $('scope').value === 'all'
        ? total()
        : $('scope').value === 'page'
          ? boxes().length
          : 1
    if (!count) {
      $('start').disabled = true
      $('estimate').textContent = '所选范围内没有可导出的屏'
      $('exportWarn').hidden = true
      return
    }
    $('start').disabled = false
    $('estimate').textContent =
      (excluded ? '已排除 ' + excluded + ' 页　' : '') +
      (s.land ? '横屏 · 预旋转' : '竖屏') +
      '　' +
      count +
      ' 屏　' +
      (fmt === 'zip'
        ? '含原页映射表'
        : fmt === 'epub'
          ? '固定版面 · 每屏一张 PNG'
          : '约 ' + ((56 + count * ((s.four ? 96000 : 48000) + 38)) / 1048576).toFixed(2) + ' MB')
    const risks = range
      ? warn.filter((i) => i >= a && i <= b)
      : $('scope').value === 'all'
        ? warn
        : warn.filter((i) => i === pi + 1 && !current().excluded)
    $('exportWarn').hidden = !risks.length
    $('exportWarn').textContent =
      '第 ' +
      risks.slice(0, 12).join('、') +
      (risks.length > 12 ? ' 等' : '') +
      ' 页建议复核，注意检查切线与对白。'
  }
  if ($('rangeBox')) $('rangeBox').oninput = estimate
  $('format').onchange = $('scope').onchange = estimate
  estimate()
  $('sample').onclick = () => {
    $('scope').value = 'page'
    estimate()
    runExport()
  }
  $('start').onclick = runExport
}
$('export').onclick = exportDialog
async function runExport() {
  const fmt = $('format').value,
    scope = fmt === 'bmp' ? 'single' : $('scope').value
  const title =
    $('filename')
      .value.trim()
      .replace(/[\\/:*?"<>|]/g, '_') || '漫画'
  const suffix =
    scope === 'range'
      ? '_' + $('from').value + '-' + $('to').value
      : scope === 'all'
        ? ''
        : '_试读_' + (pi + 1)
  const name = title + suffix + (s.land ? '_横屏' : '_竖屏') + '.' + fmt
  const items =
    scope === 'range'
      ? pages.slice(+$('from').value - 1, +$('to').value).filter((p) => !p.excluded)
      : scope === 'all'
        ? pages.filter((p) => !p.excluded)
        : [current()]
  const n = scope === 'single' ? 1 : items.reduce((a, p) => a + p.boxes.length, 0)
  progress('正在生成 ' + fmt.toUpperCase())
  const packed = [],
    images = {},
    shots = [],
    map = []
  let bmp
  const checked = fmt === 'xtc' || fmt === 'xtch'
  try {
    if ((scope === 'page' || scope === 'single') && current().excluded)
      throw Error('当前原页已排除，请先在原页管理中恢复')
    if (n > 3000) throw Error('导出屏数过多，请拆分导入或使用较小的电子书格式')
    for (const p of items) {
      const { img: temp, release: done } = await loadPageImage(p)
      try {
        for (const b of scope === 'single' ? [boxes()[bi]] : p.boxes) {
          await step(
            (checked ? '编码与回读校验 · ' : '渲染第 ') + (map.length + 1) + ' / ' + n + ' 屏',
            map.length,
            n,
          )
          const { page, pixels } = render(temp, b, s, false)
          map.push({
            screen: map.length + 1,
            original: pages.indexOf(p) + 1,
            name: p.entry.name,
            crop: b,
          })
          const width = s.land ? 800 : 480,
            height = s.land ? 480 : 800
          if (fmt === 'zip' || fmt === 'epub') {
            const data = encodePng(pixels, width, height)
            if (fmt === 'zip') images[String(map.length).padStart(5, '0') + '.png'] = data
            else shots.push({ data, width, height })
          } else if (fmt === 'bmp') bmp = encodeBmp(pixels, width, height)
          else packed.push(page)
        }
      } finally {
        done()
      }
    }
    await step('封装 ' + n + ' 屏', n, n)
    const reportFile = JSON.stringify(buildReport(s, pages, map), null, 2)
    let blob
    if (fmt === 'zip') {
      images['pages.json'] = strToU8(reportFile)
      blob = new Blob([zipSync(images, { level: 0 })], { type: 'application/zip' })
    } else if (fmt === 'epub') blob = epubBook(shots, { title })
    else if (fmt === 'bmp') blob = new Blob([bmp], { type: 'image/bmp' })
    else blob = book(packed, s.four)
    download(blob, name)
    await recordExport({
      name,
      format: fmt,
      scope,
      screens: n,
      size: blob.size,
      blob,
      report: reportFile,
    })
    modal(
      fmt === 'bmp' ? '已生成单屏 BMP' : '已生成 ' + n + ' 屏',
      '<p style="overflow-wrap:anywhere">' +
        esc(name) +
        ' · ' +
        (blob.size / 1048576).toFixed(2) +
        ' MB</p><div class="note">' +
        (fmt === 'zip'
          ? '解压后可逐屏查看 PNG 及页码映射。'
          : fmt === 'epub'
            ? 'EPUB 为固定版面图片书，每屏一张 PNG，可在支持 EPUB 的阅读器中打开。'
            : fmt === 'bmp'
              ? 'BMP 单页用于排查解码和方向问题，不能作为整本成书。'
              : '每屏像素已回读校验。请将下载的文件复制到 TF 卡并在 X4 上试读，确认固件能打开和翻页。') +
        '</div><div class="actions"><button id="map" class="border">下载页码映射</button><button class="primary" id="done">完成</button></div>',
    )
    $('map').onclick = () => download(new Blob([reportFile]), name + '.json')
    $('done').onclick = close
  } catch (e) {
    report(e)
  } finally {
    busy = false
  }
}
document.addEventListener('keydown', (e) => {
  if (document.body.classList.contains('home') || busy || e.target.matches('input,select') || drag) return
  if ($('modal').open && !$('readerImage')) return
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault()
    turn(e.key === 'ArrowRight' ? 1 : -1)
    return
  }
  if ($('modal').open) return
  if (e.key === 'Escape') {
    adding = false
    setDraw()
  }
  if (e.ctrlKey && e.key.toLowerCase() === 'z') $('undo').click()
  if (e.ctrlKey && e.key.toLowerCase() === 'y') $('redo').click()
  if (e.key === 'Delete') $('delete').click()
})
window.onbeforeunload = (e) => {
  if (pendingSave || busy) {
    e.preventDefault()
    e.returnValue = true
  }
}
async function demo() {
  if (busy) return
  await flushPersist()
  progress('载入示例漫画')
  try {
    const entries = await demoEntries()
    const title = '飞往云岛'
    const target = newProject(title, [{ demo: true }])
    await openBook(entries, title, true, false, 0)
    project = target
    sourcesDirty = true
    persistWarned = false
    showWorkbench()
    fit()
    await persistNow()
    $('modal').close()
  } catch (e) {
    report(e)
  } finally {
    busy = false
  }
}
$('homeBtn').onclick = () => showHome()
const headerBrand = document.querySelector('body > header .brand')
if (headerBrand) {
  headerBrand.title = '返回项目首页'
  headerBrand.onclick = () => showHome()
}
$('homeImport').onclick = () => $('import').click()
$('homeDemo').onclick = () => demo()
$('projectList').onclick = async (e) => {
  const btn = e.target.closest('button')
  const d = btn?.dataset
  if (!d) return
  if (d.open) {
    if (busy) return
    let rec = null
    try {
      rec = await getProject(d.open)
    } catch {}
    rec = rec || homeProjects.find((p) => p.id === d.open)
    if (rec) await openProject(rec)
    return
  }
  if (d.result) {
    try {
      const res = await getResult(d.result)
      if (!res?.blob) return toast('结果文件未保留，可打开项目重新导出')
      download(res.blob, res.name || '导出结果')
    } catch (err) {
      report(err)
    }
    return
  }
  if (d.report) {
    const owner = homeProjects.find((p) => (p.exports || []).some((x) => x.id === d.report))
    const exp = owner?.exports.find((x) => x.id === d.report)
    if (exp?.report) download(new Blob([exp.report]), (exp.name || 'result') + '.json')
    return
  }
  if (d.del) {
    const rec = homeProjects.find((p) => p.id === d.del)
    if (!rec) return
    if (!confirm('删除项目「' + rec.name + '」及其导出记录？')) return
    try {
      await deleteProject(rec.id, (rec.exports || []).map((x) => x.id))
      if (project?.id === rec.id) project = null
      await renderProjects()
      toast('已删除项目')
    } catch (err) {
      report(err)
    }
  }
}
$('title').oninput = () => schedulePersist()
sync()
showHome().catch(report)
