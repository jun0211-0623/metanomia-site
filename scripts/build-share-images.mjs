// Create static B-layout link previews in the deployment workspace only.
// Run after prepare-home-routes so /en and /ko have their final URLs.
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises'
import { join, resolve, relative, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import { sectionCopy } from './share/sections.mjs'
import { newsCopy } from './share/news.mjs'
import { createRenderer, newsThumbnail } from './share/render.mjs'
import { loadNewsArt, homeNewsArt } from './news-art-registry.mjs'
import { applyNewsArt } from './news-art.mjs'

const site = 'https://metanomia.org'
const output = 'images/share/generated'
const named = /^\/(?:en|about|archive|contact|crypto-news|members|papers|privacy|publications|terms|index)$/
const news = /^\/crypto-news-(\d{4}-\d\d-\d\d)-[\w.-]+$/
const article = /^\/articles\/[^/]+$/
const folders = ['articles', 'series', 'papers', 'people']
const single = (str) => str.replace(/\s+/g, ' ').trim()
const decode = (text) =>
  single(
    (text || '').replace(
      /&(#x[0-9a-f]+|#\d+|amp|nbsp|quot|apos|lt|gt|middot|hellip|rsquo|lsquo|rdquo|ldquo);/gi,
      (m, t) => {
        const n = t.startsWith('#') && Number(t.slice(1).replace(/^x/i, '0x'))
        if (n && n <= 0x10ffff) return String.fromCodePoint(n)
        return (
          {
            amp: '&',
            nbsp: ' ',
            quot: '"',
            apos: "'",
            lt: '<',
            gt: '>',
            middot: '·',
            hellip: '…',
            rsquo: '’',
            lsquo: '‘',
            rdquo: '”',
            ldquo: '“',
          }[t] || m
        )
      },
    ),
  )
const escape = (s) =>
  s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const plain = (s) => decode(s?.replace(/<[^>]+>/g, ''))
const attr = (s, key) =>
  decode(s?.match(new RegExp('\\s' + key + '\\s*=\\s*(["\\x27])([\\s\\S]*?)\\1', 'i'))?.[2])
const metaName = (tag) => (attr(tag, 'name') || attr(tag, 'property')).toLowerCase()
const metadata = (head) =>
  Object.fromEntries([...head.matchAll(/<meta\b[^>]*>/gi)].map(([t]) => [metaName(t), attr(t, 'content')]))

// Only text in the document head is changed. Preserve the actual report cover,
// its Article schema, video poster, page titles and on-site thumbnail images.
export function withCard(html, url, alt, isNews) {
  const original = html.match(/<head\b[^>]*>[\s\S]*?<\/head>/i)?.[0]
  if (!original) throw Error('Missing document head')
  const fields = {
    'og:image': url,
    'og:image:type': 'image/jpeg',
    'og:image:width': '1200',
    'og:image:height': '630',
    'og:image:alt': alt,
    'twitter:card': 'summary_large_image',
    'twitter:image': url,
    'twitter:image:alt': alt,
  }
  const block = Object.entries(fields)
    .map(
      ([key, value]) =>
        '  <meta ' +
        (key.startsWith('og:') ? 'property' : 'name') +
        '="' +
        key +
        '" content="' +
        escape(value) +
        '" />',
    )
    .join('\n')
  let head = original.replace(/[ \t]*<meta\b[^>]*>[ \t]*(?:\r?\n)?/gi, (tag) =>
    /^(?:og:image|twitter:image)(?::|$)|^twitter:card$/.test(metaName(tag)) ? '' : tag,
  )
  if (isNews) {
    head = head.replace(
      /(<script\b[^>]*type=["']application\/ld\+json["'][^>]*>)([\s\S]*?)(<\/script>)/gi,
      (m, start, s, end) => {
        const d = JSON.parse(s)
        const nodes = [].concat(d['@graph'] || d)
        let changed = false
        for (const v of nodes)
          if ([v['@type']].flat().includes('NewsArticle')) {
            v.image = url
            changed = true
          }
        return changed ? start + JSON.stringify(d).replaceAll('<', '\\u003c') + end : m
      },
    )
  }
  head = head.replace(/<\/head>$/i, () => block + '\n</head>')
  return html.replace(original, () => head)
}

const hardBreaks = new Map([
  ['초지능은 에너지의 비탈면을 없앨 수 있는가', '초지능은|에너지의 비탈면을|없앨 수 있는가'],
  ['Can Superintelligence Eliminate the Energy Slope?', 'Can Superintelligence|Eliminate the|Energy Slope?'],
  ['탈중앙화는 무엇에 기대는가', '탈중앙화는|무엇에 기대는가'],
  ['What Does Decentralization Depend On?', 'What Does|Decentralization|Depend On?'],
  ['추적 가능한 화폐', '추적 가능한|화폐'],
  ['Traceable Money', 'Traceable|Money'],
])
function issueDate(value) {
  const ym = value.match(/(\d{4})(?:년\s*|[-./])(\d{1,2})/)
  if (ym) return ym[1] + '.' + ym[2].padStart(2, '0')
  const m = value.match(/^([a-z]+)\s+(\d{4})/i)
  const i =
    m && 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').indexOf(m[1].slice(0, 3).toLowerCase())
  return m && i >= 0 ? m[2] + '.' + String(i + 1).padStart(2, '0') : value
}
function reportCopy({ lang, html, title, image, meta }) {
  const ko = lang === 'ko'
  const h1 = html.match(/<h1\b[^>]*>[\s\S]*?<\/h1>/i)?.[0]
  const headline = attr(h1?.split('>')[0], 'aria-label') || plain(h1) || title.split(' | ')[0]
  const author =
    plain(html.match(/class=["']article__author-name["'][^>]*>([\s\S]*?)<\/div>/)?.[1]) || meta.author
  const issue =
    plain(html.match(/class=["']article__meta["'][^>]*>([\s\S]*?)<\/span>/)?.[1]) ||
    meta['article:published_time'] ||
    ''
  const hero = html.match(/class=["']article__hero["'][^>]*>\s*(<img\b[^>]*>)/)?.[1]
  const source = attr(hero, 'src') || image
  const art =
    source?.match(
      /^(?:https:\/\/metanomia\.org)?(\/images\/reports\/[\w./-]+\.(?:jpe?g|webp|png))(?:[?#].*)?$/i,
    )?.[1] || 'home'
  const subtitle = plain(html.match(/class=["']rb-sub["'][^>]*>([\s\S]*?)<\/p>/)?.[1])
  const label =
    headline === '토큰화' && subtitle === '강남 아파트 소유하기' ? headline + '|' + subtitle : headline
  return {
    topic: ko ? '연구 보고서' : 'Research report',
    title: hardBreaks.get(headline) || label,
    foot: author || '',
    date: issueDate(issue),
    art,
    artAlt: attr(hero, 'alt'),
    report: true,
  }
}
async function* documents(root) {
  for (const prefix of ['ko/', ''])
    for (const folder of ['', ...folders]) {
      const dir = join(root, prefix, folder)
      const entries = await readdir(dir, { withFileTypes: true }).catch((e) => {
        if (e.code === 'ENOENT') return []
        throw e
      })
      for (const f of entries) {
        if (!f.isFile() || !f.name.endsWith('.html')) continue
        const path = join(dir, f.name)
        const key = '/' + (folder ? folder + '/' : '') + f.name.slice(0, -5)
        if (!folder && !named.test(key) && !news.test(key)) continue
        const route = key === '/index' ? (prefix ? '/ko' : '/en') : (prefix ? '/ko' : '') + key
        yield { path, key, route, lang: prefix ? 'ko' : 'en' }
      }
    }
}

export async function build(root = process.cwd()) {
  const artBySlug = await loadNewsArt(root)
  const render = await createRenderer(root)
  const results = [],
    topics = new Map(),
    written = new Map()
  await mkdir(join(root, output), { recursive: true })
  for (const {src,thumb} of Object.values(artBySlug)) {
    await writeFile(join(root,thumb), await newsThumbnail(join(root,src)))
  }
  for await (const row of documents(root)) {
    const { path, route, key, lang } = row
    const html = await readFile(path, 'utf8')
    const meta = metadata(html.split('</head>')[0])
    const title = meta['og:title'] || plain(html.match(/<title>(.*?)<\/title>/i)?.[1])
    const info = {
      route,
      lang,
      html,
      title,
      image: meta['og:image'],
      description: meta['og:description'] || meta.description,
      meta,
    }
    const n = key.match(news)
    let copy
    if (n) {
      const date = n[1].replaceAll('-', '.')
      const slug = key.slice(1)
      if (lang === 'ko') topics.set(slug, title)
      copy = {
        ...newsCopy({ ...info, slug, date, topicTitle: topics.get(slug) }),
        date,
        topic: lang === 'ko' ? '크립토 뉴스' : 'Crypto News',
      }
      const artwork = artBySlug[slug.slice('crypto-news-'.length)]
      if (artwork) {
        copy.art = artwork.src
        copy.artAlt = artwork[lang]
      }
    } else if (article.test(key)) copy = reportCopy(info)
    else copy = sectionCopy(info)
    if (!copy.title || !copy.topic) throw Error('Missing share text for ' + route)
    const { bytes, layout } = await render(copy, lang)
    const digest = createHash('sha256').update(bytes).digest('hex').slice(0, 16)
    const filename = lang + '-' + (n ? 'news' : copy.report ? 'report' : 'site') + '-' + digest + '.jpg'
    const url = site + '/' + output + '/' + filename
    if (!written.has(filename)) {
      await writeFile(join(root, output, filename), bytes)
      written.set(filename, route)
    }
    const alt = [copy.topic, copy.date, copy.title.replaceAll('|', ' '), copy.foot, copy.artAlt]
      .filter(Boolean)
      .join(' · ')
    let page = withCard(html, url, alt, !!n)
    if (n || key === '/crypto-news') page = applyNewsArt(page, {lang,route,artBySlug})
    if (route === '/ko' || route === '/en') page = homeNewsArt(page, artBySlug)
    if (page !== html) await writeFile(path, page)
    results.push({
      route,
      file: relative(root, path).split(sep).join('/'),
      lang,
      filename,
      alt,
      ...copy,
      ...layout,
    })
  }
  console.log('Built ' + written.size + ' bilingual share images for ' + results.length + ' documents.')
  return results
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) await build()
