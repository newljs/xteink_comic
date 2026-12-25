import { build } from 'esbuild'
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))
const read = (p) => readFile(root + p, 'utf8')

export async function buildHtml(outPath = root + '墨格-X4漫画工作台.html') {
  const [result, html, css, ...notices] = await Promise.all([
    build({
      entryPoints: [root + 'src/app.js'],
      bundle: true,
      minify: true,
      write: false,
      target: 'chrome120',
      format: 'iife',
      loader: { '.png': 'dataurl', '.mjs': 'text' },
    }),
    read('src/app.html'),
    read('src/app.css'),
    ...['fflate', 'lucide', 'pdfjs-dist'].map(
      async (pkg) => pkg + '\n' + (await read('node_modules/' + pkg + '/LICENSE')),
    ),
  ])
  const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')
  const rendered = html.replace('/*css*/', () => css).replace('/*app*/', () => js)
  // The bundle itself contains "</body>" in EPUB templates, so anchor on the document's final tag.
  const at = rendered.lastIndexOf('</body>')
  const template =
    '<template id="licenses">' +
    notices.join('\n').replaceAll('&', '&amp;').replaceAll('<', '&lt;') +
    '</template>'
  await writeFile(outPath, rendered.slice(0, at) + template + rendered.slice(at))
  return outPath
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await buildHtml()
