import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp, mkdir, writeFile, copyFile, rm, readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {loadNewsArt, homeNewsArt} from '../scripts/news-art-registry.mjs'
import {applyNewsArt} from '../scripts/news-art.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const slug = '2099-12-18-crypto-news-0123456789'
const src = '/images/news/' + slug + '.webp'
const entry = {src,ko:'가게에서 예금토큰으로 결제하는 손님',en:'A customer paying with deposit tokens.'}

test('require one selected local WebP with both descriptions for new releases', async t => {
  const dir = await mkdtemp(join(tmpdir(),'mn-news-art-'))
  t.after(() => rm(dir, {recursive:true,force:true}))
  await mkdir(join(dir,'data'))
  await mkdir(join(dir,'images/news'), {recursive:true})
  const put = (name,data) => writeFile(join(dir,'data',name+'.json'),JSON.stringify(data))
  const items = [{slug,title:'예금토큰 결제'}]
  await put('crypto-news',{items})
  await put('crypto-news.en',{items})
  await put('news-art',{})
  await assert.rejects(loadNewsArt(dir), /require one selected/)
  await put('news-art',{[slug]:entry})
  await assert.rejects(loadNewsArt(dir), /ENOENT/)
  const approved = Object.values(JSON.parse(await readFile(join(root,'data/news-art.json'))))[0]
  await copyFile(join(root,approved.src),join(dir,src))
  const art = await loadNewsArt(dir)
  assert.equal(art[slug].src, src)
  assert.match(art[slug].thumb, /thumb-2099-.*\.webp$/)
  await put('news-art',{[slug]:{...entry,en:''}})
  await assert.rejects(loadNewsArt(dir), /Invalid bilingual/)
  await put('news-art',{[slug]:entry})
  await writeFile(join(dir,'images/news/B.webp'),'draft')
  await assert.rejects(loadNewsArt(dir), /Unselected/)
})

test('both languages use only their own alt and get one picture on repeated builds', () => {
  const page = '<head></head><header class="crypto-news-article__header"><h1>Story</h1></header><p>Text</p>'
  const artBySlug = {[slug]:entry}
  for (const lang of ['ko','en']) {
    const route = (lang === 'ko' ? '/ko' : '') + '/crypto-news-' + slug
    const options = {route,lang,artBySlug}
    const out = applyNewsArt(page, options)
    assert.ok(out.includes('alt="'+entry[lang]+'"'))
    assert.ok(out.includes(src))
    assert.equal(applyNewsArt(out, options),out)
    assert.equal(applyNewsArt(out, {...options,artBySlug:{}}), page)
  }
  const home = homeNewsArt('<div class="newsgrid"></div>',artBySlug)
  assert.ok(home.includes(slug))
  assert.equal(homeNewsArt(home,artBySlug),home)
})
