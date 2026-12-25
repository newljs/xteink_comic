import test from 'node:test'
import assert from 'node:assert/strict'
import {
  makeProjectRecord,
  snapshotPage,
  restorePage,
  restoreSource,
  sourceBatches,
  stamp,
  newProjectId,
  newResultId,
} from '../src/projects.js'

test('project records snapshot pages, sources metadata and summary without file blobs', () => {
  const files = [
    { name: 'a.png', size: 123, type: 'image/png' },
    { name: 'b.png', size: 456, type: 'image/png' },
  ]
  const project = {
    id: 'p1',
    name: '旧名',
    createdAt: 100,
    sources: [{ files }, { demo: true }],
    exports: [{ id: 'r1', format: 'epub', stored: true }],
    thumb: 'data:image/jpeg;base64,xx',
  }
  const pages = [
    { boxes: [[0, 0, 1, 1]], manual: true, rotate: 1, excluded: false, warning: '../w', issues: [{ box: 0, message: 'm' }], hint: 'h', confirmed: true, stats: { hash: 'ab', ratio: 0.1 }, sourceIndex: 1, entryIndex: 2 },
    { boxes: [[0, 0, 0.5, 1], [0.5, 0, 1, 1]], excluded: true, rotate: 0, sourceIndex: 0, entryIndex: 0 },
  ]
  const rec = makeProjectRecord({ project, title: '新书名', settings: { four: true }, pi: 1, bi: 1, pages, now: 999 })
  assert.equal(rec.id, 'p1')
  assert.equal(rec.name, '新书名')
  assert.equal(rec.updatedAt, 999)
  assert.equal(rec.createdAt, 100)
  assert.deepEqual(rec.sources, [
    { files: [{ name: 'a.png', size: 123, type: 'image/png' }, { name: 'b.png', size: 456, type: 'image/png' }] },
    { demo: true },
  ])
  assert.equal(rec.sources[0].files[0].blob, undefined)
  assert.deepEqual(rec.summary, { originalPages: 2, excludedPages: 1, screens: 1, exports: 1 })
  assert.deepEqual(rec.settings, { four: true })
  assert.equal(rec.pi, 1)
  assert.equal(rec.bi, 1)
  assert.equal(rec.thumb, 'data:image/jpeg;base64,xx')
  assert.deepEqual(rec.pages[0], {
    boxes: [[0, 0, 1, 1]],
    manual: true,
    rotate: 1,
    excluded: false,
    warning: '../w',
    issues: [{ box: 0, message: 'm' }],
    hint: 'h',
    confirmed: true,
    stats: { hash: 'ab', ratio: 0.1 },
    sourceIndex: 1,
    entryIndex: 2,
  })
  assert.equal(rec.pages[1].excluded, true)
  // snapshots are independent copies
  pages[0].boxes[0][0] = 0.5
  pages[0].issues[0].message = 'changed'
  assert.equal(rec.pages[0].boxes[0][0], 0)
  assert.equal(rec.pages[0].issues[0].message, 'm')
})

test('restoring pages and sources reconnects entries and falls back safely', () => {
  const entry = { name: 'a.png' }
  const restored = restorePage(
    {
      boxes: [[0, 0, 1, 1]],
      manual: true,
      rotate: 3,
      excluded: true,
      warning: 'w',
      issues: ['legacy'],
      hint: 'h',
      confirmed: true,
      stats: { hash: 'x' },
      sourceIndex: 1,
      entryIndex: 4,
    },
    entry,
  )
  assert.equal(restored.entry, entry)
  assert.equal(restored.rotate, 3)
  assert.equal(restored.excluded, true)
  assert.deepEqual(restored.issues, [{ box: 0, message: 'legacy' }])
  assert.deepEqual(restored.stats, { hash: 'x' })
  assert.equal(restored.sourceIndex, 1)
  assert.equal(restored.entryIndex, 4)
  assert.deepEqual(restorePage({}, entry).boxes, [[0, 0, 1, 1]])

  const files = [{ name: 'a.png' }]
  assert.deepEqual(sourceBatches([{ files }, { demo: true }]), [files, null])
  assert.deepEqual(restoreSource({ files: [{ name: 'a.png' }] }, files), { files })
  assert.deepEqual(restoreSource({ files: [] }, undefined), { files: [] })
  assert.deepEqual(restoreSource({ demo: true }), { demo: true })
  assert.deepEqual(snapshotPage({ boxes: [[0, 0, 1, 1]] }).boxes, [[0, 0, 1, 1]])
})

test('stamp and ids are stable helpers', () => {
  assert.equal(stamp(0), '')
  assert.match(stamp(new Date(2026, 11, 25, 9, 5).getTime()), /^2026-12-25 09:05$/)
  assert.match(newProjectId(), /^p[0-9a-z]+$/)
  assert.match(newResultId(), /^r[0-9a-z]+$/)
  assert.notEqual(newProjectId(), newProjectId())
})
