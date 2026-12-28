// Validate public selections only. No generation, credentials or network access at deploy time.
import {readFile, readdir, lstat} from 'node:fs/promises'
import {join, resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {hasLegacyNewsCard, newsCopy} from './share/news.mjs'

const json = async (root, name) => JSON.parse(await readFile(join(root, 'data', name + '.json'), 'utf8'))
const slugPattern = /^\d{4}-\d{2}-\d{2}-crypto-news-[0-9a-f]{10}$/
const validAlt = s => typeof s === 'string' && s.trim() && s.length <= 400 && !/[<>\x00-\x1f]/.test(s)

export async function loadNewsArt(root) {
  const [selected, ko, en] = await Promise.all(['news-art', 'crypto-news', 'crypto-news.en'].map(name => json(root,name)))
  const originals = new Map(ko.items.map(item => [item.slug,item.title]))
  const translated = new Set(en.items.map(item => item.slug))
  if (!selected || Array.isArray(selected) || typeof selected !== 'object') throw Error('Invalid news-art manifest')
  const art = Object.create(null)
  for (const [slug, item] of Object.entries(selected)) {
    const src = '/images/news/' + slug + '.webp'
    if (!slugPattern.test(slug) || !originals.has(slug) || !translated.has(slug) ||
        item?.src !== src || !validAlt(item.ko) || !validAlt(item.en) ||
        Object.keys(item).sort().join(',') !== 'en,ko,src') throw Error('Invalid bilingual news art: ' + slug)
    const path = join(root,src)
    if (!(await lstat(path)).isFile()) throw Error('Not a regular news image: ' + slug)
    const bytes = await readFile(path)
    if (bytes.toString('ascii',0,4) !== 'RIFF' || bytes.toString('ascii',8,12) !== 'WEBP' ||
        bytes.readUInt32LE(4) + 8 !== bytes.length) throw Error('Invalid WebP: ' + slug)
    const topic = newsCopy({slug:'crypto-news-'+slug,lang:'ko',title:originals.get(slug)}).art
    art[slug] = {...item,topic,thumb:'/images/share/generated/thumb-'+slug+'.webp'}
  }
  for (const name of await readdir(join(root,'images/news'))) {
    if (!art[name.replace(/\.webp$/,'')] || !name.endsWith('.webp')) throw Error('Unselected file in images/news: ' + name)
  }
  const missing = [...originals.keys()].filter(slug => !art[slug] && !hasLegacyNewsCard(slug))
  if (missing.length) throw Error('New articles require one selected illustration each. Finish news_publish.py install before publishing: ' + missing.join(', '))
  return art
}

export function homeNewsArt(html, art) {
  const slugs = Object.keys(art).sort()
  return html.replace(/class="newsgrid"(?: data-news-thumbs="[a-z0-9,\-]*")?/, 'class="newsgrid" data-news-thumbs="'+slugs.join(',')+'"')
    .replace('/js/front-home.js"', '/js/front-home.js?v=20261229-art"')
    .replace('/css/front.css"', '/css/front.css?v=20261229-art"')
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const art=await loadNewsArt(process.cwd())
  console.log(Object.keys(art).length+' selected bilingual news illustrations verified.')
}
