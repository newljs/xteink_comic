import test from 'node:test'
import assert from 'node:assert/strict'
import { buildReport } from '../src/report.js'

test('report totals excluded pages and lists warnings with confirmation', () => {
  const pages = [
    { entry: { name: 'p1.jpg' }, hint: '', issues: [], warning: '' },
    { entry: { name: 'p2.jpg' }, hint: '疑似空白页', issues: [], warning: '', confirmed: false },
    {
      entry: { name: 'p3.jpg' },
      issues: [{ box: 1, message: '连续画面切线' }],
      warning: '连续画面分段',
      confirmed: true,
    },
    { entry: { name: 'p4.jpg' }, excluded: true },
    { entry: { name: 'p5.jpg' }, issues: [], warning: '未发现明确格缝' },
  ]
  const screens = [{ screen: 1, original: 1, name: 'p1.jpg', crop: [0, 0, 1, 1] }]
  const report = buildReport({ four: true }, pages, screens)
  assert.deepEqual(report.totals, { originalPages: 5, excludedPages: 1, includedPages: 4, screens: 1 })
  assert.deepEqual(report.excluded, [{ original: 4, name: 'p4.jpg' }])
  assert.deepEqual(report.warnings, [
    { original: 2, name: 'p2.jpg', messages: ['疑似空白页'], confirmed: false },
    { original: 3, name: 'p3.jpg', messages: ['连续画面切线'], confirmed: true },
    { original: 5, name: 'p5.jpg', messages: ['未发现明确格缝'], confirmed: false },
  ])
  assert.deepEqual(report.pages, screens)
  assert.deepEqual(report.settings, { four: true })
})

test('report handles hint plus issues without duplicating warning text', () => {
  const report = buildReport({}, [{ entry: { name: 'x' }, hint: '疑似纯黑页', warning: 'a', issues: [{ message: 'b' }] }], [])
  assert.deepEqual(report.warnings[0].messages, ['疑似纯黑页', 'b'])
})
