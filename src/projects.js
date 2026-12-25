const DB_NAME = 'moge-projects'
const DB_VERSION = 1
let dbPromise

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(Error('当前浏览器不支持本地项目存储'))
        return
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        for (const name of ['projects', 'sources', 'results'])
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' })
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error || Error('打开项目库失败'))
    })
  }
  return dbPromise
}
function run(store, mode, fn) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(store, mode)
        const req = fn(tx.objectStore(store))
        tx.oncomplete = () => resolve(req?.result)
        tx.onerror = () => reject(tx.error || req?.error || Error('项目存储失败'))
        tx.onabort = () => reject(tx.error || Error('项目存储被中止'))
      }),
  )
}
export async function listProjects() {
  const all = (await run('projects', 'readonly', (s) => s.getAll())) || []
  return all.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
}
export function getProject(id) {
  return run('projects', 'readonly', (s) => s.get(id))
}
export function putProject(record) {
  return run('projects', 'readwrite', (s) => s.put(record))
}
export function putSources(id, batches) {
  return run('sources', 'readwrite', (s) => s.put({ id, batches }))
}
export async function getSources(id) {
  const rec = await run('sources', 'readonly', (s) => s.get(id))
  return rec?.batches || []
}
export function putResult(record) {
  return run('results', 'readwrite', (s) => s.put(record))
}
export function getResult(id) {
  return run('results', 'readonly', (s) => s.get(id))
}
export function deleteResult(id) {
  return run('results', 'readwrite', (s) => s.delete(id))
}
export async function deleteProject(id, exportIds = []) {
  await run('projects', 'readwrite', (s) => s.delete(id))
  await run('sources', 'readwrite', (s) => s.delete(id))
  for (const rid of exportIds) {
    try {
      await deleteResult(rid)
    } catch {}
  }
}

export function newProjectId() {
  return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}
export function newResultId() {
  return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}
export function snapshotPage(page) {
  return {
    boxes: page.boxes.map((b) => b.slice()),
    manual: !!page.manual,
    rotate: page.rotate || 0,
    excluded: !!page.excluded,
    warning: page.warning || '',
    issues: (page.issues || []).map((x) => (typeof x === 'string' ? { box: 0, message: x } : { ...x })),
    hint: page.hint || '',
    confirmed: !!page.confirmed,
    stats: page.stats ? { ...page.stats } : undefined,
    sourceIndex: page.sourceIndex || 0,
    entryIndex: page.entryIndex || 0,
  }
}
export function restorePage(saved, entry) {
  return {
    entry,
    boxes: (saved.boxes || [[0, 0, 1, 1]]).map((b) => b.slice()),
    manual: !!saved.manual,
    rotate: saved.rotate || 0,
    excluded: !!saved.excluded,
    warning: saved.warning || '',
    issues: (saved.issues || []).map((x) => (typeof x === 'string' ? { box: 0, message: x } : { ...x })),
    hint: saved.hint || '',
    confirmed: !!saved.confirmed,
    stats: saved.stats ? { ...saved.stats } : undefined,
    sourceIndex: saved.sourceIndex || 0,
    entryIndex: saved.entryIndex || 0,
  }
}
function sourceMeta(source) {
  if (source.demo) return { demo: true }
  return {
    files: (source.files || []).map((f) => ({ name: f.name, size: f.size || 0, type: f.type || '' })),
  }
}
export function sourceBatches(sources) {
  return (sources || []).map((s) => (s.demo ? null : s.files || []))
}
export function restoreSource(meta, batch) {
  if (meta?.demo) return { demo: true }
  return { files: Array.isArray(batch) ? batch : [] }
}
export function makeProjectRecord({ project, title, settings, pi, bi, pages, now = Date.now() }) {
  const visible = pages.filter((p) => !p.excluded)
  const screens = visible.reduce((n, p) => n + p.boxes.length, 0)
  const exports = (project.exports || []).map((x) => ({ ...x }))
  return {
    id: project.id,
    name: title || project.name,
    title,
    createdAt: project.createdAt || now,
    updatedAt: now,
    sources: (project.sources || []).map(sourceMeta),
    exports,
    thumb: project.thumb || '',
    settings: { ...settings },
    pi,
    bi,
    summary: {
      originalPages: pages.length,
      excludedPages: pages.length - visible.length,
      screens,
      exports: exports.length,
    },
    pages: pages.map(snapshotPage),
  }
}
export function stamp(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  const p = (n) => String(n).padStart(2, '0')
  return (
    d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes())
  )
}
