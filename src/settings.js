export const presets = {
  comic: {
    brightness: 4,
    contrast: 10,
    shadow: 20,
    sharp: 24,
    four: true,
    dither: 'order',
    smooth: false,
  },
  mono: {
    brightness: 0,
    contrast: 20,
    shadow: 0,
    sharp: 18,
    four: false,
    dither: 'none',
    smooth: false,
  },
  night: { brightness: 8, contrast: 4, shadow: 40, sharp: 16, four: true, dither: 'fs', smooth: false },
  scan: { brightness: 2, contrast: 8, shadow: 10, sharp: 10, four: true, dither: 'none', smooth: true },
}
export const defaults = {
  ...presets.comic,
  threshold: 128,
  protect: true,
  preset: 'comic',
  land: false,
  flip: false,
  margin: 6,
  mode: 'auto',
  rtl: false,
  trim: true,
  overlap: 8,
}
const ranges = {
  brightness: [-100, 100],
  contrast: [-100, 100],
  shadow: [0, 100],
  sharp: [0, 100],
  threshold: [1, 254],
  margin: [0, 32],
  overlap: [0, 20],
}
const bools = ['four', 'protect', 'smooth', 'land', 'flip', 'rtl', 'trim']
const choices = {
  dither: ['none', 'order', 'fs'],
  preset: ['comic', 'mono', 'night', 'scan', 'custom'],
  mode: ['auto', 'strip', 'double', 'full'],
}

// Keep only known keys with valid types/ranges; invalid or legacy values fall back to defaults.
export function sanitizeSettings(saved) {
  const out = { ...defaults }
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return out
  for (const [key, [min, max]] of Object.entries(ranges)) {
    const v = saved[key]
    if (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max) out[key] = v
  }
  for (const key of bools) if (typeof saved[key] === 'boolean') out[key] = saved[key]
  for (const [key, list] of Object.entries(choices)) if (list.includes(saved[key])) out[key] = saved[key]
  return out
}
