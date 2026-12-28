import { createRequire } from 'node:module'
import { join, resolve, sep } from 'node:path'

// The card art, fonts and text are local at render time. No external requests
// or API tokens and no font fallback to machine-dependent system typography.
const deps = process.env.SHARE_PREFIX
  ? createRequire(join(resolve(process.env.SHARE_PREFIX), 'package.json'))
  : createRequire(import.meta.url)
const { createCanvas, GlobalFonts, loadImage } = deps('@napi-rs/canvas')
const INK = '#121511'
const maxWidth = 562

// For each possible line count, minimize ragged edges without splitting words.
// Forced breaks are reserved for approved compositions. No text is elided.
function fit(ctx, text, ko, isTitle, limit, maxSize, height) {
  const tracking = isTitle ? (ko ? -0.052 : -0.037) : ko ? -0.033 : -0.019
  const family = isTitle ? 'MetaHeavy' : 'MetaSemi'
  function font(size) {
    ctx.font = size + 'px ' + family
    ctx.letterSpacing = size * tracking + 'px'
  }
  const spacing = ko ? 1.16 : 1.09
  font(100)
  const words = text.split(/\s+/)
  const forced = text.includes('|')
  const measured = new Map()
  function cost(line) {
    if (!measured.has(line)) measured.set(line, ctx.measureText(line).width)
    return measured.get(line)
  }
  function linesAt(sz) {
    if (forced) return text.split('|')
    const bound = ((limit - 6) * 100) / sz
    let rows = [],
      line = ''
    for (const word of words) {
      const next = line ? line + ' ' + word : word
      if (line && cost(next) > bound) {
        rows.push(line)
        line = word
      } else line = next
    }
    rows.push(line)
    if (rows.length * sz * spacing > height) return rows
    // Rebalance very short last lines and keep punctuation with adjacent words.
    for (let i = rows.length - 1; i > 0; i--) {
      const prev = rows[i - 1].split(' ')
      while (prev.length > 1) {
        const last = prev.at(-1)
        const next = last + ' ' + rows[i]
        const before = prev.slice(0, -1).join(' ')
        if (cost(next) > bound || /^[·,:]/.test(last) || /[·]$/.test(before)) break
        if (cost(next) > cost(rows[i - 1]) * 0.98 && !/^[·,:]/.test(rows[i]) && !/^[·]$/.test(last)) break
        prev.pop()
        rows[i - 1] = before
        rows[i] = next
      }
    }
    return rows
  }
  for (let size = maxSize; size >= 10; size--) {
    const rows = linesAt(size)
    if (size * spacing * rows.length > height || rows.some((x) => (cost(x) * size) / 100 > limit - 4))
      continue
    font(size)
    const widths = rows.map((x) => {
      const m = ctx.measureText(x)
      return Math.max(m.width, m.actualBoundingBoxRight)
    })
    if (widths.some((x) => x > limit)) {
      font(100)
      continue
    }
    return { size, rows, width: Math.ceil(Math.max(...widths)), step: size * spacing, font }
  }
  throw Error('Title exceeds share layout. Provide an editorial headline for ' + text)
}

export async function createRenderer(root) {
  const fontPath = (name) => deps.resolve('pretendard/dist/public/static/Pretendard-' + name + '.otf')
  for (const [name, family] of [
    ['ExtraBold', 'MetaHeavy'],
    ['SemiBold', 'MetaSemi'],
  ]) {
    if (!GlobalFonts.registerFromPath(fontPath(name), family)) throw Error('Missing font ' + name)
  }
  const canvas = createCanvas(1200, 630)
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  const from = (path) => loadImage(join(root, 'images', path))
  const logo = await from('brand/metanomia-lockup-meta-path-light.svg')
  const symbol = await from('brand/metanomia-symbol-meta-path-black.svg')
  const cache = new Map()
  async function drawArt(art) {
    if (art === 'home') {
      ctx.fillStyle = '#c8ff34'
      ctx.fillRect(656, 0, 544, 630)
      ctx.drawImage(symbol, 776, 175, 304, 279)
      return
    }
    if (!cache.has(art)) {
      let path
      if (/^\/images\/(?:reports|people|news)\/[\w./-]+\.(?:png|webp|jpe?g)$/i.test(art)) {
        path = resolve(root, '.' + art)
        if (!path.startsWith(resolve(root, 'images') + sep) || art.includes('..'))
          throw Error('Invalid art path')
      } else if (/^(?:policy|finance|payment|network|market|neutral|archive|papers)$/.test(art)) {
        path = join(root, 'images/share', art + (['archive', 'papers'].includes(art) ? '.svg' : '.webp'))
      } else throw Error('Unknown art ' + art)
      if (cache.size >= 23) cache.delete(cache.keys().next().value)
      cache.set(art, await loadImage(path))
    }
    const picture = cache.get(art)
    const k = Math.max(544 / picture.width, 630 / picture.height)
    const w = 544 / k,
      h = 630 / k
    const x = art.includes('dec2026-hero') ? 0.57 : art.includes('nov2026-hero') ? 0.49 : 0.51
    const y = art.includes('/people/') ? 0.1 : 0.5
    ctx.drawImage(picture, (picture.width - w) * x, (picture.height - h) * y, w, h, 656, 0, 544, 630)
  }
  return async function render(copy, lang) {
    const ko = lang === 'ko'
    const { topic, title, foot, date, art } = copy
    ctx.fillStyle = '#f6f6f0'
    ctx.fillRect(0, 0, 1200, 630)
    await drawArt(art)
    ctx.drawImage(logo, 49, 51, 257, 51.5)
    const note = foot ? fit(ctx, foot, ko, false, 556, 38, 76) : null
    const divider = note && note.rows.length > 1 ? 482 : 508
    const end = note ? divider - 18 : 562
    const main = fit(ctx, title, ko, true, maxWidth, ko ? 79 : 84, Math.min(end - 200, foot ? 263 : 345))
    const y = (123 + end - 65 - main.step * main.rows.length) / 2
    ctx.fillStyle = '#b5ed19'
    ctx.beginPath()
    ctx.moveTo(54, y + 2)
    ctx.lineTo(70, y + 2)
    ctx.lineTo(62, y + 34)
    ctx.lineTo(46, y + 34)
    ctx.fill()
    ctx.fillStyle = INK
    ctx.textBaseline = 'alphabetic'
    ctx.font = '32px MetaSemi'
    ctx.letterSpacing = '-0.75px'
    ctx.fillText(topic, 84, y + 29)
    if (date) {
      const start = 84 + ctx.measureText(topic).width + 26
      ctx.fillStyle = '#999b94'
      ctx.fillRect(start, y + 5, 2, 26)
      ctx.fillStyle = INK
      ctx.fillText(date, start + 28, y + 29)
    }
    main.font(main.size)
    main.rows.forEach((line, i) => ctx.fillText(line, 46, y + 64 + (i + 0.81) * main.step))
    if (note) {
      ctx.fillStyle = '#b4b6ad'
      ctx.fillRect(49, divider, 555, 2)
      ctx.fillStyle = INK
      note.font(note.size)
      note.rows.forEach((line, i) => ctx.fillText(line, 49, divider + 27 + (i + 0.8) * note.step))
    }
    return {
      bytes: canvas.toBuffer('image/jpeg', 90),
      layout: {
        size: main.size,
        lines: main.rows,
        width: main.width,
        footSize: note?.size,
        footLines: note?.rows,
      },
    }
  }
}

// Thumbnails come from the selected asset. No separate thumbnail is sent to the repository.
export async function newsThumbnail(path) {
  const img = await loadImage(path)
  if (img.width !== 1024 || img.height !== 1184) throw Error('Unexpected news artwork size: '+path)
  const canvas = createCanvas(224, 259)
  const brush = canvas.getContext('2d')
  brush.imageSmoothingQuality = 'high'
  brush.drawImage(img,0,0,224,259)
  return canvas.toBuffer('image/webp', 86)
}
