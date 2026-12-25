import { presets } from './settings.js'

const clamp = (v, a = 0, b = 100) => Math.max(a, Math.min(b, v))

export const quickFixes = [
  { id: 'small', label: '字太小', tip: '已切到横屏分段；可再用 Ctrl+Z 还原并对比竖屏分格' },
  { id: 'dark', label: '黑成一团', tip: '已套用暗部提亮预设；可再用 Ctrl+Z 还原' },
  { id: 'gray', label: '文字发灰', tip: '已加强文字保护与对比；可再用 Ctrl+Z 还原' },
  { id: 'blur', label: '线条发糊', tip: '已加强锐化；原图过糊时仍需更换高清原图' },
  { id: 'dots', label: '网点太花', tip: '已关闭抖动并开启平滑网纹；可再用 Ctrl+Z 还原' },
  { id: 'ghost', label: '翻页残影', tip: '残影与设备刷新设置相关；请对比黑白与四灰版本并在实机确认' },
]
export function quickFix(id, s) {
  switch (id) {
    case 'small':
      return { patch: { mode: 'strip', land: true }, tip: '已切到横屏分段' }
    case 'dark':
      return { patch: { ...presets.night, preset: 'night' }, tip: '已套用暗部提亮预设' }
    case 'gray':
      return {
        patch: {
          protect: true,
          contrast: clamp((s.contrast || 0) + 8, -100, 100),
          sharp: clamp((s.sharp || 0) + 10),
          preset: 'custom',
        },
        tip: '已加强文字保护与对比',
      }
    case 'blur':
      return { patch: { sharp: clamp((s.sharp || 0) + 16), preset: 'custom' }, tip: '已加强锐化' }
    case 'dots':
      return { patch: { dither: 'none', smooth: true, preset: 'custom' }, tip: '已关闭抖动并开启平滑网纹' }
    default:
      return { patch: {}, tip: '残影与设备刷新设置相关，请对比黑白与四灰版本' }
  }
}
