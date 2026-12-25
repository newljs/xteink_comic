import test from 'node:test'
import assert from 'node:assert/strict'
import { quickFix, quickFixes } from '../src/advice.js'
import { defaults, presets } from '../src/settings.js'

test('quick fixes return bounded patches for each guided issue', () => {
  assert.deepEqual(
    quickFixes.map((f) => f.id),
    ['small', 'dark', 'gray', 'blur', 'dots', 'ghost'],
  )
  assert.deepEqual(quickFix('small', defaults).patch, { mode: 'strip', land: true })
  assert.deepEqual(quickFix('dark', defaults).patch, { ...presets.night, preset: 'night' })
  const hot = { ...defaults, contrast: 96, sharp: 95 }
  const gray = quickFix('gray', hot).patch
  assert.equal(gray.protect, true)
  assert.equal(gray.contrast, 100)
  assert.equal(gray.sharp, 100)
  assert.equal(gray.preset, 'custom')
  assert.equal(quickFix('blur', hot).patch.sharp, 100)
  const dots = quickFix('dots', defaults).patch
  assert.equal(dots.dither, 'none')
  assert.equal(dots.smooth, true)
  assert.deepEqual(quickFix('ghost', defaults).patch, {})
  assert.deepEqual(quickFix('unknown', defaults).patch, {})
})
