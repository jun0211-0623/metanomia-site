// Decorate only the two news indexes and articles with approved, local artwork.
// A second deployment pass may update or withdraw an illustration. Restore the
// untouched markup before inserting a fresh version so no stale art survives.
const start = '<!--mn-news-art-->'
const end = '<!--/mn-news-art-->'
const block = value => start + value + end
const clean = /<!--mn-news-art-->[\s\S]*?<!--\/mn-news-art-->/g
const style = '<link rel="stylesheet" href="/css/news-art.css" />'
const jsSuffix = 'art=illustrated-1'
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;')
  .replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const slugPattern = /^\d{4}-\d{2}-\d{2}-[\w.-]+$/
const artPath = /^\/images\/news\/[\w-]+(?:\.[\w-]+)*\.webp(?:\?v=[\w.-]+)?$/
const thumbPath = /^\/images\/share\/generated\/thumb-[\w-]+(?:\.[\w-]+)*\.webp(?:\?v=[\w.-]+)?$/
const labels = new Map([
  ['market', ['시장', 'Markets']], ['policy', ['정책·규제', 'Policy']],
  ['payment', ['결제·송금', 'Payments']], ['network', ['기술·보안', 'Technology']],
  ['finance', ['금융', 'Finance']]
])

function localArt(record, lang) {
  if (!record || typeof record.src !== 'string' || !artPath.test(record.src)) return null
  return {
    src: record.src,
    thumb: typeof record.thumb === 'string' && thumbPath.test(record.thumb) ? record.thumb : undefined,
    alt: typeof record[lang] === 'string' ? record[lang].trim() : '',
    topic: labels.get(record.topic)?.[lang === 'ko' ? 0 : 1] || ''
  }
}

export function applyNewsArt(html, {lang, route, artBySlug = {}}) {
  const prefix = lang === 'ko' ? '/ko' : ''
  const index = prefix + '/crypto-news'
  const list = route === index
  const slug = route?.startsWith(index + '-') ? route.slice(index.length + 1) : ''
  if (!list && !slugPattern.test(slug)) return html

  let base = html.replace(clean, '')
  if (list) {
    // Keep the site's own loader, sorting, URLs, and paging. Only ship this
    // language's image URLs and copy, never the internal editorial manifest.
    base = base.replace(/(\/js\/crypto-news\.js(?:\?[^"'<> ]*?)?)(?:&amp;|\?)art=illustrated-1(?=["'])/, '$1')
    const records = Object.entries(artBySlug).filter(([k]) => slugPattern.test(k))
      .map(([key, value]) => [key, localArt(value, lang)]).filter(([, value]) => value)
    if (!records.length || !base.includes('data-crypto-news-list')) return base
    const data = JSON.stringify(Object.fromEntries(records)).replaceAll('<', '\\u003c')
    const source = '<script type="application/json" id="mn-news-art">' + data + '</script>'
    base = base.replace(/<script\b[^>]*\bsrc=["']\/js\/crypto-news\.js(?:\?[^"']*)?["'][^>]*>/i, tag =>
      block(source + '\n  ') + tag.replace(/\/js\/crypto-news\.js(?:\?[^"']*)?/, url =>
        url + (url.includes('?') ? '&amp;' : '?') + jsSuffix))
    if (!base.includes('id="mn-news-art"')) throw Error('Missing news list loader at ' + route)
  } else {
    const art = localArt(artBySlug[slug], lang)
    if (!art) return base
    const back = '<a class="mn-news-back" href="' + index + '">← ' +
      (lang === 'ko' ? '크립토 뉴스' : 'Crypto News') + '</a>'
    const label = art.topic ? block('<span class="mn-news-topic">' + escape(art.topic) + '</span>') : ''
    const picture = '<img class="mn-news-art" src="' + escape(art.src) +
      '" alt="' + escape(art.alt) + '" width="1024" height="1184" fetchpriority="high" decoding="async" />'
    base = base.replace(/(<header\b[^>]*class=["']crypto-news-article__header["'][^>]*>)([\s\S]*?<\/header>)/i,
      (_, open, rest) => block(back + '<div class="mn-news-story">') + open + label + rest + block(picture + '</div>'))
    if (!base.includes('class="mn-news-story"')) throw Error('Missing news article header at ' + route)
  }
  return base.replace(/<\/head>/i, close => block(style + '\n') + close)
}
