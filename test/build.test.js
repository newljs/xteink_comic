import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { buildHtml } from '../build.mjs'

test('built HTML keeps the licenses template outside the bundled script', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'moge-build-'))
  const out = path.join(dir, 'out.html')
  try {
    await buildHtml(out)
    const html = await readFile(out, 'utf8')
    assert.ok(html.trimEnd().endsWith('</template></body></html>'))
    const templateAt = html.indexOf('<template id="licenses">')
    const lastScriptEnd = html.lastIndexOf('</script>')
    assert.ok(templateAt > lastScriptEnd)
    assert.equal(html.split('<template id="licenses">').length, 2)
    assert.equal(html.split('</template>').length, 2)
    const template = html.slice(templateAt)
    assert.match(template, /fflate\nMIT License/)
    assert.match(template, /lucide/)
    assert.match(template, /pdfjs-dist/)
    const script = html.slice(0, templateAt)
    assert.ok(!script.includes('fflate\nMIT License'))
    assert.match(html, /id="homeBtn"[^>]*>[\s\S]{0,120}?首页<\/button>/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
