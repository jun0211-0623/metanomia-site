import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const pages = ['ko/publications.html', 'publications.html']
const output = '/images/report-thumbnails/'
const widths = [256, 432, 640, 864, 1248]
// Lazy images can use their actual layout width. The fallback tracks the
// compact rows and two/three-column grids in front.css.
const sizes = 'auto, (max-width: 365px) 31vw, (max-width: 500px) 32.3vw, ' +
  '(max-width: 640px) 33.2vw, (max-width: 960px) 43.3vw, (max-width: 1440px) 28.2vw, 404px'
const deps = process.env.SHARE_PREFIX
  ? createRequire(join(resolve(process.env.SHARE_PREFIX), 'package.json'))
  : createRequire(import.meta.url)
const { createCanvas, loadImage } = deps('@napi-rs/canvas')

async function resize(root, path) {
  const source = await readFile(join(root, path))
  const image = await loadImage(source)
  const variants = []
  for (const width of widths) {
    if (width >= image.width) break
    const height = Math.max(1, Math.round(width * image.height / image.width))
    const canvas = createCanvas(width, height)
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, 0, 0, width, height)
    const bytes = canvas.toBuffer('image/webp', 86)
    if (bytes.length >= source.length) break
    const key = createHash('sha256').update(bytes).digest('hex').slice(0, 16)
    const url = output + key + '-' + width + '.webp'
    await writeFile(join(root, url), bytes)
    variants.push(url + ' ' + width + 'w')
  }
  return { variants, width: image.width }
}

export async function buildReportThumbnails(root = process.cwd()) {
  await mkdir(join(root, output), { recursive: true })
  const cache = new Map()
  for (const page of pages) {
    const file = join(root, page)
    const html = await readFile(file, 'utf8')
    let result = '', offset = 0
    for (const match of html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/gi)) {
      const card = match[0]
      const classes = card.match(/^<a\b[^>]*\sclass=["']([^"']+)["']/i)?.[1]
      if (!classes?.split(/\s+/).includes('cat-card')) continue
      const tag = card.match(/<img\b(?:"[^"]*"|'[^']*'|[^'">])*>/i)?.[0]
      if (!tag || /<picture\b/i.test(card)) continue
      const src = tag.match(/\ssrc=["']([^"']+)["']/i)?.[1]
      const path = src?.split(/[?#]/)[0]
      if (!/^\/images\/(?:[\p{L}\d_-]+\/)*[\p{L}\d_.-]+\.(?:webp|png|jpe?g)$/iu.test(path)) continue
      // Leave author-supplied responsive images alone on subsequent builds.
      const existing = tag.match(/\ssrcset=["']([^"']*)["']/i)?.[1]
      if (existing !== undefined && !existing.startsWith(output)) continue
      if (existing === undefined && /\ssizes=/i.test(tag)) continue
      if (!cache.has(path)) cache.set(path, await resize(root, path))
      const { variants, width } = cache.get(path)
      const choices = [...variants]
      if (choices.length && choices.length < widths.length) choices.push(src + ' ' + width + 'w')
      // front-home.js reads src for its larger feature and video poster.
      // Only catalog browsers select a thumbnail via the width descriptors.
      const clean = tag.replace(/\s(?:srcset|sizes)="[^"]*"/gi, '')
      const attrs = choices.length ? ' srcset="' + choices.join(', ') + '" sizes="' + sizes + '"' : ''
      const updated = clean.replace(/(\s*\/?>)$/, (_, end) => attrs + end)
      result += html.slice(offset, match.index) + card.replace(tag, () => updated)
      offset = match.index + card.length
    }
    result += html.slice(offset)
    if (result !== html) await writeFile(file, result)
  }
  return cache.size
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  console.log('Report covers processed:', await buildReportThumbnails())
}
