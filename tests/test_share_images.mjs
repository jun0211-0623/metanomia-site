// node --test tests/test_share_images.mjs
// Run with SHARE_PREFIX as in the site build to include the rendering fixture.
import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { newsCopy } from '../scripts/share/news.mjs'

test('a corrected title must not reuse the old news summary', () => {
  const item = {
    slug: 'crypto-news-2026-12-28-crypto-news-754d89ac93',
    lang: 'ko',
    title: '한은, 2027년 2월 예금토큰 실거래 시험 계획…최대 50만명 참여',
  }
  assert.match(newsCopy(item).foot, /최대 50만/)
  const title = '예금토큰 시험 기간 조정…새 일정 미정'
  const copy = newsCopy({ ...item, title })
  assert.equal(copy.title + '…' + copy.foot, title)
  assert.doesNotMatch(copy.foot, /50만/)
})

test(
  'new article pairs and a new report get static, repeatable cards',
  { skip: !process.env.SHARE_PREFIX },
  async (t) => {
    const { build } = await import('../scripts/build-share-images.mjs')
    const dir = await mkdtemp(join(tmpdir(), 'share-test-'))
    t.after(() => rm(dir, { recursive: true, force: true }))
    await mkdir(join(dir, 'ko/articles'), { recursive: true })
    await mkdir(join(dir, 'images/reports'), { recursive: true })
    for (const sub of ['brand', 'share']) {
      await cp(new URL('../images/' + sub, import.meta.url), join(dir, 'images', sub), {
        recursive: true,
        filter: (f) => !f.endsWith('generated'),
      })
    }
    await cp(join(dir, 'images/share/network.webp'), join(dir, 'images/reports/new.webp'))
    const key = '2030-05-07-crypto-news-1234567890'
    const slug = 'crypto-news-' + key + '.html'
    const art = {src: '/images/news/' + key + '.webp', ko: '송금 시범 사업', en: 'Transfer pilot'}
    await mkdir(join(dir, 'images/news'))
    await mkdir(join(dir, 'data'))
    const registry = JSON.parse(await readFile(new URL('../data/news-art.json', import.meta.url), 'utf8'))
    await cp(new URL('..' + Object.values(registry)[0].src, import.meta.url), join(dir, art.src))
    await writeFile(join(dir, 'data/news-art.json'), JSON.stringify({[key]: art}))
    const titles = [
      '은행 간 해외 송금 시범 사업 확대…6월부터 적용',
      'Banks expand their cross-border pilot in June',
    ]
    for (const [i, file] of ['ko/' + slug, slug].entries()) {
      const feed = i === 0 ? 'crypto-news.json' : 'crypto-news.en.json'
      await writeFile(join(dir, 'data', feed), JSON.stringify({items: [{slug: key, title: titles[i]}]}))
      const head =
        '<meta property="og:title" content="' +
        titles[i] +
        '"/><meta property="og:image" content="old"/>' +
        '<script type="application/ld+json">{"@type":"NewsArticle","image":"old"}</script>'
      await writeFile(join(dir, file), '<html><head>' + head +
        '</head><body><header class="crypto-news-article__header">Original</header></body></html>')
    }
    const report =
      '<h1>연구 제목</h1><span class="article__meta">2030년 5월</span>' +
      '<div class="article__author-name">연구원</div><div class="article__hero"><img src="/images/reports/new.webp?v=1"></div>'
    await writeFile(
      join(dir, 'ko/articles/new.html'),
      '<html><head><title>보고서</title></head><body>' + report + '</body></html>',
    )
    const rows = await build(dir)
    assert.equal(rows.length, 3)
    assert.equal(new Set(rows.map((x) => x.filename)).size, 3)
    const stories = rows.filter((x) => !x.report)
    assert.equal(stories[0].art, stories[1].art)
    assert.equal(stories[0].art, art.src)
    assert.equal(stories[0].date, '2030.05.07')
    const paper = rows.find((x) => x.report)
    assert.deepEqual(
      [paper.title, paper.date, paper.foot, paper.art],
      ['연구 제목', '2030.05', '연구원', '/images/reports/new.webp'],
    )
    const snapshots = []
    for (const row of rows) {
      const html = await readFile(join(dir, row.file), 'utf8')
      const jpg = await readFile(join(dir, 'images/share/generated', row.filename))
      assert.equal(jpg.readUInt16BE(0), 0xffd8)
      assert.equal(html.match(/property="og:image"/g).length, 1)
      assert.equal(html.split(row.filename).length - 1, row.report ? 2 : 3)
      if (row.report) assert.ok(html.includes('<body>' + report + '</body>'))
      else {
        assert.ok(html.includes('Original</header>'))
        assert.equal(html.split('class="mn-news-art"').length - 1, 1)
        assert.ok(html.includes('src="' + art.src + '" alt="' + art[row.lang] + '"'))
      }
      snapshots.push(html)
    }
    await build(dir)
    for (const [i, r] of rows.entries())
      assert.equal(await readFile(join(dir, r.file), 'utf8'), snapshots[i])
  },
)
