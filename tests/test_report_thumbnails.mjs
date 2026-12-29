// Run with the same SHARE_PREFIX as scripts/build-site.sh.
import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('the deploy build optimizes catalog images after generating share cards', async () => {
  const steps = await readFile(new URL('../scripts/build-site.sh', import.meta.url), 'utf8')
  assert.match(steps, /node scripts\/build-share-images\.mjs\s+node scripts\/build-report-thumbs\.mjs/)
})

test('a new bilingual report gets shared, repeatable thumbnails without changing its original', {
  skip: !process.env.SHARE_PREFIX,
}, async t => {
  const { buildReportThumbnails } = await import('../scripts/build-report-thumbs.mjs')
  const root = await mkdtemp(join(tmpdir(), 'report-thumbs-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await mkdir(join(root, 'ko'))
  await mkdir(join(root, 'images/reports/new'), { recursive: true })
  const source = '/images/reports/new/새보고서-cover.webp'
  const original = new URL('../images/reports/dec2026-hero.webp', import.meta.url)
  await copyFile(original, join(root, source))
  const pages = ['ko/publications.html', 'publications.html']
  const markup = lang => '<img src="/outside.webp">' +
    '<a class="cat-card new"><img src="' + source + '?v=' + lang + '" alt="A > B ' + lang + '" loading="lazy"></a>' +
    '<a class="cat-card"><img src="/images/custom.webp" srcset="/manual.webp 2x"></a>'
  for (const file of pages) await writeFile(join(root, file), markup(file.slice(0, 2)))
  assert.equal(await buildReportThumbnails(root), 1)
  const readPages = () => Promise.all(pages.map(file => readFile(join(root, file), 'utf8')))
  const first = await readPages()
  const attrs = first[0].match(/ srcset="(\/images\/report-thumbnails\/[^"]+)" sizes="auto, [^"]+"/)
  assert.ok(attrs)
  for (const [i, html] of first.entries()) {
    assert.equal(html.replace(attrs[0], ''), markup(pages[i].slice(0, 2)))
  }
  const urls = attrs[1].split(', ').map(pair => pair.split(' ')[0])
  assert.equal(urls.length, 5)
  assert.equal((await readdir(join(root, 'images/report-thumbnails'))).length, urls.length)
  const bytes = await readFile(original)
  assert.ok(bytes.equals(await readFile(join(root, source))))
  for (const url of urls) {
    const thumb = await readFile(join(root, url))
    assert.equal(thumb.toString('ascii', 8, 12), 'WEBP')
    assert.ok(thumb.length < bytes.length)
  }
  await buildReportThumbnails(root)
  assert.deepEqual(await readPages(), first)
  // A smaller replacement must not be upscaled or keep a stale srcset.
  await copyFile(join(root, urls[0]), join(root, source))
  await buildReportThumbnails(root)
  assert.deepEqual(await readPages(), pages.map(file => markup(file.slice(0, 2))))
})
