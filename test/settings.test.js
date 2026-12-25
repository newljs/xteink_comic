import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults, sanitizeSettings } from '../src/settings.js'

test('settings sanitize keeps valid saved fields and fills defaults', () => {
  const out = sanitizeSettings({
    brightness: -20,
    contrast: 100,
    shadow: 0,
    threshold: 1,
    margin: 32,
    overlap: 20,
    four: false,
    protect: false,
    smooth: true,
    land: true,
    flip: true,
    rtl: true,
    trim: false,
    dither: 'fs',
    mode: 'double',
    preset: 'custom',
    unknown: 'ignored',
  })
  assert.deepEqual(out, {
    ...defaults,
    brightness: -20,
    contrast: 100,
    shadow: 0,
    threshold: 1,
    margin: 32,
    overlap: 20,
    four: false,
    protect: false,
    smooth: true,
    land: true,
    flip: true,
    rtl: true,
    trim: false,
    dither: 'fs',
    mode: 'double',
    preset: 'custom',
  })
  assert.equal('unknown' in out, false)
  assert.deepEqual(sanitizeSettings({ sharp: 5 }), { ...defaults, sharp: 5 })
})

test('settings sanitize rejects malformed, out-of-range and wrong-type values', () => {
  assert.deepEqual(sanitizeSettings(null), defaults)
  assert.deepEqual(sanitizeSettings('[]'), defaults)
  assert.deepEqual(sanitizeSettings([1, 2]), defaults)
  assert.deepEqual(
    sanitizeSettings({
      brightness: 101,
      contrast: -101,
      shadow: -1,
      sharp: NaN,
      threshold: 0,
      margin: 33,
      overlap: '8',
      four: 1,
      land: 'true',
      trim: null,
      dither: 'bayer',
      mode: 'grid',
      preset: 'night2',
    }),
    defaults,
  )
  assert.deepEqual(sanitizeSettings({ brightness: Infinity, sharp: 0 }), { ...defaults, sharp: 0 })
  assert.deepEqual(defaults, sanitizeSettings(undefined))
})
